// Ranking changes and the player recomputes they trigger, whose bulk maths must
// match what a fresh submit works out
import { submitScore } from "../src/score/submission/submitScore";
import {
  removeRankedStatus, rankQualifiedMap, qualifyMap,
} from "../src/ranking/ranking";
import { autoRank } from "../src/cron/jobs/autoRank";
import {
  pool, seedBaseline, seedMap, seedPlayer, userRow,
  getStats, getBoard, getFirstPlace, countScores,
  setStatus, backdateScores, getStatusSince, getEraBoard, getEraScorerCount,
} from "./pgSeed";
import { ssScore, bScore } from "./fixtures";
import { rebuildFirstPlaces } from "../src/admin/recompute";
import { registerRankingRoutes } from "../src/routes/ranking";
import { collectRoutes, callRoute } from "./stubRoutes";

beforeEach(async () => {
  await seedBaseline();
});

afterAll(async () => {
  await pool.end();
});

describe("ranking transitions", () => {
  test("unrank flips scores and recomputes stats to match a fresh submit", async () => {
    // Two maps, so the recompute still has plays left to weigh
    await seedMap({ id: "bm2", diffId: "diff2" });

    await submitScore(ssScore(), userRow());
    await submitScore(bScore({ mapId: "bm2" }), userRow());
    const before = (await getStats("user1"))!;
    expect(before.totalPP).toBeGreaterThan(0);

    // Unrank bm1, so only bm2's play should be left in the totals
    const result = await removeRankedStatus("bm1");
    expect(result.scoresUpdated).toBe(1);
    expect(result.usersUpdated).toBe(1);

    const after = (await getStats("user1"))!;
    const { rows } = await pool.query(
      `SELECT pp::float8 AS pp, accuracy::float8 AS accuracy FROM scores
       WHERE user_id = 'user1' AND is_ranked`);
    expect(rows).toHaveLength(1);
    // The weight is 0.95^0 = 1, so the totals equal the one play that's left
    expect(after.totalPP).toBeCloseTo(rows[0].pp, 9);
    expect(after.accuracy).toBeCloseTo(rows[0].accuracy, 9);

    // This should always hold, because a fresh submit on bm2 works out the same base
    await submitScore(ssScore({ mapId: "bm2" }), userRow());
    const final = (await getStats("user1"))!;
    const top = await pool.query(
      `SELECT pp::float8 AS pp FROM (
         SELECT DISTINCT ON (mapset_id, difficulty_name) pp
         FROM scores WHERE user_id = 'user1' AND is_ranked AND pp IS NOT NULL
         ORDER BY mapset_id, difficulty_name, pp DESC, played_at DESC, id DESC
       ) b ORDER BY pp DESC`);
    const expected = top.rows.reduce((s, r, i) => s + r.pp * Math.pow(0.95, i), 0);
    expect(final.totalPP).toBeCloseTo(expected, 9);
  });

  test("unrank of all maps zeroes stats; first places cleared", async () => {
    await submitScore(ssScore(), userRow());
    await removeRankedStatus("bm1");
    const stats = (await getStats("user1"))!;
    expect(stats.totalPP).toBe(0);
    expect(stats.accuracy).toBe(0);
    const fp = await pool.query(`SELECT 1 FROM first_places WHERE mapset_id = 'bm1'`);
    expect(fp.rowCount).toBe(0);
  });

  test("qualifying a ranked map clears its first places", async () => {
    // First-place upkeep skips qualified maps, so a leftover ranked row would never be removed
    await submitScore(ssScore(), userRow());
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();

    await qualifyMap("bm1", "admin");

    const { rows } = await pool.query(
      `SELECT status, qualified_by FROM maps WHERE mapset_id = 'bm1'`);
    expect(rows[0].status).toBe("qualified");
    expect(rows[0].qualified_by).toBe("admin");
    expect(await getFirstPlace("user1", "bm1", "Normal")).toBeNull();
  });

  test("qualifying a ranked map unranks its scores and drops them from the totals", async () => {
    await submitScore(ssScore(), userRow());
    expect((await getStats("user1"))!.totalPP).toBeGreaterThan(0);

    const result = await qualifyMap("bm1", "admin");
    expect(result).toEqual({ scoresUpdated: 1, usersUpdated: 1 });

    const ranked = await pool.query(
      `SELECT 1 FROM scores WHERE mapset_id = 'bm1' AND is_ranked`);
    expect(ranked.rowCount).toBe(0);
    expect((await getStats("user1"))!.totalPP).toBe(0);
    const { rows } = await pool.query(
      `SELECT ranked_at FROM maps WHERE mapset_id = 'bm1'`);
    expect(rows[0].ranked_at).toBeNull();

    // Ranked again, the board starts empty, so the old ranked play shouldn't come back
    expect(await rankQualifiedMap("bm1", "system")).toBe(true);
    expect(await getEraBoard("bm1", "Normal")).toHaveLength(0);
  });

  test("/qualifyMap refuses an already-qualified map and keeps its timer", async () => {
    const routes = collectRoutes(registerRankingRoutes);
    await seedPlayer({ userId: "admin1", username: "Admin", isAdmin: true });
    await pool.query(
      `UPDATE maps SET status = 'qualified',
         qualified_at = now() - interval '3 days' WHERE mapset_id = 'bm1'`);
    const before = (await pool.query(
      `SELECT qualified_at FROM maps WHERE mapset_id = 'bm1'`)).rows[0].qualified_at;

    const res = await callRoute(routes["post /qualifyMap"],
      { body: { mapsetId: "bm1" }, userData: userRow("admin1", { is_admin: true }), isBot: false });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Map is already qualified" });
    const after = (await pool.query(
      `SELECT qualified_at FROM maps WHERE mapset_id = 'bm1'`)).rows[0].qualified_at;
    expect(after).toEqual(before);
  });

  test("rankQualifiedMap is conditional on qualified status", async () => {
    // bm1 is already ranked, so ranking it must be refused
    expect(await rankQualifiedMap("bm1", "system")).toBe(false);

    await pool.query(
      `UPDATE maps SET status = 'qualified', qualified_at = now() WHERE mapset_id = 'bm1'`);
    expect(await rankQualifiedMap("bm1", "system")).toBe(true);
    const { rows } = await pool.query(
      `SELECT status, ranked_at, ranked_by FROM maps WHERE mapset_id = 'bm1'`);
    expect(rows[0].status).toBe("ranked");
    expect(rows[0].ranked_at).not.toBeNull();
    expect(rows[0].ranked_by).toBe("system");
  });

  test("autoRank cron ranks expired qualified maps only", async () => {
    await pool.query(
      `UPDATE maps SET status = 'qualified',
         qualified_at = now() - interval '5 days' WHERE mapset_id = 'bm1'`);
    await seedMap({ id: "bm3", status: "qualified", diffId: "diff3" });
    await pool.query(
      `UPDATE maps SET qualified_at = now() - interval '1 day' WHERE mapset_id = 'bm3'`);

    await autoRank();
    const { rows } = await pool.query(
      `SELECT mapset_id, status FROM maps ORDER BY mapset_id`);
    const byId = Object.fromEntries(rows.map((r) => [r.mapset_id, r.status]));
    expect(byId.bm1).toBe("ranked");   // 5 days is past the 4-day timer
    expect(byId.bm3).toBe("qualified"); // 1 day, so it's left alone
  });

  test("qualified-era scores don't leak onto the ranked board after promotion", async () => {
    await pool.query(
      `UPDATE maps SET status = 'qualified', qualified_at = now() WHERE mapset_id = 'bm1'`);
    await submitScore(ssScore(), userRow()); // a submit while qualified: is_ranked=false
    expect(await countScores()).toBe(1);

    await rankQualifiedMap("bm1", "system");
    // the ranked board the route serves has to be empty, since the board starts fresh
    expect(await getEraBoard("bm1", "Normal")).toHaveLength(0);
    // the board helper that ignores status still shows the old play, since it's just data,
    // not a ranked leaderboard
    const board = await getBoard("bm1", "Normal");
    expect(board).toHaveLength(1);
  });

  test("invisible pre-rank scores don't hold #1 against post-rank plays", async () => {
    // rival beats everyone's score while the map is still qualified
    await seedPlayer({ userId: "user2", username: "rival" });
    await pool.query(
      `UPDATE maps SET status = 'qualified', qualified_at = now() WHERE mapset_id = 'bm1'`);
    await submitScore(ssScore({ userId: "user2", score: 3000 }),
      userRow("user2", { username: "rival" }));

    await rankQualifiedMap("bm1", "system");

    // A lower score set after ranking is #1 on the visible board, since the qualified 3000 isn't
    await submitScore(bScore({ score: 2000 }), userRow());
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user2", "bm1", "Normal")).toBeNull();

    // the achievement shows up in recent activity
    const { rows } = await pool.query(
      `SELECT recent_activity FROM player_stats WHERE user_id = 'user1'`);
    expect(rows[0].recent_activity.some((a: { type: string }) => a.type === "achieved_first_place")).toBe(true);

    // and the admin rebuild agrees with what happened live
    await rebuildFirstPlaces([["bm1", "Normal"]]);
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user2", "bm1", "Normal")).toBeNull();
  });
});

