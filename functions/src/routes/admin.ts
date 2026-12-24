// Admin routes, shaped for what adminDebug reads
// Formulas and recalc jobs are in adminFormulas.ts
import type { Express } from "express";
import { iso } from "../http/iso";
import { route } from "../http/routeWrapper";
import { intParam, type AuthedParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { withTxn } from "../db/txn";
import { judgmentsOf } from "../db/judgments";
import { verifyAuth, verifyAdmin, clearUserCache, type AuthedRequest } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter } from "../http/limiters";
import {
  recomputeTotalsAll, recomputeGrades, recomputeRankedAggregates,
  recomputeRankedScores, recomputeHeatmaps, recomputePlaytime, rebuildFirstPlaces,
  pruneOrphanFirstPlaces, lockPlayerStats,
} from "../admin/recompute";
import { withRecalcLock } from "../admin/jobs";
import { softBanUser } from "../ranking/ranking";
import { isValidDiscordId, DISCORD_ID_ERROR } from "../db/ids";
import { renameUser } from "../profile/renameUser";
import { deleteUser } from "../profile/deleteUser";
import {
  adminFlag, scoreForDelete, deletePinsOfScore, deleteScoreRow,
  syncAllRanks, onlineStats, topPPScores, ppHistory,
  linkDiscordId, grantRankManager, revokeRankManager,
} from "../repos/admin";
import { decrementPlayCounters } from "../repos/moderation";
import {
  isFlagStatus, isReviewStatus, listFlaggedPlayers, reviewPlayerFlags,
} from "../db/playerFlags";
import { assertDiscordIdFree } from "./moderation";

