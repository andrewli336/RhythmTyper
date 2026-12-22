// Ranking routes for the nominator and rank manager buttons on the web, and for the Discord bot
// The bot reads the response shapes and error strings, so keep them stable
import type { Express, Request } from "express";
import { route } from "../http/routeWrapper";
import { httpError, type ErrorBody } from "../http/appError";
import { withTxn } from "../db/txn";
import { verifyAuth, verifyAuthOrBotSecret, resolveActor, type ActorRow } from "../http/auth";
import { generalWritesLimiter } from "../http/limiters";
import { liveMapById, type MapRow } from "../repos/maps";
import {
  removeRankedStatus, clearNominations, rankQualifiedMap, announceRanked,
  qualifyMap, sendQualifiedNotifications,
} from "../ranking/ranking";
import { lockMapsetPlayers } from "../admin/recompute";
import {
  markRanked, deleteFirstPlaces, markUnrankedFromRanked, insertNomination,
  incrementNominationCount, markDisqualified, markLoved, markUnloved,
} from "../repos/ranking";
import {
  ONLINE_OFFSET_STATUSES, canSetOnlineOffset, validateOnlineOffset, setOnlineOffset,
} from "../ranking/onlineOffset";

// Ranked maps play one song and show at most one video (loving one is allowed)
const MULTIPLE_MEDIA_ERROR = "Cannot rank maps with multiple audio or video files";

// Resolves the actor (token or bot), checks permission and loads the map, or refuses
async function loadMapsetForActor(req: Request, { permCheck,
  notFoundBody = { error: "Map not found" } }: { permCheck: (actor: ActorRow) => boolean; notFoundBody?: ErrorBody },
): Promise<{ actor: ActorRow; map: MapRow; mapsetId: string }> {
  const { mapsetId } = req.body as { mapsetId?: string };
  if (!mapsetId) throw httpError(400, "Missing required fields");
  // A token caller with no users row comes out as null (verifyAuth lets it through)
  const actor = await resolveActor(req);
  if (!actor || !permCheck(actor)) throw httpError(403, "Unauthorized");
  const map = await liveMapById(mapsetId);
  if (!map) throw httpError(404, notFoundBody);
  return { actor, map, mapsetId };
}

