// Stats endpoints: best play selection and ordering by score (default) or pp
import { registerStatsRoutes } from "../src/routes/stats";
import { pool, seedBaseline, seedPlayer, seedMap, seedScore } from "./pgSeed";
import { startApp, type TestApp } from "./httpHarness";

let app: TestApp;
beforeAll(async () => { app = await startApp(registerStatsRoutes); });
afterAll(async () => { await app.close(); await pool.end(); });

beforeEach(async () => {
  await seedBaseline();
  await seedPlayer({ userId: "user2", username: "rival" });
  await seedMap({ id: "bm2" });
  await seedMap({ id: "bm3" });
});

describe("GET /v2/user/:userId/bestScores", () => {
  test("defaults to highest score per difficulty and switches to pp when sortBy=pp", async () => {
    // On bm1: highest score has NULL pp, second score has lower pp, mod play has highest pp (tests window NULLS LAST)
    await seedScore({ id: "s-bm1-null", mapsetId: "bm1", score: 970000, pp: null, minutesAgo: 12 });
    await seedScore({ id: "s-bm1-score", mapsetId: "bm1", score: 950000, pp: 120, minutesAgo: 10 });
    await seedScore({ id: "s-bm1-pp", mapsetId: "bm1", score: 800000, pp: 300, mods: ["DT"], minutesAgo: 5 });
    // On bm2: high score and moderate pp
    await seedScore({ id: "s-bm2", mapsetId: "bm2", score: 990000, pp: 150, minutesAgo: 2 });
    // On bm3: only a ranked play with NULL pp, which must sort last under sortBy=pp (tests list NULLS LAST)
    await seedScore({ id: "s-bm3-null", mapsetId: "bm3", score: 980000, pp: null, minutesAgo: 1 });

    const byScore = await app.request<{ scores: { mapId: string; score: number; pp: number }[] }>(
      "get", "/v2/user/user1/bestScores");
    expect(byScore.status).toBe(200);
    expect(byScore.body.scores.map((s) => [s.mapId, s.score, s.pp])).toEqual([
      ["bm2", 990000, 150],
      ["bm3", 980000, 0],
      ["bm1", 970000, 0],
    ]);

    const fallback = await app.request<{ scores: { mapId: string; score: number; pp: number }[] }>(
      "get", "/v2/user/user1/bestScores?sortBy=invalid");
    expect(fallback.status).toBe(200);
    expect(fallback.body.scores.map((s) => [s.mapId, s.score, s.pp])).toEqual([
      ["bm2", 990000, 150],
      ["bm3", 980000, 0],
      ["bm1", 970000, 0],
    ]);

    const byPp = await app.request<{ scores: { mapId: string; score: number; pp: number }[] }>(
      "get", "/v2/user/user1/bestScores?sortBy=pp");
    expect(byPp.status).toBe(200);
    expect(byPp.body.scores.map((s) => [s.mapId, s.score, s.pp])).toEqual([
      ["bm1", 800000, 300],
      ["bm2", 990000, 150],
      ["bm3", 980000, 0],
    ]);
  });

  test("breaks equal pp ties by higher score then earlier play time", async () => {
    await seedScore({ id: "s-low-score", mapsetId: "bm1", score: 700000, pp: 250, minutesAgo: 20 });
    await seedScore({ id: "s-early", mapsetId: "bm1", score: 850000, pp: 250, accuracy: 97, minutesAgo: 10 });
    await seedScore({ id: "s-late", mapsetId: "bm1", score: 850000, pp: 250, accuracy: 99, minutesAgo: 5 });

    const res = await app.request<{ scores: { score: number; accuracy: number }[] }>(
      "get", "/v2/user/user1/bestScores?sortBy=pp");
    expect(res.status).toBe(200);
    expect(res.body.scores).toHaveLength(1);
    expect(res.body.scores[0]).toMatchObject({ score: 850000, accuracy: 97 });
  });
});

