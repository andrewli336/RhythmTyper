// player flags: score and attempt storage, admin listing and review
import { registerAdminRoutes } from "../src/routes/admin";
import { submitScore } from "../src/score/submission/submitScore";
import { recordAttempts } from "../src/db/attempts";
import { withTxn } from "../src/db/txn";
import { pool, seedBaseline, seedPlayer, userRow } from "./pgSeed";
import { ssScore } from "./fixtures";
import { startApp, type TestApp } from "./httpHarness";

interface FlagRow {
  id: string | number;
  score_id: string | null;
  source: string;
  kind: string;
  details: { count: number; firstInputIndex: number | null; keys: string[] };
  status: string;
  reviewed_by: string | null;
  reviewed_at: Date | null;
}

interface FlaggedPlayersBody {
  success: boolean;
  players: {
    userId: string;
    username: string;
    flagCount: number;
    flags: {
      id: number;
      kind: string;
      details: { count: number; firstInputIndex: number | null; keys: string[] };
      mapsetId: string;
      difficultyName: string;
      scoreId: string | null;
      createdAt: string;
    }[];
  }[];
}

interface ReviewBody {
  success: boolean;
  updated: number;
}

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const DOWN = { kind: "untrusted-keydown", count: 1, firstInputIndex: 2, keys: ["a"] };
const UP = { kind: "untrusted-keyup", count: 1, firstInputIndex: 3, keys: ["Enter"] };

let app: TestApp;
beforeAll(async () => { app = await startApp(registerAdminRoutes); });
afterAll(async () => { await app.close(); await pool.end(); });

beforeEach(async () => {
  await seedBaseline();
  await seedPlayer({ userId: "admin", username: "admin", isAdmin: true });
});

const flagsOf = async (userId = "user1") => {
  const { rows } = await pool.query<FlagRow>(
    `SELECT id, score_id, source, kind, details, status, reviewed_by, reviewed_at
       FROM player_flags WHERE user_id = $1 ORDER BY id`, [userId]);
  return rows;
};

const recordAttempt = (flags: unknown[]) => withTxn((c) => recordAttempts(c, "user1", [{
  id: ATTEMPT_ID, mapsetId: "bm1", difficultyName: "Normal",
  progressMs: 1000, rate: 1, outcome: "retry", inputFlags: flags,
}]));

