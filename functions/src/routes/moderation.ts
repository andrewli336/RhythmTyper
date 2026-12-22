// Moderation routes for the web app and the Discord bot, which reads these shapes and error strings
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { withTxn } from "../db/txn";
import { verifyAuth, verifyAuthOrBotSecret, resolveActor, clearUserCache } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter } from "../http/limiters";
import { s3, deletePrefix } from "../storage/r2";
import { prependActivity } from "../db/activity";
import { recomputeRankedAggregates, recomputeHeatmaps, lockMapsetPlayers } from "../admin/recompute";
import { softBanUser } from "../ranking/ranking";
import { isValidDiscordId, DISCORD_ID_ERROR } from "../db/ids";
import { liveMapById } from "../repos/maps";
import { hasLeaderboard } from "../../../shared/mapStatus";
import { liveUserById } from "../repos/users";
import {
  grantNominator, revokeNominator, userRolesByDiscordId, discordIdHolder,
  lockMapStatus, deleteMapsetSideRows, deleteMapsetScores,
  decrementPlayCounters, deleteDifficulties, softDeleteMap,
} from "../repos/moderation";

// In-memory rate limit on bans (5 an hour per caller)
const banRateLimits: Record<string, number[]> = {};
const BAN_RATE_LIMIT_MAX = 5;
const BAN_RATE_LIMIT_WINDOW = 60 * 60 * 1000;
function checkBanRateLimit(uid: string): { allowed: boolean; remaining: number; resetInMinutes: number } {
  const now = Date.now();
  if (!banRateLimits[uid]) banRateLimits[uid] = [];
  banRateLimits[uid] = banRateLimits[uid].filter((t) => now - t < BAN_RATE_LIMIT_WINDOW);
  if (banRateLimits[uid].length >= BAN_RATE_LIMIT_MAX) {
    const timeUntilReset = BAN_RATE_LIMIT_WINDOW - (now - banRateLimits[uid][0]);
    return { allowed: false, remaining: 0, resetInMinutes: Math.ceil(timeUntilReset / 60000) };
  }
  banRateLimits[uid].push(now);
  return { allowed: true, remaining: BAN_RATE_LIMIT_MAX - banRateLimits[uid].length, resetInMinutes: 60 };
}

// Refuses a Discord id that's already linked to a different live player
async function assertDiscordIdFree(discordId: string, uid: string): Promise<void> {
  const holder = await discordIdHolder(discordId);
  if (holder && holder !== uid) {
    throw httpError(409, "That Discord account is linked to another player");
  }
}

