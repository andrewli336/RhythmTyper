// Stats endpoints for third parties (Discord bots, companion sites)
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { intParam, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { leaderboardLimiter } from "../http/limiters";
import {
  bestScoreEntry, allScoreEntry, bestPlayerBlock,
  visibleUsername, bestScores, bestRankedPlays, unplayedDifficulties, unplayedTotals,
  allScoresPage, playersByPP, nominatorRoster, snapshotDays, snapshotDay,
  snapshotEntries, topPlaysOnMyDifficulties,
  type BestRankBy,
} from "../repos/stats";

// The fields a comparison can be sorted by
type SortField = "pp" | "score" | "accuracy";
type Comparison = { difference: Record<SortField, number>; [field: string]: unknown };

// Which play per difficulty to pick; defaults to score so existing callers stay unchanged
const bestRankBy = (sortBy: unknown): BestRankBy => (sortBy === "pp" ? "pp" : "score");

// Which metric decides comparison order and head-to-head wins
const comparisonSortField = (sortBy: unknown): SortField =>
  (sortBy === "score" || sortBy === "accuracy" ? sortBy : "pp");

// The comparisons with the biggest difference first
function largestDifferences(comparisons: Comparison[], { sortBy, limit }: { sortBy?: unknown; limit?: unknown }): Comparison[] {
  const field = comparisonSortField(sortBy);
  comparisons.sort((a, b) => Math.abs(b.difference[field]) - Math.abs(a.difference[field]));
  return comparisons.slice(0, intParam(limit, 500, 1000));
}

// What compare matches plays by
const diffKey = (r: { mapset_id: string; difficulty_name: string }): string => `${r.mapset_id}_${r.difficulty_name}`;

const dateStr = (d: unknown): string => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

function registerStatsRoutes(app: Express): void {
  app.get("/v2/user/:userId/bestScores", leaderboardLimiter, route<ParamsRequest>("Failed to get best scores", async (req, res) => {
    const { userId } = req.params;
    if (!(await visibleUsername(userId))) return res.json({ scores: [] });

    const rows = await bestScores(userId, intParam(req.query.limit, 100, 500), bestRankBy(req.query.sortBy));
    const scores = rows.map(bestScoreEntry);
    return res.json({ scores });
  }));

  app.get("/v2/user/:userId/unplayedDifficulties", leaderboardLimiter, route<ParamsRequest>("Failed to get unplayed difficulties", async (req, res) => {
    const { userId } = req.params;
    const [unplayedRows, totals] = await Promise.all([
      unplayedDifficulties(userId, intParam(req.query.limit, 100, 500)),
      unplayedTotals(userId),
    ]);

    const unplayed = unplayedRows.map((r) => ({
      mapId: r.mapset_id, mapTitle: r.song_name, mapArtist: r.artist_name,
      difficultyName: r.name, starRating: r.star_rating
    }));
    return res.json({
      unplayed, totalRanked: totals.total_ranked, totalPlayed: totals.total_played
    });
  }));

  app.get("/v2/user/:userId/allScores", leaderboardLimiter, route<ParamsRequest>("Failed to get user scores", async (req, res) => {
    const { userId } = req.params;
    const { cursor } = req.query as Record<string, string | undefined>;
    const parsedLimit = intParam(req.query.limit, 100, 500);
    if (!(await visibleUsername(userId))) {
      return res.json({ scores: [], hasMore: false, nextCursor: null });
    }

    const rows = await allScoresPage(userId, cursor, parsedLimit);

    if (!rows.length) {
      return res.json({ scores: [], hasMore: false, nextCursor: null });
    }
    const scores = rows.map(allScoreEntry);
    const hasMore = rows.length === parsedLimit;
    res.set("Cache-Control", "public, max-age=300");
    res.json({
      scores,
      hasMore,
      nextCursor: hasMore ? rows[rows.length - 1].id : null,
    });
  }));

  app.get("/v2/players", leaderboardLimiter, route("Failed to get players", async (req, res) => {
    const rows = await playersByPP(intParam(req.query.limit, 10000, 10000));
    const players = rows.map((r) => ({
      userId: r.user_id,
      username: r.username || "",
      totalPP: r.total_pp || 0,
    }));
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ players });
  }));

  // The BN/RM list: who to ask
  app.get("/v2/nominators", leaderboardLimiter, route("Failed to get nominators", async (req, res) => {
    const rows = await nominatorRoster();
    const nominators = rows.map((r) => ({
      userId: r.id,
      username: r.username || "",
      discordId: r.discord_id || undefined,
      isNominator: r.is_nominator,
      isRankManager: r.is_rank_manager,
      isAdmin: r.is_admin,
      banned: r.banned,
    }));
    res.set("Cache-Control", "public, max-age=300");
    res.json({ nominators });
  }));

  app.get("/v2/leaderboard/snapshots", leaderboardLimiter, route(null, async (req, res) => {
    const rows = await snapshotDays(intParam(req.query.limit, 30, 365));
    const snapshots = rows.map((r) => ({
      date: dateStr(r.date),
      totalPlayers: r.total_players,
      topPlayer: r.top_player,
      averagePP: r.average_pp,
      countriesRepresented: r.countries_represented,
    }));
    res.json({ snapshots });
  }));

  app.get("/v2/leaderboard/snapshot/:date", leaderboardLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { date } = req.params;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw httpError(400, "Invalid date format. Use YYYY-MM-DD");
    }
    const day = await snapshotDay(date);
    if (!day) {
      throw httpError(404, "No snapshot found for this date");
    }
    const rows = await snapshotEntries(date);
    res.json({
      date: dateStr(day.date),
      totalPlayers: day.total_players,
      data: rows.map((r) => ({
        rank: r.rank,
        userId: r.user_id,
        username: r.username,
        country: r.country,
        totalPP: r.total_pp,
        totalPlaytime: r.total_playtime == null ? null : Number(r.total_playtime),
      })),
    });
  }));

  app.get("/v2/compare/:userId1/:userId2", leaderboardLimiter, route<ParamsRequest>("Failed to compare users", async (req, res) => {
    const { userId1, userId2 } = req.params;
    const rankBy = bestRankBy(req.query.sortBy);
    const winField = comparisonSortField(req.query.sortBy);

    // A banned or deleted player counts as having no plays
    const [name1, name2] = await Promise.all([visibleUsername(userId1), visibleUsername(userId2)]);
    const [best1, best2] = await Promise.all([
      name1 ? bestRankedPlays(userId1, rankBy) : [],
      name2 ? bestRankedPlays(userId2, rankBy) : [],
    ]);

    const map1 = new Map(best1.map((r) => [diffKey(r), r]));
    const map2 = new Map(best2.map((r) => [diffKey(r), r]));
    const allKeys = new Set([...map1.keys(), ...map2.keys()]);

    const comparisons: Comparison[] = [];
    let player1Wins = 0, player2Wins = 0, ties = 0;
    let player1Only = 0, player2Only = 0;
    for (const k of allKeys) {
      const p1 = map1.get(k);
      const p2 = map2.get(k);
      const any = (p1 || p2)!;
      comparisons.push({
        mapId: any.mapset_id,
        mapTitle: any.song_name,
        mapArtist: any.artist_name,
        difficultyName: any.difficulty_name,
        starRating: any.star_rating,
        player1: p1 ? bestPlayerBlock(p1) : null,
        player2: p2 ? bestPlayerBlock(p2) : null,
        difference: {
          score: (p1?.score || 0) - (p2?.score || 0),
          pp: (p1?.pp || 0) - (p2?.pp || 0),
          accuracy: (p1?.accuracy || 0) - (p2?.accuracy || 0),
        },
      });
      if (p1 && p2) {
        const v1 = p1[winField] ?? 0;
        const v2 = p2[winField] ?? 0;
        if (v1 > v2) player1Wins++;
        else if (v2 > v1) player2Wins++;
        else ties++;
      } else if (p1) player1Only++;
      else player2Only++;
    }

    return res.json({
      comparisons: largestDifferences(comparisons, req.query),
      summary: { player1Wins, player2Wins, ties, player1Only, player2Only,
        totalCompared: allKeys.size },
      player1Id: userId1,
      player1Username: name1 || userId1,
      player2Id: userId2,
      player2Username: name2 || userId2,
    });
  }));

  app.get("/v2/user/:userId/compareToTop", leaderboardLimiter, route<ParamsRequest>("Failed to compare to top scores", async (req, res) => {
    const { userId } = req.params;
    const rankBy = bestRankBy(req.query.sortBy);
    const username = await visibleUsername(userId);
    // A banned or deleted player counts as having no plays
    const mine = username ? await bestRankedPlays(userId, rankBy) : [];
    if (!mine.length) {
      return res.json({
        comparisons: [],
        summary: { userIsTop: 0, userBehind: 0, noTopScore: 0, totalCompared: 0 },
        userId,
        username: username || userId,
      });
    }

    // The #1 on the public board for each difficulty the user has played
    const tops = await topPlaysOnMyDifficulties(userId, rankBy);
    const topMap = new Map(tops.map((r) => [diffKey(r), r]));

    const comparisons: Comparison[] = [];
    let userIsTop = 0, userBehind = 0, noTopScore = 0;
    for (const r of mine) {
      const top = topMap.get(diffKey(r)) || null;
      const isUserTop = !!top && top.user_id === userId;
      if (!top) noTopScore++;
      else if (isUserTop) userIsTop++;
      else userBehind++;
      comparisons.push({
        mapId: r.mapset_id,
        mapTitle: r.song_name,
        mapArtist: r.artist_name,
        difficultyName: r.difficulty_name,
        starRating: r.star_rating,
        user: bestPlayerBlock(r),
        top: top ? { userId: top.user_id, ...bestPlayerBlock(top) } : null,
        difference: {
          score: r.score - (top?.score || 0),
          pp: (r.pp || 0) - (top?.pp || 0),
          accuracy: r.accuracy - (top?.accuracy || 0),
        },
        isUserTop,
      });
    }

    return res.json({
      comparisons: largestDifferences(comparisons, req.query),
      summary: { userIsTop, userBehind, noTopScore, totalCompared: mine.length },
      userId,
      username: username || userId,
    });
  }));
}

export { registerStatsRoutes };