function registerAdminRoutes(app: Express): void {
  // Answers only for the caller, because the admin list is who you'd target with a stolen bot secret
  app.get("/checkAdmin/:uid", readOnlyLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to check admin status", async (req, res) => {
    if (req.params.uid !== req.auth.uid) return res.json({ isAdmin: false });
    const user = await adminFlag(req.params.uid);
    if (!user) return res.json({ isAdmin: false });
    res.json({ isAdmin: user.is_admin });
  }));

  // ------------------------------------------------------------ moderation
  const softBanHandler = (banned: boolean, verb: string) => route<AuthedRequest>(null, async (req, res) => {
    const { userId } = req.body as { userId?: string };
    if (!userId) throw httpError(400, "userId required");
    const summary = await softBanUser(userId, req.auth.uid, banned);
    if (!summary) throw httpError(404, "Target user not found");
    clearUserCache(userId);
    res.json({ success: true, message: `User ${summary.username} ${verb}`, summary });
  });

  app.post("/admin/banUser", generalWritesLimiter, verifyAdmin, softBanHandler(true, "soft-banned"));
  app.post("/admin/unbanUser", generalWritesLimiter, verifyAdmin, softBanHandler(false, "unbanned"));

  app.post("/admin/deleteScore", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { scoreId } = req.body as { scoreId?: string };
    if (!scoreId) throw httpError(400, "scoreId required");
    const s = await scoreForDelete(scoreId);
    if (!s) throw httpError(404, "Score not found");

    const totals = await withTxn(async (c) => {
      // Lock the player first, in the same order a submit locks
      await lockPlayerStats([s.user_id], c);
      // A pinned score has a foreign key to it
      await deletePinsOfScore(scoreId, c);
      await deleteScoreRow(scoreId, c);
      // and ranked_score and grade tallies, since the deleted play might have been their best
      await recomputeRankedAggregates([s.user_id], c);
      await recomputeHeatmaps([s.user_id], c);
      const t = await decrementPlayCounters(s.user_id, 1, s.score, c);
      return t || { total_pp: 0 };
    });
    await rebuildFirstPlaces([[s.mapset_id, s.difficulty_name]]);

    res.json({
      success: true,
      message: "Score deleted and stats recomputed",
      summary: {
        scoreId: s.id,
        shortScoreId: s.short_id,
        userId: s.user_id,
        mapId: s.mapset_id,
        difficulty: s.difficulty_name,
        pp: s.pp,
        score: s.score,
        judgments: judgmentsOf(s),
        newTotalPP: totals.total_pp,
      },
    });
  }));

  // ------------------------------------------------------- input flags
  app.get("/admin/flaggedPlayers", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const status = req.query.status ?? "pending";
    if (!isFlagStatus(status)) throw httpError(400, "Invalid flag status");
    const limit = intParam(req.query.limit, 50, 100);
    const players = await listFlaggedPlayers({ status, limit });
    res.json({ success: true, players });
  }));

  app.post("/admin/reviewPlayerFlags", generalWritesLimiter, verifyAdmin, route<AuthedRequest>(null, async (req, res) => {
    const body = req.body ?? {};
    const { status, flagId, userId } = body;
    if (!isReviewStatus(status)) throw httpError(400, "Invalid review status");
    if ((flagId === undefined) === (userId === undefined)) throw httpError(400, "Choose one flag or player");

    if (flagId !== undefined) {
      if (typeof flagId !== "number" || !Number.isSafeInteger(flagId) || flagId < 1) {
        throw httpError(400, "Invalid flag id");
      }
      const updated = await reviewPlayerFlags({ status, flagId }, req.auth.uid);
      if (!updated) throw httpError(404, "No pending flag with that id");
      return res.json({ success: true, updated });
    }

    if (typeof userId !== "string" || !userId) throw httpError(400, "Invalid user id");
    const updated = await reviewPlayerFlags({ status, userId }, req.auth.uid);
    if (!updated) throw httpError(404, "No pending flags for that player");
    return res.json({ success: true, updated });
  }));

  // ----------------------------------------------------------- one repair
  // Holds the recalc lock, because pp and accuracy recalcs rewrite the same totals
  // The first-place rebuild is one transaction so readers never see it half filled
  app.post("/admin/recomputeStats", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { dryRun = false } = (req.body || {}) as { dryRun?: boolean };
    const started = Date.now();
    if (dryRun) {
      const grades = await recomputeGrades({ dryRun });
      return res.json({ success: true, stats: { grades, dryRun, durationMs: Date.now() - started } });
    }
    const { locked, result: stats } = await withRecalcLock(async () => {
      const grades = await recomputeGrades({ dryRun });
      const playersUpdated = await recomputeTotalsAll();
      const rankedScores = await recomputeRankedScores();
      const heatmaps = await recomputeHeatmaps();
      const playtime = await recomputePlaytime();
      const firstPlaces = await withTxn((c) => rebuildFirstPlaces(null, c));
      await syncAllRanks();
      return { grades, dryRun, playersUpdated, rankedScores, heatmaps, playtime, firstPlaces };
    });
    if (!locked) throw httpError(409, "Another recalculation is already running");
    (stats as typeof stats & { durationMs?: number }).durationMs = Date.now() - started;
    res.json({ success: true, stats });
  }));

  // Fixes only the first places the live board disagrees with, so correct rows keep achieved_at
  // dryRun defaults to true, unlike recomputeStats, because this deletes rows
  app.post("/admin/repairFirstPlaces", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { dryRun = true } = (req.body || {}) as { dryRun?: boolean };
    const started = Date.now();
    const stats = await pruneOrphanFirstPlaces({ dryRun });
    res.json({ success: true, stats: { ...stats, durationMs: Date.now() - started } });
  }));

  // ---------------------------------------------------------------- stats
  app.get("/admin/getOnlineStats", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const days = intParam(req.query.days, 7, 36500);
    const rows = await onlineStats(days);
    res.json({
      success: true,
      days,
      data: rows.map((r) => {
        const d = r.at;
        return {
          timestamp: d.toISOString(),
          onlineCount: r.online_count,
          hourOfDay: d.getUTCHours(),
          dayOfWeek: d.getUTCDay(),
          date: d.toISOString().slice(0, 10),
        };
      }),
    });
  }));

  app.get("/admin/getTopPPScores", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const rows = await topPPScores();
    res.json({
      success: true,
      data: rows.map((r, i) => ({
        rank: i + 1,
        username: r.username,
        mapTitle: r.song_name || "Unknown",
        mapArtist: r.artist_name || "Unknown",
        difficultyName: r.difficulty_name,
        pp: r.pp,
        accuracy: r.accuracy,
        score: r.score,
        maxCombo: r.max_combo,
        grade: r.grade,
        mods: r.mods?.length ? r.mods.join("+") : "None",
        playedAt: iso(r.played_at),
        judgments: judgmentsOf(r),
      })),
    });
  }));

  // How a player's pp record went up over time
  app.get("/admin/getPPHistory", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const rows = await ppHistory();
    res.json({
      success: true,
      data: rows.map((r) => ({
        playedAt: iso(r.played_at),
        pp: r.pp,
        username: r.username,
        mapTitle: r.song_name || "Unknown",
        difficultyName: r.difficulty_name || "",
        accuracy: r.accuracy,
        grade: r.grade || "",
        mods: r.mods?.length ? r.mods.join("+") : "",
        judgments: judgmentsOf(r),
      })),
    });
  }));

  // Renames a player and pushes the new name to clients holding their maps
  app.post("/admin/renameUser", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { userId, newUsername } = req.body as { userId?: string; newUsername?: unknown };
    const result = await renameUser(userId, newUsername);
    clearUserCache(userId);
    res.json({ success: true, ...result });
  }));

  // confirmUsername must be the exact username, in case the wrong uid gets pasted
  app.post("/admin/deleteUser", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { userId, confirmUsername } = req.body as { userId?: string; confirmUsername?: unknown };
    const result = await deleteUser(userId, confirmUsername);
    clearUserCache(userId);
    res.json({ success: true, ...result });
  }));

  // ---------------------------------------------------------------- perms
  app.post("/admin/linkDiscordId", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { userId, discordId } = req.body as { userId?: string; discordId?: unknown };
    if (!userId || !discordId) throw httpError(400, "userId and discordId required");
    if (!isValidDiscordId(discordId)) throw httpError(400, DISCORD_ID_ERROR);
    await assertDiscordIdFree(discordId, userId);
    const user = await linkDiscordId(userId, discordId);
    if (!user) throw httpError(404, "User not found");
    clearUserCache(userId);
    res.json({ success: true, username: user.username, userId, discordId });
  }));

  // Granting also sets is_nominator and the Discord id so the bot can reach them
  // Revoking leaves is_nominator alone, since /revokeRankPerms clears that
  app.post("/admin/grantRankManager", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { userId, discordId } = req.body as { userId?: string; discordId?: unknown };
    if (!userId || !discordId) throw httpError(400, "Missing userId or discordId");
    if (!isValidDiscordId(discordId)) throw httpError(400, DISCORD_ID_ERROR);
    await assertDiscordIdFree(discordId, userId);
    const user = await grantRankManager(userId, discordId);
    if (!user) throw httpError(404, "User not found");
    clearUserCache(userId);
    res.json({ success: true, username: user.username, userId, discordId });
  }));

  app.post("/admin/revokeRankManager", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { userId } = req.body as { userId?: string };
    if (!userId) throw httpError(400, "Missing userId");
    const user = await revokeRankManager(userId);
    if (!user) throw httpError(404, "User not found");
    clearUserCache(userId);
    res.json({ success: true, username: user.username, userId });
  }));
}

export { registerAdminRoutes };