describe("player flags", () => {
  test("a score submission stores merged pending flags without changing the play", async () => {
    const result = await submitScore(ssScore({
      inputFlags: [
        { kind: "untrusted-keydown", count: 2, firstInputIndex: 3, keys: ["A", "a", "b"] },
        { kind: "untrusted-keydown", count: 3, firstInputIndex: 5, keys: ["c"] },
        { kind: "untrusted-keyup", count: 1, firstInputIndex: null, keys: ["Enter"] },
      ],
    }), userRow());
    expect(result).toMatchObject({ success: true, isRanked: true });

    const { rows: [score] } = await pool.query<{ grade: string; pp: number }>(
      `SELECT grade, pp::float8 AS pp FROM scores WHERE id = $1`, [result.scoreId]);
    expect(score.grade).toBe("SS");
    expect(score.pp).toBeGreaterThan(0);

    const rows = await flagsOf();
    expect(rows).toHaveLength(2);
    const down = rows.find((row) => row.kind === "untrusted-keydown")!;
    expect(down).toMatchObject({
      score_id: result.scoreId, source: `score:${result.scoreId}`, status: "pending",
    });
    expect(down.details).toEqual({ count: 5, firstInputIndex: 3, keys: ["a", "b", "c"] });
    const up = rows.find((row) => row.kind === "untrusted-keyup")!;
    expect(up.details).toEqual({ count: 1, firstInputIndex: null, keys: ["enter"] });
  });

  test("malformed and unknown flags are ignored and the score is still accepted", async () => {
    const result = await submitScore(ssScore({
      inputFlags: [
        null,
        { kind: "bogus", count: 1, firstInputIndex: 0, keys: ["a"] },
        { kind: "untrusted-keydown", count: 0, firstInputIndex: 0, keys: ["a"] },
        { kind: "untrusted-keydown", count: 1.5, firstInputIndex: 0, keys: ["a"] },
        { kind: "untrusted-keydown" },
      ],
    }), userRow());
    expect(result).toMatchObject({ success: true, isRanked: true });
    expect(await flagsOf()).toEqual([]);
  });

  test("attempt reports store flags idempotently without a score", async () => {
    expect(await recordAttempt([
      { kind: "untrusted-keydown", count: 1, firstInputIndex: 0, keys: ["a"] },
    ])).toBe(1);
    expect(await recordAttempt([
      { kind: "untrusted-keydown", count: 1, firstInputIndex: 0, keys: ["a"] },
    ])).toBe(0);

    const rows = await flagsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      score_id: null, source: `attempt:${ATTEMPT_ID}`,
      kind: "untrusted-keydown", status: "pending",
    });
    expect(rows[0].details).toEqual({ count: 1, firstInputIndex: 0, keys: ["a"] });
  });

  test("deleting a score removes linked flags but keeps attempt flags", async () => {
    const result = await submitScore(ssScore({ inputFlags: [DOWN] }), userRow());
    await recordAttempt([UP]);

    await pool.query(`DELETE FROM scores WHERE id = $1`, [result.scoreId]);
    const rows = await flagsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ score_id: null, source: `attempt:${ATTEMPT_ID}` });
  });

  test("admin routes list a player's flags once and resolve pending rows", async () => {
    const result = await submitScore(ssScore({ inputFlags: [DOWN, UP] }), userRow());
    await recordAttempt([DOWN]);

    const listed = await app.request<FlaggedPlayersBody>("get", "/admin/flaggedPlayers", { token: "admin" });
    expect(listed.status).toBe(200);
    expect(listed.body.success).toBe(true);
    expect(listed.body.players).toHaveLength(1);
    const player = listed.body.players[0];
    expect(player).toMatchObject({ userId: "user1", username: "tester", flagCount: 3 });
    expect(player.flags).toHaveLength(3);
    const linked = player.flags.find(
      (flag) => flag.scoreId === result.scoreId && flag.kind === "untrusted-keydown")!;
    expect(linked).toMatchObject({
      kind: "untrusted-keydown", mapsetId: "bm1", difficultyName: "Normal", scoreId: result.scoreId,
    });

    const reviewed = await app.request<ReviewBody>("post", "/admin/reviewPlayerFlags", {
      token: "admin", body: { flagId: linked.id, status: "confirmed" },
    });
    expect(reviewed).toMatchObject({ status: 200, body: { success: true, updated: 1 } });
    const row = (await flagsOf()).find((flag) => Number(flag.id) === linked.id)!;
    expect(row).toMatchObject({ status: "confirmed", reviewed_by: "admin" });
    expect(row.reviewed_at).not.toBeNull();

    const noPending = await app.request<{ error: string }>("post", "/admin/reviewPlayerFlags", {
      token: "admin", body: { flagId: linked.id, status: "cleared" },
    });
    expect(noPending.status).toBe(404);
    expect(noPending.body.error).toBe("No pending flag with that id");

    const pending = await app.request<FlaggedPlayersBody>("get", "/admin/flaggedPlayers", { token: "admin" });
    expect(pending.body.players[0]).toMatchObject({ flagCount: 2 });
    expect(pending.body.players[0].flags).toHaveLength(2);

    const unresolved = await app.request<ReviewBody>("post", "/admin/reviewPlayerFlags", {
      token: "admin", body: { userId: "user1", status: "cleared" },
    });
    expect(unresolved).toMatchObject({ status: 200, body: { success: true, updated: 2 } });

    const noneLeft = await app.request<FlaggedPlayersBody>("get", "/admin/flaggedPlayers", { token: "admin" });
    expect(noneLeft.body.players).toEqual([]);
    const confirmed = await app.request<FlaggedPlayersBody>(
      "get", "/admin/flaggedPlayers?status=confirmed", { token: "admin" });
    expect(confirmed.body.players[0]).toMatchObject({ userId: "user1", flagCount: 1 });

    const { rows: [score] } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM scores WHERE id = $1`, [result.scoreId]);
    const { rows: [user] } = await pool.query<{ banned: boolean }>(
      `SELECT banned FROM users WHERE id = 'user1'`);
    expect(score.n).toBe(1);
    expect(user.banned).toBe(false);
  });

  test("admin routes reject invalid review input and missing pending flags", async () => {
    const badStatus = await app.request("get", "/admin/flaggedPlayers?status=bogus", { token: "admin" });
    expect(badStatus.status).toBe(400);

    const cases = [
      { status: "pending", flagId: 1 },
      { status: "confirmed", flagId: 1, userId: "user1" },
      { status: "confirmed" },
      { status: "confirmed", flagId: "1" },
    ];
    for (const body of cases) {
      const res = await app.request("post", "/admin/reviewPlayerFlags", { token: "admin", body });
      expect(res.status).toBe(400);
    }

    const noFlag = await app.request<{ error: string }>("post", "/admin/reviewPlayerFlags", {
      token: "admin", body: { flagId: 9999, status: "confirmed" },
    });
    expect(noFlag.status).toBe(404);
    expect(noFlag.body.error).toBe("No pending flag with that id");
    const noUser = await app.request<{ error: string }>("post", "/admin/reviewPlayerFlags", {
      token: "admin", body: { userId: "user1", status: "cleared" },
    });
    expect(noUser.status).toBe(404);
    expect(noUser.body.error).toBe("No pending flags for that player");
  });
});
