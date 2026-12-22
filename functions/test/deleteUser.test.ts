// Deleting a player's account: everything of theirs is removed, and the counters
// and boards they touched are put back as if they'd never played
import { registerAdminRoutes } from "../src/routes/admin";
import { recomputeTotalsAll, rebuildFirstPlaces } from "../src/admin/recompute";
import { pool, seedBaseline, seedPlayer, seedMap, seedScore, getFirstPlaces } from "./pgSeed";
import { startApp, type TestApp } from "./httpHarness";

let app: TestApp;
beforeAll(async () => { app = await startApp(registerAdminRoutes); });
afterAll(async () => { await app.close(); await pool.end(); });

const count = async (sql: string, params: unknown[] = ["user1"]) =>
  (await pool.query(sql, params)).rows[0].n;

beforeEach(async () => {
  // user1 ("tester") is the account we delete, and user2 is a player who stays
  await seedBaseline();
  await seedPlayer({ userId: "admin", username: "admin", isAdmin: true });
  await seedPlayer({ userId: "user2", username: "Other" });
  await seedMap({ id: "bm2" });

  await seedScore({ id: "s-user1-a", userId: "user1", score: 900000 });
  await seedScore({ id: "s-user1-b", userId: "user1", mapsetId: "bm2", score: 800000 });
  await seedScore({ id: "s-user2-a", userId: "user2", score: 700000 });
  await pool.query(`UPDATE scores SET replay_id = id WHERE user_id = 'user1'`);
  await pool.query(`INSERT INTO player_stats (user_id) VALUES ('user1'), ('user2')`);
  await recomputeTotalsAll();
  await rebuildFirstPlaces([["bm1", "Normal"], ["bm2", "Normal"]]);

  await pool.query(`INSERT INTO attempts (user_id, mapset_id, difficulty_name, progress_ms, outcome, score_id)
                    VALUES ('user1', 'bm1', 'Normal', 10000, 'completed', 's-user1-a'),
                           ('user1', 'bm1', 'Normal', 5000, 'quit', NULL)`);
  await pool.query(`INSERT INTO replay_checks (score_id, status) VALUES ('s-user1-a', 'match')`);
  await pool.query(`INSERT INTO pinned_scores (user_id, score_id) VALUES ('user1', 's-user1-a')`);
  await pool.query(`INSERT INTO rank_history (user_id, date, rank, pp) VALUES ('user1', current_date, 1, 100)`);
  await pool.query(`INSERT INTO username_history (user_id, old_username, new_username) VALUES ('user1', 'Old', 'tester')`);
  // seedBaseline's TRUNCATE doesn't clear the snapshot tables
  await pool.query(`DELETE FROM leaderboard_snapshot_entries; DELETE FROM leaderboard_snapshot_days`);
  await pool.query(`INSERT INTO leaderboard_snapshot_days (date, top_player)
                    VALUES (current_date, '{"userId": "user1", "username": "tester"}')`);
  await pool.query(`INSERT INTO leaderboard_snapshot_entries (date, rank, user_id, username)
                    VALUES (current_date, 1, 'user1', 'tester'), (current_date, 2, 'user2', 'Other')`);
  // Social stuff, in both directions
  await pool.query(`INSERT INTO comments (id, mapset_id, user_id, body, like_count)
                    VALUES ('c1', 'bm1', 'user1', 'mine', 1), ('c2', 'bm1', 'user2', 'theirs', 1)`);
  await pool.query(`INSERT INTO comment_likes (comment_id, user_id) VALUES ('c1', 'user2'), ('c2', 'user1')`);
  await pool.query(`INSERT INTO favorites (user_id, mapset_id) VALUES ('user1', 'bm2')`);
  await pool.query(`UPDATE maps SET favorite_count = 1 WHERE mapset_id = 'bm2'`);
  await pool.query(`INSERT INTO follows (follower_id, followed_id) VALUES ('user1', 'user2'), ('user2', 'user1')`);
});

const del = (userId: string, confirmUsername?: string, token = "admin") =>
  app.request("post", "/admin/deleteUser", { token, body: { userId, confirmUsername } });