function registerRankingRoutes(app: Express): void {
  app.post("/rankMap", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to rank map", async (req, res) => {
    const { actor, map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (a) => a.is_admin || a.is_rank_manager,
      notFoundBody: { success: false, error: "No valid map found for this mapset ID" },
    });
    if (map.status === "custom") {
      throw httpError(400, "Cannot rank custom maps (spacebar or catch notes)");
    }
    if (map.multiple_media) {
      throw httpError(400, MULTIPLE_MEDIA_ERROR);
    }
    if (!actor.is_admin && map.status !== "qualified") {
      throw httpError(403, "Only qualified maps can be ranked");
    }
    // Ranking clears first places, and an already ranked map wouldn't rebuild them
    if (map.status === "ranked") {
      throw httpError(400, "Map is already ranked");
    }

    if (map.status === "qualified") {
      if (!(await rankQualifiedMap(mapsetId, actor.id))) {
        throw httpError(400, "Map is not currently qualified");
      }
      return res.json({ success: true });
    }

    await withTxn(async (c) => {
      await markRanked(mapsetId, actor.id, c);
      await deleteFirstPlaces(mapsetId, c);
    });
    announceRanked(mapsetId);
    return res.json({ success: true });
  }));

  app.post("/unrankMap", generalWritesLimiter, verifyAuth, route("Failed to unrank map", async (req, res) => {
    const { map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (u) => u.is_admin || u.is_rank_manager,
    });
    // Qualified and loved maps have their own way back, so this can't get round either
    if (map.status !== "ranked") {
      throw httpError(400, "Map is not currently ranked");
    }
    const { scoresUpdated, usersUpdated } = await withTxn(async (c) => {
      // Lock the players before the map row, the same order a submit does
      await lockMapsetPlayers(mapsetId, c, { rankedOnly: true });
      if (!(await markUnrankedFromRanked(mapsetId, c))) {
        throw httpError(400, "Map is not currently ranked");
      }
      await clearNominations(mapsetId, c);
      return removeRankedStatus(mapsetId, c);
    });
    return res.json({
      success: true, scoresUnranked: scoresUpdated, usersUpdated
    });
  }));

  app.post("/nominateMap", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to nominate map", async (req, res) => {
    const { actor, map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (a) => a.is_admin || a.is_rank_manager || a.is_nominator,
    });
    if (map.status === "ranked") {
      throw httpError(400, "Cannot nominate a ranked map");
    }
    if (map.status === "qualified") {
      throw httpError(400, "Map is already qualified");
    }
    if (map.status === "custom") {
      throw httpError(400, "Cannot nominate custom maps (spacebar or catch notes)");
    }
    if (map.multiple_media) {
      throw httpError(400, MULTIPLE_MEDIA_ERROR);
    }
    if (map.mapper_id === actor.id && !actor.is_admin) {
      throw httpError(400, "Cannot nominate your own map");
    }

    const result = await withTxn(async (c) => {
      // Lock the players before the map row, the same order a submit does
      await lockMapsetPlayers(mapsetId, c, { rankedOnly: true });
      if (!(await insertNomination(actor.id, mapsetId, c))) return { already: true };
      const count = await incrementNominationCount(mapsetId, c);
      const willQualify = count >= 2;
      if (willQualify) await qualifyMap(mapsetId, actor.id, c);
      return { count, willQualify };
    });

    if (result.already) {
      throw httpError(400, "You have already nominated this map");
    }
    if (result.willQualify) await sendQualifiedNotifications(mapsetId);
    return res.json({
      success: true, nominationCount: result.count, qualified: result.willQualify
    });
  }));

  app.post("/qualifyMap", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to qualify map", async (req, res) => {
    const { actor, map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (a) => a.is_admin,
    });
    if (map.status === "custom") {
      throw httpError(400, "Cannot qualify custom maps (spacebar or catch notes)");
    }
    // Qualifying again would reset qualified_at and restart the auto-rank timer
    if (map.status === "qualified") {
      throw httpError(400, "Map is already qualified");
    }
    if (map.multiple_media) {
      throw httpError(400, MULTIPLE_MEDIA_ERROR);
    }
    await qualifyMap(mapsetId, actor.id);
    await sendQualifiedNotifications(mapsetId);
    return res.json({ success: true });
  }));

  app.post("/disqualifyMap", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to disqualify map", async (req, res) => {
    const { map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (a) => a.is_admin || a.is_rank_manager || a.is_nominator,
    });
    if (map.status !== "qualified") {
      throw httpError(400, "Map is not currently qualified");
    }
    await withTxn(async (c) => {
      if (!(await markDisqualified(mapsetId, c))) {
        throw httpError(400, "Map is not currently qualified");
      }
      await clearNominations(mapsetId, c);
      await deleteFirstPlaces(mapsetId, c);
    });
    return res.json({ success: true });
  }));

  app.post("/loveMap", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to love map", async (req, res) => {
    const { actor, map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (a) => a.is_admin || a.is_rank_manager,
    });
    const refuseLove = (status: string): void => {
      if (status === "custom") {
        throw httpError(400, "Cannot love custom maps (spacebar or catch notes)");
      }
      if (status === "loved") {
        throw httpError(400, "Map is already loved");
      }
      if (!actor.is_admin && status !== "unranked") {
        throw httpError(403, "Only unranked maps can be loved");
      }
    };
    refuseLove(map.status);

    const { previousStatus, scoresUpdated, usersUpdated } = await withTxn(async (c) => {
      // Lock the players before the map row, the same order a submit does
      // The status is checked again, as it may have changed since it was read
      await lockMapsetPlayers(mapsetId, c, { rankedOnly: true });
      const locked = (await c.query<{ status: string }>(
        `SELECT status FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL FOR UPDATE`, [mapsetId])).rows[0];
      if (!locked) throw httpError(404, "Map not found");
      refuseLove(locked.status);
      let result = { scoresUpdated: 0, usersUpdated: 0 };
      if (locked.status === "ranked") {
        result = await removeRankedStatus(mapsetId, c);
      }
      // Always, because the loved era starts now
      await deleteFirstPlaces(mapsetId, c);
      await markLoved(mapsetId, c);
      await clearNominations(mapsetId, c);
      return { previousStatus: locked.status, ...result };
    });
    return res.json({ success: true, previousStatus, scoresUpdated, usersUpdated });
  }));

  app.post("/unloveMap", generalWritesLimiter, verifyAuth, route("Failed to unlove map", async (req, res) => {
    const { map, mapsetId } = await loadMapsetForActor(req, {
      permCheck: (u) => u.is_admin,
    });
    if (map.status !== "loved") {
      throw httpError(400, "Map is not currently loved");
    }
    await withTxn(async (c) => {
      await markUnloved(mapsetId, c);
      await clearNominations(mapsetId, c);
      await deleteFirstPlaces(mapsetId, c);
    });
    return res.json({ success: true });
  }));

  // Leaving out offsetMs just reads the current value
  app.post("/setOnlineOffset", generalWritesLimiter, verifyAuthOrBotSecret, route("Failed to set online offset", async (req, res) => {
    const { actor, map, mapsetId } = await loadMapsetForActor(req, { permCheck: canSetOnlineOffset });
    const title = `${map.artist_name} - ${map.song_name}`;
    if (!ONLINE_OFFSET_STATUSES.has(map.status)) {
      throw httpError(400, "Online offsets can only be set on ranked or loved maps");
    }
    const { offsetMs } = req.body as { offsetMs?: unknown };
    if (offsetMs === undefined || offsetMs === null) {
      return res.json({ success: true, mapsetId, title, offsetMs: map.online_offset_ms });
    }
    const invalid = validateOnlineOffset(offsetMs);
    if (invalid) throw httpError(400, invalid);
    const result = await setOnlineOffset(mapsetId, offsetMs as number, {
      setBy: actor.id, source: req.isBot ? "bot" : "web",
    });
    return res.json({ success: true, mapsetId, title, ...result });
  }));
}

export { registerRankingRoutes };