// Boards only show scores from after the current status began
// So clearing a board moves that start time, and leaves the scores alone
describe("leaderboard status eras", () => {
  test("status_since moves on a status change, and only on a status change", async () => {
    const initial = await getStatusSince("bm1");
    expect(initial).not.toBeNull();

    // an UPDATE that doesn't change the status must leave its start time alone
    await pool.query(`UPDATE maps SET play_count = play_count + 1 WHERE mapset_id = 'bm1'`);
    expect((await getStatusSince("bm1")).getTime()).toBe(initial.getTime());

    // A JS Date drops Postgres's microseconds, so we wait a millisecond before each change
    const nextMs = () => pool.query("SELECT pg_sleep(0.002)");

    await nextMs();
    await setStatus("bm1", "qualified");
    const qualified = await getStatusSince("bm1");
    expect(qualified.getTime()).toBeGreaterThan(initial.getTime());

    await nextMs();
    await setStatus("bm1", "loved");
    expect((await getStatusSince("bm1")).getTime()).toBeGreaterThan(qualified.getTime());

    // a deliberate repair stays put, because the trigger only fires when the status changes
    await pool.query(
      `UPDATE maps SET status_since = '2020-01-01T00:00:00Z' WHERE mapset_id = 'bm1'`);
    expect((await getStatusSince("bm1")).getUTCFullYear()).toBe(2020);
  });

  test("a qualified board hides pre-qualification scores", async () => {
    await seedPlayer({ userId: "user2", username: "rival" });
    await setStatus("bm1", "unranked");
    await submitScore(ssScore({ score: 3000 }), userRow());
    await backdateScores("bm1");

    await setStatus("bm1", "qualified");
    await submitScore(bScore({ userId: "user2", score: 2000 }),
      userRow("user2", { username: "rival" }));

    const board = (await getEraBoard("bm1", "Normal"))!;
    expect(board).toHaveLength(1);
    expect(board[0].user_id).toBe("user2");
    expect(await getEraScorerCount("bm1", "Normal")).toBe(1);

    // nothing was deleted: the play from while it was unranked is still on record
    expect(await countScores()).toBe(2);
    const kept = await pool.query(
      `SELECT score::float8 AS score FROM scores WHERE user_id = 'user1'`);
    expect(kept.rows[0].score).toBe(3000);
  });

  test("disqualify then re-qualify starts a third fresh board", async () => {
    await seedPlayer({ userId: "user2", username: "rival" });
    await seedPlayer({ userId: "user3", username: "third" });

    await setStatus("bm1", "qualified");
    await submitScore(ssScore({ score: 3000 }), userRow());
    await backdateScores("bm1");

    await setStatus("bm1", "unranked"); // disqualify
    await submitScore(ssScore({ userId: "user2", score: 2999 }),
      userRow("user2", { username: "rival" }));
    await backdateScores("bm1", "30 minutes");

    await setStatus("bm1", "qualified"); // qualify again
    await submitScore(bScore({ userId: "user3", score: 2000 }),
      userRow("user3", { username: "third" }));

    // the start time is when the current status began, not the first time it was ever qualified
    const board = (await getEraBoard("bm1", "Normal"))!;
    expect(board).toHaveLength(1);
    expect(board[0].user_id).toBe("user3");
    expect(await countScores()).toBe(3);
  });

  test("a loved board starts at the love, and demoted scores survive", async () => {
    await seedPlayer({ userId: "user2", username: "rival" });
    // the play from when it was ranked beats the loved one, 3000 to 2000, so only
    // the status start time can keep it off the board
    await submitScore(ssScore(), userRow());
    await backdateScores("bm1");

    // does what /loveMap does to a map that was ranked before
    await removeRankedStatus("bm1");
    await setStatus("bm1", "loved");
    await submitScore(bScore({ userId: "user2", score: 2000 }),
      userRow("user2", { username: "rival" }));

    const board = (await getEraBoard("bm1", "Normal"))!;
    expect(board).toHaveLength(1);
    expect(board[0].user_id).toBe("user2");

    const old = await pool.query(
      `SELECT is_ranked FROM scores WHERE user_id = 'user1'`);
    expect(old.rows[0].is_ranked).toBe(false); // demoted, not deleted
    expect(await countScores()).toBe(2);
  });

  test("a loved map assigns first place from a live submission", async () => {
    await seedPlayer({ userId: "user2", username: "rival" });
    await removeRankedStatus("bm1");
    await setStatus("bm1", "loved");

    await submitScore(bScore({ score: 2000 }), userRow());
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();

    // and it changes hands when a better score comes in while it's loved
    await submitScore(ssScore({ userId: "user2" }),
      userRow("user2", { username: "rival" }));
    expect(await getFirstPlace("user2", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user1", "bm1", "Normal")).toBeNull();

    // a play that doesn't beat your own best doesn't change the crown
    await submitScore(bScore({ userId: "user2", score: 1000 }),
      userRow("user2", { username: "rival" }));
    expect(await getFirstPlace("user2", "bm1", "Normal")).not.toBeNull();
  });

  test("a pre-love score can't hold #1 on a loved map", async () => {
    // the crown has to match the board
    await seedPlayer({ userId: "user2", username: "rival" });
    // rival's 3000 from when it was ranked beats the 2000 set after it was loved, on raw score
    await submitScore(ssScore({ userId: "user2" }),
      userRow("user2", { username: "rival" }));
    await backdateScores("bm1");

    await removeRankedStatus("bm1"); // this clears first_places too
    await setStatus("bm1", "loved");
    await submitScore(bScore({ score: 2000 }), userRow());

    // the board only shows user1, even though rival scored higher before it was loved
    const board = (await getEraBoard("bm1", "Normal"))!;
    expect(board).toHaveLength(1);
    expect(board[0].user_id).toBe("user1");

    // the live path and the admin rebuild both have to agree with it
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user2", "bm1", "Normal")).toBeNull();
    await rebuildFirstPlaces([["bm1", "Normal"]]);
    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user2", "bm1", "Normal")).toBeNull();
  });

  test("unranked and custom maps serve no leaderboard at all", async () => {
    await setStatus("bm1", "unranked");
    await submitScore(ssScore(), userRow());

    // null, not []. The board query never runs for these statuses
    expect(await getEraBoard("bm1", "Normal")).toBeNull();
    expect(await getEraScorerCount("bm1", "Normal")).toBe(0);

    await setStatus("bm1", "custom");
    expect(await getEraBoard("bm1", "Normal")).toBeNull();

    expect(await countScores()).toBe(1); // the play is still on record
  });

  test("difficulties are scoped independently", async () => {
    await seedMap({ id: "bm4", diffId: "diff4", difficulties: ["Normal", "Hard"] });
    await setStatus("bm4", "qualified");
    await submitScore(ssScore({ mapId: "bm4" }), userRow());

    expect(await getEraBoard("bm4", "Normal")).toHaveLength(1);
    expect(await getEraScorerCount("bm4", "Normal")).toBe(1);
    // the other difficulty has its own board, which is empty
    expect(await getEraBoard("bm4", "Hard")).toHaveLength(0);
    expect(await getEraScorerCount("bm4", "Hard")).toBe(0);
  });

  test("promotion to ranked clears the qualified board via both mechanisms", async () => {
    await setStatus("bm1", "qualified");
    await submitScore(ssScore(), userRow());
    await backdateScores("bm1");

    await rankQualifiedMap("bm1", "system");

    // is_ranked, which the ranked board filters on, and the status start time agree
    const ranked = await pool.query(
      `SELECT 1 FROM scores WHERE mapset_id = 'bm1' AND is_ranked`);
    expect(ranked.rowCount).toBe(0);
    expect(await getEraBoard("bm1", "Normal")).toHaveLength(0);
    expect(await countScores()).toBe(1);
  });
});