describe("POST /admin/deleteUser", () => {
  test("removes every row that is theirs and reports what went", async () => {
    const res = await del("user1", "tester");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true, userId: "user1", username: "tester",
      deleted: {
        scores: 2, attempts: 2, firstPlaces: 2, pins: 1, rankHistory: 1, snapshotEntries: 1,
        comments: 1, commentLikes: 1, favorites: 1, follows: 2,
      },
    });
    // Nothing is set up in the test environment, and nothing failed
    expect(res.body.followUp).toMatchObject({
      replays: "skipped", presence: "skipped", chatMessages: "skipped", authAccount: "skipped",
      ranks: "synced",
    });

    for (const table of ["users WHERE id", "player_stats WHERE user_id", "scores WHERE user_id",
      "attempts WHERE user_id", "first_places WHERE user_id", "rank_history WHERE user_id",
      "username_history WHERE user_id", "pinned_scores WHERE user_id", "comments WHERE user_id",
      "comment_likes WHERE user_id", "favorites WHERE user_id", "follows WHERE followed_id"]) {
      expect(await count(`SELECT count(*)::int AS n FROM ${table} = $1`)).toBe(0);
    }
    expect(await count(`SELECT count(*)::int AS n FROM replay_checks`, [])).toBe(0);
  });

  test("the counters, boards and ranks they touched are put back", async () => {
    await del("user1", "tester");
    // Their like on user2's comment, and their favourite
    expect(await count(`SELECT like_count AS n FROM comments WHERE id = 'c2'`, [])).toBe(0);
    expect(await count(`SELECT favorite_count AS n FROM maps WHERE mapset_id = 'bm2'`, [])).toBe(0);
    // user2 now has first place on bm1, and bm2 (no one else played it) has nobody
    expect((await getFirstPlaces("bm1", "Normal")).map((r) => r.user_id)).toEqual(["user2"]);
    expect(await getFirstPlaces("bm2", "Normal")).toEqual([]);
    expect(await count(`SELECT global_rank AS n FROM player_stats WHERE user_id = 'user2'`, [])).toBe(1);
    // Their snapshot row is removed, and the day they were on top loses its top_player
    const { rows } = await pool.query(
      `SELECT rank, user_id FROM leaderboard_snapshot_entries ORDER BY rank`);
    expect(rows).toEqual([{ rank: 2, user_id: "user2" }]);
    expect(await count(`SELECT count(*)::int AS n FROM leaderboard_snapshot_days
                         WHERE top_player IS NOT NULL`, [])).toBe(0);
  });

  test("a deleted map that names them as mapper no longer does", async () => {
    await pool.query(`UPDATE maps SET mapper_id = 'user1', deleted_at = now() WHERE mapset_id = 'bm2'`);
    expect((await del("user1", "tester")).status).toBe(200);
    expect(await count(`SELECT count(*)::int AS n FROM maps WHERE mapper_id = $1`)).toBe(0);
  });

  test("refuses a wrong confirmation, a role, a live map or a nomination, and deletes nothing", async () => {
    expect(await del("user1", "Tester")).toMatchObject({ status: 400 });
    expect((await del("user1")).status).toBe(400);
    expect((await del("ghost", "ghost")).status).toBe(404);
    expect((await del("user1", "tester", "user2")).status).toBe(403);

    await pool.query(`UPDATE users SET is_nominator = true WHERE id = 'user1'`);
    expect((await del("user1", "tester")).status).toBe(409);
    await pool.query(`UPDATE users SET is_nominator = false WHERE id = 'user1'`);

    await pool.query(`INSERT INTO nominations (id, mapset_id, nominator_id) VALUES ('n1', 'bm2', 'user1')`);
    expect((await del("user1", "tester")).status).toBe(409);
    await pool.query(`DELETE FROM nominations`);

    await pool.query(`UPDATE maps SET mapper_id = 'user1' WHERE mapset_id = 'bm2'`);
    expect((await del("user1", "tester")).status).toBe(409);

    expect(await count(`SELECT count(*)::int AS n FROM scores WHERE user_id = $1`)).toBe(2);
    expect(await count(`SELECT count(*)::int AS n FROM users WHERE id = $1`)).toBe(1);
  });
});