function registerModerationRoutes(app: Express): void {
  const rankPermsHandler = (grant: boolean, failureMsg: string) => route(failureMsg, async (req, res) => {
    const { targetUid, discordId } = req.body as { targetUid?: string; discordId?: unknown };
    if (!targetUid) throw httpError(400, "Missing required fields");
    // A discordId has to be a string if it's sent: a JSON number has already lost its low digits
    if (discordId != null && !isValidDiscordId(discordId)) {
      throw httpError(400, DISCORD_ID_ERROR);
    }
    // discordId here is the target's, so the bot names its caller in callerDiscordId
    const caller = await resolveActor(req, "callerDiscordId");
    // A token caller with no users row isn't anyone (verifyAuth lets it through)
    if (!caller?.is_admin && !caller?.is_rank_manager) {
      throw httpError(403, "Unauthorized");
    }
    // Changing a Discord id hands the account's roles to that Discord user
    // So a rank manager can only fill in a missing link, and no id can point to two players
    if (grant && discordId) {
      const target = await liveUserById(targetUid);
      if (!target) throw httpError(404, "Target user not found");
      if (target.discord_id && target.discord_id !== discordId && !caller!.is_admin) {
        throw httpError(403, "Only an admin can change a linked Discord account");
      }
      await assertDiscordIdFree(discordId, targetUid);
    }
    const rowCount = grant
      ? await grantNominator(targetUid, (discordId as string | undefined) || null)
      : await revokeNominator(targetUid);
    if (!rowCount) throw httpError(404, "Target user not found");
    clearUserCache(targetUid);
    return res.json({ success: true });
  });

  app.post("/giveRankPerms", generalWritesLimiter, verifyAuthOrBotSecret,
    rankPermsHandler(true, "Failed to give ranking permissions"));

  app.post("/revokeRankPerms", generalWritesLimiter, verifyAuthOrBotSecret,
    rankPermsHandler(false, "Failed to revoke ranking permissions"));

  app.get("/getUserByDiscordId/:discordId", readOnlyLimiter, verifyAuthOrBotSecret, route<ParamsRequest>("Failed to get user", async (req, res) => {
    const { discordId } = req.params;
    const u = await userRolesByDiscordId(discordId);
    if (!u) throw httpError(404, "User not found");
    return res.json({
      user: {
        uid: u.id, username: u.username, isAdmin: u.is_admin,
        isRankManager: u.is_rank_manager, isNominator: u.is_nominator
      },
    });
  }));

  app.post("/banUser", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to ban user", async (req, res) => {
    const { targetUserId } = req.body as { targetUserId?: string };
    if (!targetUserId) throw httpError(400, "Missing required fields");
    const caller = await resolveActor(req);
    if (!caller?.is_admin) throw httpError(403, "Unauthorized");

    const rateLimitResult = checkBanRateLimit(caller.id);
    if (!rateLimitResult.allowed) {
      throw httpError(429, {
        error: `Rate limit exceeded. You can ban ${BAN_RATE_LIMIT_MAX} users per hour. Try again in ${rateLimitResult.resetInMinutes} minutes.`,
        resetInMinutes: rateLimitResult.resetInMinutes,
      });
    }

    // A soft ban is just a flag, and their first places go to the next player
    const summary = await softBanUser(targetUserId, caller.id, true);
    if (!summary) throw httpError(404, "Target user not found");
    clearUserCache(targetUserId);
    return res.json({ success: true, summary, rateLimitRemaining: rateLimitResult.remaining });
  }));

  app.delete("/deleteMap/:mapsetId", generalWritesLimiter, verifyAuth, route<ParamsRequest>("Failed to delete map", async (req, res) => {
    const { mapsetId } = req.params;
    const u = req.userData;
    if (!u) throw httpError(403, "Unauthorized");

    const map = await liveMapById(mapsetId);
    if (!map) throw httpError(404, "Map not found");
    const isAdmin = u.is_admin;
    const isOwner = map.mapper_id === u.id;
    // Only an admin can delete a map with a board (it has other players' plays on it)
    const ownerMayDelete = (status: string) => isOwner && !hasLeaderboard(status);
    if (!isAdmin && !ownerMayDelete(map.status)) {
      throw httpError(403, "Unauthorized");
    }

    const outcome = await withTxn(async (c) => {
      // Lock the players first, in the same order a submit does, or the two can deadlock
      await lockMapsetPlayers(mapsetId, c);
      // Read it again under the lock: the map might have been qualified or loved since
      const locked = await lockMapStatus(mapsetId, c);
      if (!locked) return "gone";
      if (!isAdmin && !ownerMayDelete(locked.status)) return "forbidden";
      // Nominations, favorites, first places, then the pinned scores, which point at the score
      await deleteMapsetSideRows(mapsetId, c);
      // Decrement the counters, then recompute the aggregates the ranked plays went into
      const removed = await deleteMapsetScores(mapsetId, c);
      for (const r of removed) {
        await decrementPlayCounters(r.user_id, r.plays, r.total, c);
      }
      await recomputeRankedAggregates(removed.map((r) => r.user_id), c);
      await recomputeHeatmaps(removed.map((r) => r.user_id), c);
      await deleteDifficulties(mapsetId, c);
      await softDeleteMap(mapsetId, c);
      return "deleted";
    });
    if (outcome === "gone") throw httpError(404, "Map not found");
    if (outcome === "forbidden") throw httpError(403, "Unauthorized");

    if (s3) {
      (async () => {
        for (const prefix of [`beatmaps/${mapsetId}/`, `beatmap-images/${mapsetId}/`]) {
          await deletePrefix(prefix);
        }
      })().catch((err) => console.error(err));
    }

    void prependActivity(u.id, {
      type: "map_deleted",
      mapId: mapsetId,
      mapTitle: map.song_name,
      mapArtist: map.artist_name,
    });
    return res.json({ success: true });
  }));
}

export { registerModerationRoutes, assertDiscordIdFree };