describe("GET /v2/compare/:userId1/:userId2", () => {
  test("selects plays and tallies wins by score or pp while keeping default behavior", async () => {
    // user1: higher score (950k, 100 pp) and lower-score mod play (800k, 300 pp)
    await seedScore({ id: "u1-score", userId: "user1", mapsetId: "bm1", score: 950000, pp: 100, minutesAgo: 10 });
    await seedScore({ id: "u1-pp", userId: "user1", mapsetId: "bm1", score: 800000, pp: 300, mods: ["DT"], minutesAgo: 5 });
    // user2: one play (900k, 200 pp) -> beats u1-score on pp, loses to u1-score on score, loses to u1-pp on pp
    await seedScore({ id: "u2-only", userId: "user2", mapsetId: "bm1", score: 900000, pp: 200, minutesAgo: 8 });
    // bm2: null pp vs positive pp must count as a win, not a tie
    await seedScore({ id: "u1-null", userId: "user1", mapsetId: "bm2", score: 900000, pp: null, minutesAgo: 4 });
    await seedScore({ id: "u2-pos", userId: "user2", mapsetId: "bm2", score: 850000, pp: 50, minutesAgo: 3 });

    const def = await app.request<{
      comparisons: { mapId: string; player1: { score: number; pp: number } }[];
      summary: { player1Wins: number; player2Wins: number; ties: number };
    }>("get", "/v2/compare/user1/user2");
    expect(def.status).toBe(200);
    const defBm1 = def.body.comparisons.find((c) => c.mapId === "bm1")!;
    expect(defBm1.player1).toMatchObject({ score: 950000, pp: 100 });
    expect(def.body.summary).toMatchObject({ player1Wins: 0, player2Wins: 2, ties: 0 });

    const byPp = await app.request<{
      comparisons: { mapId: string; player1: { score: number; pp: number } }[];
      summary: { player1Wins: number; player2Wins: number; ties: number };
    }>("get", "/v2/compare/user1/user2?sortBy=pp");
    expect(byPp.status).toBe(200);
    const ppBm1 = byPp.body.comparisons.find((c) => c.mapId === "bm1")!;
    expect(ppBm1.player1).toMatchObject({ score: 800000, pp: 300 });
    expect(byPp.body.summary).toMatchObject({ player1Wins: 1, player2Wins: 1, ties: 0 });

    const byScore = await app.request<{
      comparisons: { mapId: string; player1: { score: number; pp: number } }[];
      summary: { player1Wins: number; player2Wins: number; ties: number };
    }>("get", "/v2/compare/user1/user2?sortBy=score");
    expect(byScore.status).toBe(200);
    const scoreBm1 = byScore.body.comparisons.find((c) => c.mapId === "bm1")!;
    expect(scoreBm1.player1).toMatchObject({ score: 950000, pp: 100 });
    expect(byScore.body.summary).toMatchObject({ player1Wins: 2, player2Wins: 0, ties: 0 });
  });

  test("tallies wins by accuracy when sortBy=accuracy while keeping score play selection", async () => {
    await seedScore({ id: "u1-acc", userId: "user1", mapsetId: "bm1", score: 950000, pp: 100, accuracy: 96, minutesAgo: 10 });
    await seedScore({ id: "u2-acc", userId: "user2", mapsetId: "bm1", score: 900000, pp: 100, accuracy: 99, minutesAgo: 5 });

    const byAcc = await app.request<{
      comparisons: { mapId: string; player1: { score: number; accuracy: number } }[];
      summary: { player1Wins: number; player2Wins: number; ties: number };
    }>("get", "/v2/compare/user1/user2?sortBy=accuracy");
    expect(byAcc.status).toBe(200);
    expect(byAcc.body.comparisons[0].player1).toMatchObject({ score: 950000, accuracy: 96 });
    expect(byAcc.body.summary).toMatchObject({ player1Wins: 0, player2Wins: 1, ties: 0 });
  });
});

describe("GET /v2/user/:userId/compareToTop", () => {
  test("matches user and board #1 selection for score (default) and pp with equal tie-breaking", async () => {
    // user2 holds #1 score (950k, 150 pp); user1 holds #1 pp (820k, 320 pp)
    await seedScore({ id: "u2-top-score", userId: "user2", mapsetId: "bm1", score: 950000, pp: 150, minutesAgo: 10 });
    await seedScore({ id: "u1-top-pp", userId: "user1", mapsetId: "bm1", score: 820000, pp: 320, mods: ["DT"], minutesAgo: 5 });
    // bm2: exact pp + score tie, user1 set it earlier so user1 is #1
    await seedScore({ id: "u1-tie-early", userId: "user1", mapsetId: "bm2", score: 900000, pp: 200, minutesAgo: 20 });
    await seedScore({ id: "u2-tie-late", userId: "user2", mapsetId: "bm2", score: 900000, pp: 200, minutesAgo: 10 });

    const byScore = await app.request<{
      comparisons: { mapId: string; isUserTop: boolean; top: { userId: string; score: number } }[];
      summary: { userIsTop: number; userBehind: number };
    }>("get", "/v2/user/user1/compareToTop");
    expect(byScore.status).toBe(200);
    expect(byScore.body.comparisons.find((c) => c.mapId === "bm1")).toMatchObject({
      isUserTop: false,
      top: { userId: "user2", score: 950000 },
    });
    expect(byScore.body.summary).toMatchObject({ userIsTop: 1, userBehind: 1 });

    const byPp = await app.request<{
      comparisons: { mapId: string; isUserTop: boolean; top: { userId: string; pp: number } }[];
      summary: { userIsTop: number; userBehind: number };
    }>("get", "/v2/user/user1/compareToTop?sortBy=pp");
    expect(byPp.status).toBe(200);
    expect(byPp.body.comparisons.find((c) => c.mapId === "bm1")).toMatchObject({
      isUserTop: true,
      top: { userId: "user1", pp: 320 },
    });
    expect(byPp.body.comparisons.find((c) => c.mapId === "bm2")).toMatchObject({
      isUserTop: true,
      top: { userId: "user1", pp: 200 },
    });
    expect(byPp.body.summary).toMatchObject({ userIsTop: 2, userBehind: 0 });
  });

  test("ignores unranked plays and banned users when picking #1 by pp", async () => {
    await seedPlayer({ userId: "banned1", username: "cheater" });
    await pool.query(`UPDATE users SET banned = true WHERE id = 'banned1'`);
    await seedScore({ id: "u1-ranked", userId: "user1", mapsetId: "bm1", score: 850000, pp: 200, minutesAgo: 10 });
    await seedScore({ id: "u2-unranked", userId: "user2", mapsetId: "bm1", score: 990000, pp: 500, isRanked: false, minutesAgo: 5 });
    await seedScore({ id: "banned-top", userId: "banned1", mapsetId: "bm1", score: 995000, pp: 600, minutesAgo: 3 });

    const byPp = await app.request<{
      comparisons: { mapId: string; isUserTop: boolean; top: { userId: string; pp: number } }[];
      summary: { userIsTop: number; userBehind: number };
    }>("get", "/v2/user/user1/compareToTop?sortBy=pp");
    expect(byPp.status).toBe(200);
    expect(byPp.body.comparisons).toHaveLength(1);
    expect(byPp.body.comparisons[0]).toMatchObject({
      mapId: "bm1",
      isUserTop: true,
      top: { userId: "user1", pp: 200 },
    });
    expect(byPp.body.summary).toMatchObject({ userIsTop: 1, userBehind: 0 });
  });
});
