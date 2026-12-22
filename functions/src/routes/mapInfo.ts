// Reads for the map page: the board for the current status, a player's plays on a difficulty,
// the difficulty list and a score's replay
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { intParam, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { loadBoardScope } from "../db/boardScope";
import { judgmentsOf } from "../db/judgments";
import { leaderboardLimiter, readOnlyLimiter } from "../http/limiters";
import { s3, fetchReplayDoc } from "../storage/r2";
import {
  resolveMod, boardModSet, hasUnrankedMod,
} from "../../../shared/scoring/odCalculations";
import { BOARD_ORDERS, boardEntry, resolveDifficulty, boardRows, userBoardScoreRow, userPlayRows, difficultyStripRows, replayScoreByShortId, type BoardSort } from "../repos/mapInfo";

// A board entry sent without its `rank` (for the per-user endpoints)
function unrankedEntry(row: Parameters<typeof boardEntry>[0]) {
  const { rank: _rank, ...entry } = boardEntry(row, 0);
  return entry;
}

// 404s if the difficulty is gone or its map has no board
async function difficultyBoard(difficultyId: string) {
  const diff = await resolveDifficulty(difficultyId);
  if (!diff) throw httpError(404, "Difficulty not found");
  const scope = await loadBoardScope(diff.mapset_id);
  if (!scope.hasBoard) {
    throw httpError(404, { error: "Map has no leaderboard", status: scope.status });
  }
  return { diff, scope };
}

// Reads ?mods=: "NC,SD" gives ["DT","SD"], "" gives [] for no mods and a missing one gives null
// A bad or unranked mod gives undefined
function parseBoardMods(raw: unknown): string[] | null | undefined {
  if (raw === undefined) return null;
  const names = String(raw).split(",").map((m) => m.trim()).filter(Boolean);
  if (names.some((m) => resolveMod(m) === null) || hasUnrankedMod(names)) return undefined;
  return boardModSet(names);
}

function registerMapInfoRoutes(app: Express): void {
  app.get("/v2/map/:mapId/leaderboard", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { mapId } = req.params;
    const { difficulty = "Normal", limit = 50, sort = "score" } = req.query as Record<string, string | undefined>;
    const parsedLimit = parseInt(limit as string);
    // This goes straight into the SQL, so it has to be an integer
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw httpError(400, { error: "Invalid limit. Must be between 1 and 50.", maxLimit: 50 });
    }
    if (!Object.hasOwn(BOARD_ORDERS, sort)) {
      throw httpError(400, `Invalid sort. Must be one of: ${Object.keys(BOARD_ORDERS).join(", ")}.`);
    }
    const mods = parseBoardMods(req.query.mods);
    if (mods === undefined) {
      throw httpError(400, "Invalid mods. Use short names, e.g. mods=DT,SD.");
    }
    const scope = await loadBoardScope(mapId);
    // No board, but still send an array, since bots rely on this shape
    if (!scope.hasBoard) return res.json([]);
    const rows = await boardRows(scope, mapId, difficulty, sort as BoardSort, mods, parsedLimit);
    res.json(rows.map(boardEntry));
  }));

  // Note the plural: /v2/mapS/:id takes a DIFFICULTY id and /v2/map/:id a MAPSET id
  // So don't merge them
  // Scores key on difficulty_name because difficulty_id is NULL on old rows

  app.get("/v2/maps/:difficultyId/scores/users/:userId", leaderboardLimiter,
    route<ParamsRequest>("Failed to get user score", async (req, res) => {
      const { difficultyId, userId } = req.params;
      const { diff, scope } = await difficultyBoard(difficultyId);
      const row = await userBoardScoreRow(scope, diff.mapset_id, diff.name, userId);
      if (!row) throw httpError(404, "Score not found");

      res.set("Cache-Control", "public, max-age=60");
      // The board rank goes in top-level `position` (same as osu!)
      res.json({ position: row.position, score: unrankedEntry(row) });
    }));

  app.get("/v2/maps/:difficultyId/scores/users/:userId/all", leaderboardLimiter,
    route<ParamsRequest>("Failed to get user scores", async (req, res) => {
      const { difficultyId, userId } = req.params;
      const parsedLimit = intParam(req.query.limit, 100, 200);
      const { diff, scope } = await difficultyBoard(difficultyId);
      const rows = await userPlayRows(scope, diff.mapset_id, diff.name, userId, parsedLimit);
      res.set("Cache-Control", "public, max-age=60");
      res.json({ scores: rows.map(unrankedEntry) });
    }));

  app.get("/v2/map/:mapId/difficulties", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { mapId } = req.params;
    const rows = await difficultyStripRows(mapId);
    res.json(rows.map((d) => ({
      // An unplayed map has nowhere else to get the id /v2/maps/:difficultyId takes
      id: d.id,
      name: d.name,
      starRating: d.star_rating || 0,
      backgroundUrl: d.background_url,
      keyCount: d.key_count,
    })));
  }));

  // The replay itself, from R2 (replays/{replayId}.json.gz)
  app.get("/v2/score/:shortId/replay", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { shortId } = req.params;
    const s = await replayScoreByShortId(shortId);
    if (!s) throw httpError(404, "Score not found");
    if (!s.replay_id) throw httpError(404, "No replay data available");
    if (!s3) throw httpError(503, "Replay storage not configured");

    const replayDoc = await fetchReplayDoc(s.replay_id) as { replayData?: unknown } | null;
    if (!replayDoc) throw httpError(404, "Replay not found");

    res.json({
      scoreId: shortId,
      replay: replayDoc.replayData,
      metadata: {
        userId: s.user_id,
        mapId: s.mapset_id,
        difficultyName: s.difficulty_name,
        difficultyId: s.difficulty_id,
        accuracy: s.accuracy,
        score: Number(s.score),
        mods: s.mods || [],
        judgments: judgmentsOf(s),
      },
    });
  }));
}

export { registerMapInfoRoutes };
