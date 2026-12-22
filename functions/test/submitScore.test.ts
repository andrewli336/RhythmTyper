// submitScore end to end: what one submit writes to scores, player stats, boards,
// first places and country stats for each map status, and what it refuses
import { submitScore } from "../src/score/submission/submitScore";
import {
  pool, seedBaseline, seedMap, seedPlayer, userRow,
  getScore, getStats, getTopPlays, getBest, getBoard, getFirstPlace, getFirstPlaces,
  getCountryStats, countScores, getMapRow, getDifficultyPlayCount, setStatus,
} from "./pgSeed";
import { minimalReplay, ssScore, bScore } from "./fixtures";
import type { AppError } from "../src/http/appError";

beforeEach(async () => {
  await seedBaseline();
});

afterAll(async () => {
  await pool.end();
});

describe("submitScore", () => {
  test("first score on ranked map", async () => {
    const result = await submitScore(ssScore(), userRow());
    expect(result.success).toBe(true);
    expect(result.isRanked).toBe(true);
    expect(result.scoreId).toBeTruthy();

    const score = (await getScore(result.scoreId))!;
    expect(score.pp).toBeGreaterThan(0);
    expect(score.grade).toBe("SS");
    expect(score.isRanked).toBe(true);
    expect(score.difficultyId).toBe("diff1");
    expect(score.starRating).toBe(3);
    expect(score.replay_id).toBeTruthy();
    expect(score.pp_version).toBe("2.0.0");

    const stats = (await getStats("user1"))!;
    expect(stats.playCount).toBe(1);
    const topPlays = await getTopPlays("user1");
    expect(topPlays).toHaveLength(1);
    expect(stats.totalPP).toBeCloseTo(topPlays[0].pp, 6);
    expect(stats.accuracy).toBe(100);
    expect(stats.grades.ss).toBe(1);
    expect(stats.rankedScore).toBe(3000);
    expect(stats.globalRank).toBe(1);
    expect(stats.totalScore).toBe(3000);
    expect(stats.playTime).toBe(10);

    const best = await getBest("user1", "bm1", "Normal");
    expect(best.score).toBe(3000);
    expect(best.grade).toBe("SS");

    const board = await getBoard("bm1", "Normal");
    expect(board).toHaveLength(1);
    expect(board[0].uid).toBe("user1");
    expect(board[0].sc).toBe(3000);

    expect(await getFirstPlace("user1", "bm1", "Normal")).not.toBeNull();

    const map = await getMapRow("bm1");
    expect(map.play_count).toBe(1);
    expect(map.last_played).not.toBeNull();
    // The per-difficulty counter is kept up to date too
    expect(await getDifficultyPlayCount("diff1")).toBe(1);
  });

  test("better second score replaces top play", async () => {
    await submitScore(bScore(), userRow());
    const statsBefore = (await getStats("user1"))!;
    const topBefore = await getTopPlays("user1");

    await submitScore(ssScore(), userRow());
    const stats = (await getStats("user1"))!;
    const top = await getTopPlays("user1");
    expect(top).toHaveLength(1);
    expect(top[0].pp).toBeGreaterThan(topBefore[0].pp);
    expect(stats.totalPP).toBeGreaterThan(statsBefore.totalPP);
    expect(stats.grades.ss).toBe(1);
    expect(stats.grades.b).toBe(0);
    expect(stats.rankedScore).toBe(3000); // 2000 + (3000 - 2000)
    expect(stats.playCount).toBe(2);

    const best = await getBest("user1", "bm1", "Normal");
    expect(best.score).toBe(3000);
    expect(best.grade).toBe("SS");

    const board = await getBoard("bm1", "Normal");
    expect(board).toHaveLength(1);
    expect(board[0].sc).toBe(3000);
  });

  test("worse second score recorded but does not displace", async () => {
    await submitScore(ssScore(), userRow());
    const topBefore = await getTopPlays("user1");

    await submitScore(bScore(), userRow());
    const stats = (await getStats("user1"))!;
    const top = await getTopPlays("user1");
    expect(top[0].pp).toBeCloseTo(topBefore[0].pp, 6);
    expect(stats.rankedScore).toBe(3000);
    expect(stats.playCount).toBe(2);
    // The worse play doesn't change the grade counts, since SS is still the best grade
    expect(stats.grades.ss).toBe(1);
    expect(stats.grades.b).toBe(0);

    const best = await getBest("user1", "bm1", "Normal");
    expect(best.score).toBe(3000);
    expect(best.grade).toBe("SS");

    const board = await getBoard("bm1", "Normal");
    expect(board[0].sc).toBe(3000);
    expect(await countScores()).toBe(2);
  });

  test("every play keeps its replay, on a map without a board too", async () => {
    await pool.query(`DELETE FROM difficulties`);
    await pool.query(`DELETE FROM maps`);
    await seedMap({ status: "pending" });
    const result = await submitScore(ssScore(), userRow());
    expect((await getScore(result.scoreId))!.replay_id).toBeTruthy();
  });

  test("unranked map: recorded with PP, but no totals/leaderboard side effects", async () => {
    await pool.query(`DELETE FROM difficulties`);
    await pool.query(`DELETE FROM maps`);
    await seedMap({ status: "pending" });
    const result = await submitScore(ssScore({ replayData: undefined }), userRow());
    expect(result.isRanked).toBe(false);

    const score = (await getScore(result.scoreId))!;
    expect(score.pp).toBeGreaterThan(0);
    expect(score.pp_version).toBe("2.0.0");
    expect(score.isRanked).toBe(false);
    expect(score.replay_id).toBeNull();

    const stats = (await getStats("user1"))!;
    expect(stats.playCount).toBe(1);
    expect(await getTopPlays("user1")).toHaveLength(0);
    expect(stats.rankedScore).toBe(0);
    expect(stats.totalPP).toBe(0);

    expect(await getBest("user1", "bm1", "Normal")).toBeNull();
    expect(await getFirstPlace("user1", "bm1", "Normal")).toBeNull();
  });

  test("qualified map: PP + leaderboard, but no bestScores/topPlays/firstPlace", async () => {
    await pool.query(`DELETE FROM difficulties`);
    await pool.query(`DELETE FROM maps`);
    await seedMap({ status: "qualified" });
    const result = await submitScore(ssScore(), userRow());
    expect(result.isRanked).toBe(false);

    const score = (await getScore(result.scoreId))!;
    expect(score.pp).toBeGreaterThan(0);

    // The board (which ignores status) sees the score, but the ranked-only bests don't
    const board = await getBoard("bm1", "Normal");
    expect(board).toHaveLength(1);
    expect(await getTopPlays("user1")).toHaveLength(0);
    expect(await getBest("user1", "bm1", "Normal")).toBeNull();
    expect(await getFirstPlace("user1", "bm1", "Normal")).toBeNull();
  });

  test("NF mod + failed replay zeroes PP (quirk: reads original metadata)", async () => {
    const result = await submitScore(
      ssScore({
        mods: ["NF"],
        score: 1500,
        replayData: minimalReplay({ isFailed: true }),
      }), userRow());
    const score = (await getScore(result.scoreId))!;
    expect(score.pp).toBe(0);

    const board = await getBoard("bm1", "Normal");
    expect(board[0].sc).toBe(1500);
    expect(board[0].pp).toBe(0);
  });

  test("SD mod with a miss zeroes PP", async () => {
    const result = await submitScore(
      ssScore({
        mods: ["SD"],
        score: 2500,
        accuracy: 92,
        judgments: { perfect: 8, good: 1, ok: 0, miss: 1 },
        maxCombo: 8,
      }), userRow());
    const score = (await getScore(result.scoreId))!;
    expect(score.pp).toBe(0);
  });

  test("ranked map without replay data throws; nothing written", async () => {
    await expect(submitScore(ssScore({ replayData: undefined }), userRow()))
      .rejects.toThrow("Replay data required for ranked maps");
    expect(await countScores()).toBe(0);
  });

  test("invalid replay format throws before any write", async () => {
    await expect(
      submitScore(ssScore({ replayData: { inputs: [{ type: "bogus" }] } }), userRow())
    ).rejects.toThrow("Invalid replay data format");
    expect(await countScores()).toBe(0);
  });

  test("rejection paths: missing map, impossible score, over-max score", async () => {
    await expect(submitScore(ssScore({ mapId: "nope" }), userRow()))
      .rejects.toThrow(/Map not found/);
    await expect(submitScore(ssScore({ score: 0, accuracy: 100 }), userRow()))
      .rejects.toThrow("Invalid score: Cannot have 100% accuracy with 0 score");
    await expect(submitScore(ssScore({ score: 99999 }), userRow()))
      .rejects.toThrow("Invalid score submission");
    expect(await countScores()).toBe(0);
  });

  // route() answers an AppError with its own status and body, and anything else with a 500
  test("a client's mistake is refused with a 4xx and the same message", async () => {
    const cases: [Parameters<typeof ssScore>[0], number, string | RegExp][] = [
      [{ mapId: "nope" }, 404, "Map not found in database: nope"],
      [{ difficultyName: "Nope" }, 404, /^Difficulty "Nope" not found/],
      [{ mapId: { $ne: 1 } }, 400, "Invalid score submission"],
      [{ difficultyName: undefined }, 400, "Invalid score submission"],
      [{ score: 99999 }, 400, "Invalid score submission"],
      [{ mods: ["NOPE"] }, 400, "Invalid score submission"],
      [{ replayData: undefined }, 400, "Replay data required for ranked maps"],
      [{ replayData: { inputs: [{ type: "bogus" }] } }, 400, "Invalid replay data format"],
      [{ score: 0, accuracy: 100 }, 400, "Invalid score: Cannot have 100% accuracy with 0 score"],
    ];
    for (const [over, status, message] of cases) {
      const error = await submitScore(ssScore(over), userRow()).then(() => null, (e: AppError) => e);
      expect(error?.status).toBe(status);
      expect(error?.responseBody().error).toMatch(message);
      expect(Object.keys(error?.responseBody() ?? {})).toEqual(["error"]);
    }
    expect(await countScores()).toBe(0);
  });

  test("country stats and first-place takeover", async () => {
    await pool.query(`UPDATE users SET country = 'US' WHERE id = 'user1'`);
    await submitScore(bScore(), userRow("user1", { country: "US" }));

    const country = await getCountryStats("US");
    expect(country.total_play_count).toBe(1);
    expect(country.total_score).toBe(2000);
    expect(country.total_pp).toBeGreaterThan(0);

    await seedPlayer({ userId: "user2", username: "rival" });
    await submitScore(ssScore({ userId: "user2", username: "rival" }),
      userRow("user2", { username: "rival" }));

    expect(await getFirstPlace("user2", "bm1", "Normal")).not.toBeNull();
    expect(await getFirstPlace("user1", "bm1", "Normal")).toBeNull();

    const board = await getBoard("bm1", "Normal");
    expect(board).toHaveLength(2);
    expect(board[0].uid).toBe("user2");
    expect(board[1].uid).toBe("user1");

    // The player who lost #1 gets it in their activity feed (awaited after the commit)
    const loserStats = (await getStats("user1"))!;
    expect(loserStats.recentActivity[0].type).toBe("lost_first_place");
    expect(loserStats.recentActivity[0].takenByUserId).toBe("user2");
  });

// Leftover first places: after a submit, the board's first_places rows are exactly the
  // winners, no more and no fewer

  test("breaking a tie leaves exactly one untied row", async () => {
    await seedPlayer({ userId: "user2", username: "rival" });
    const rival = userRow("user2", { username: "rival" });
    await submitScore(bScore(), userRow());
    await submitScore(bScore({ userId: "user2", username: "rival" }), rival);

    let rows = await getFirstPlaces("bm1", "Normal");
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.is_tied)).toBe(true);

    // user1 breaks the tie, so user2's row goes too
    // This needs the delete to happen before the write, or it hits a unique violation (23505)
    await submitScore(ssScore(), userRow());
    rows = await getFirstPlaces("bm1", "Normal");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe("user1");
    expect(rows[0].is_tied).toBe(false);
  });

  test("a pre-existing stale row is swept when the crown changes hands", async () => {
    await submitScore(bScore(), userRow());
    // An old leftover row, tied so the one-untied-#1 index allows it
    await seedPlayer({ userId: "user3", username: "ghost" });
    await pool.query(
      `INSERT INTO first_places (user_id, mapset_id, difficulty_name, score_id, achieved_at, is_tied)
       VALUES ('user3','bm1','Normal','legacyshortid','2025-01-01T00:00:00Z', true)`);

    await seedPlayer({ userId: "user2", username: "rival" });
    await submitScore(ssScore({ userId: "user2", username: "rival" }),
      userRow("user2", { username: "rival" }));

    const rows = await getFirstPlaces("bm1", "Normal");
    expect(rows.map((r) => r.user_id)).toEqual(["user2"]);

    // Only the ACTUAL previous #1 is told they lost it, not the leftover row
    expect((await getStats("user1"))!.recentActivity[0].type).toBe("lost_first_place");
    const ghost = (await getStats("user3"))!;
    expect((ghost?.recentActivity || []).some((a: { type: string }) => a.type === "lost_first_place")).toBe(false);
  });

  test("a tie group wider than the top-50 window still crowns every winner", async () => {
    // 51 tied winners: the 51st is past position 50, so a top-50 cutoff would skip them
    const TIED = 51;
    for (let i = 2; i <= TIED; i++) {
      await seedPlayer({ userId: `u${i}`, username: `p${i}` });
      await pool.query(
        `INSERT INTO scores (id, short_id, user_id, mapset_id, difficulty_id,
           difficulty_name, score, accuracy, pp, max_combo, grade,
           perfect_count, good_count, ok_count, miss_count, mods, is_ranked,
           star_rating, od, played_at)
         VALUES ($1,$1,$2,'bm1','diff1','Normal',3000,100,100,10,'SS',
           10,0,0,0,'{}',true,3,5, now() - make_interval(mins => $3))`,
        [`seed${i}`, `u${i}`, TIED - i]);
    }
    await submitScore(ssScore(), userRow()); // user1 ties them all

    const rows = await getFirstPlaces("bm1", "Normal");
    expect(rows).toHaveLength(TIED);
    expect(rows.every((r) => r.is_tied)).toBe(true);
    expect(rows.map((r) => r.user_id)).toContain("user1");
  });

  test("global and country rank count visible players with more pp", async () => {
    await pool.query(`UPDATE users SET country = 'US' WHERE id = 'user1'`);
    const above = 1e9;
    const others: [string, string, number, boolean][] = [
      ["us_above", "US", above, false], // counts for both
      ["us_tied", "US", 0, false], // below user1 once they've scored
      ["gb_above", "GB", above, false], // counts for global only
      ["us_banned", "US", above, true], // never counted
    ];
    for (const [id, country, pp, banned] of others) {
      await seedPlayer({ userId: id, username: id, country });
      await pool.query(`UPDATE users SET banned = $2 WHERE id = $1`, [id, banned]);
      await pool.query(`INSERT INTO player_stats (user_id, total_pp) VALUES ($1, $2)`, [id, pp]);
    }

    await submitScore(ssScore(), userRow("user1", { country: "US" }));
    const stats = (await getStats("user1"))!;
    expect(stats.totalPP).toBeGreaterThan(0);
    expect(stats.globalRank).toBe(3);
    expect(stats.countryRank).toBe(2);
  });

  test("post-submit side effects are synchronous in PG", async () => {
    await submitScore(ssScore(), userRow());
    const stats = (await getStats("user1"))!;
    expect(stats).not.toBeNull();
    // The heatmap is updated inside the transaction, so today's UTC bucket is already incremented
    const day = new Date().toISOString().slice(0, 10);
    expect(stats.playHeatmap[day]).toBe(1);
    expect(stats.lastActivity).not.toBeNull();
  });
});

// Every status gets the shape check, every map with a board gets the full validation, and
// the accuracy is always worked out by the server
test("beating your own #1 doesn't log a new first place", async () => {
  await submitScore(bScore({ score: 2000 }), userRow());
  await submitScore(ssScore({ score: 3000 }), userRow());
  const { rows: [{ recent_activity }] } = await pool.query(
    "SELECT recent_activity FROM player_stats WHERE user_id = 'user1'");
  const firsts = recent_activity.filter((a: { type: string }) => a.type === "achieved_first_place");
  expect(firsts).toHaveLength(1);
});

describe("submission validation", () => {

  test.each([
    ["an infinite score", { score: Infinity }],
    ["a fractional score", { score: 2999.5 }],
    ["a negative combo", { maxCombo: -1 }],
    ["a negative judgment count", { judgments: { perfect: 15, good: 0, ok: 0, miss: -5 } }],
    ["a string judgment count", { judgments: { perfect: "10", good: 0, ok: 0, miss: 0 } }],
    ["no judgments", { judgments: undefined }],
  ])("%s is rejected on every status", async (_name, over) => {
    for (const status of ["ranked", "loved", "unranked"]) {
      await setStatus("bm1", status);
      await expect(submitScore(ssScore(over), userRow())).rejects.toThrow("Invalid score submission");
    }
    expect(await countScores()).toBe(0);
  });

  test("a loved board runs the full validation", async () => {
    await setStatus("bm1", "loved");
    await expect(submitScore(ssScore({ score: 3015 }), userRow()))
      .rejects.toThrow("Invalid score submission");
    await expect(submitScore(ssScore({ judgments: { perfect: 9, good: 0, ok: 0, miss: 0 } }), userRow()))
      .rejects.toThrow("Invalid score submission");
    expect(await countScores()).toBe(0);
  });

  test("a map without a board takes an ordinary play but not an absurd score", async () => {
    await setStatus("bm1", "unranked");
    await expect(submitScore(ssScore({ score: 9e15 }), userRow()))
      .rejects.toThrow("Invalid score submission");
    const ok = await submitScore(ssScore({ replayData: undefined }), userRow());
    expect(ok.success).toBe(true);
  });

  test("accuracy is derived from the judgments, not taken from the client", async () => {
    // 6 perfect + 3 good (half credit) + 1 miss is 75%, whatever the client says
    const result = await submitScore(bScore({ accuracy: 100 }), userRow());
    const { rows: [row] } = await pool.query(
      `SELECT accuracy::float8 AS accuracy, grade FROM scores WHERE id = $1`, [result.scoreId]);
    expect(row.accuracy).toBeCloseTo(75, 6);
    expect(row.grade).not.toBe("SS");
  });

  test("a play with no judgments is rejected, whatever the map's status", async () => {
    const empty = { perfect: 0, good: 0, ok: 0, miss: 0, caught: 0, catch_miss: 0 };
    for (const status of ["ranked", "unranked"]) {
      await setStatus("bm1", status);
      await expect(submitScore(ssScore({ score: 0, maxCombo: 0, judgments: empty,
        replayData: undefined }), userRow())).rejects.toThrow("Invalid score submission");
      await expect(submitScore(ssScore({ score: 0, maxCombo: 0, judgments: {},
        replayData: undefined }), userRow())).rejects.toThrow("Invalid score submission");
    }
    const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int AS n FROM scores`);
    expect(n).toBe(0);
  });

  test("unknown judgment keys are dropped", async () => {
    const result = await submitScore(ssScore({
      judgments: { perfect: 10, good: 0, ok: 0, miss: 0, bogus: 1e9 },
    }), userRow());
    expect((await getScore(result.scoreId))!.grade).toBe("SS");
  });
});

// A status change committed between the pre-transaction read and the maps lock must
// not leave the play saved under the old status
interface SubmitOutcome {
  ok?: Awaited<ReturnType<typeof submitScore>>;
  error?: AppError;
}

describe("a status change during the submit", () => {
  // Lock the maps row under `sql`, start the submit, wait until it's
  // stuck waiting on that row, then commit
  async function submitAcross(sql: string) {
    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query(sql);
      const submit = submitScore(ssScore(), userRow()).then(
        (r): SubmitOutcome => ({ ok: r }), (e: AppError): SubmitOutcome => ({ error: e }));
      let blocked = false;
      for (let i = 0; i < 400 && !blocked; i++) {
        const { rows: [{ n }] } = await pool.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query LIKE 'UPDATE maps SET play_count%'`);
        blocked = n > 0;
        if (!blocked) await new Promise((r) => setTimeout(r, 25));
      }
      await holder.query("COMMIT");
      expect(blocked).toBe(true);
      return await submit;
    } finally {
      holder.release();
    }
  }

  test("an unrank that lands mid-submit refuses the play", async () => {
    const result = await submitAcross(
      `UPDATE maps SET status = 'unranked' WHERE mapset_id = 'bm1'`);
    expect(result.error?.message).toBe("Map status changed during submission");
    // The code that makes the client refresh its statuses (apiMethods/scores.ts)
    expect(result.error?.code).toBe("MAP_STATUS_CHANGED");
    expect(result.error?.status).toBe(409);
    expect(await countScores()).toBe(0);
    expect((await getMapRow("bm1")).play_count).toBe(0);
  });

  test("a delete that lands mid-submit refuses the play", async () => {
    const result = await submitAcross(
      `UPDATE maps SET deleted_at = now() WHERE mapset_id = 'bm1'`);
    expect(result.error?.message).toBe("Map status changed during submission");
    expect(await countScores()).toBe(0);
  });

  test("a write that leaves the status alone does not", async () => {
    const result = await submitAcross(
      `UPDATE maps SET play_count = play_count WHERE mapset_id = 'bm1'`);
    expect(result.ok?.success).toBe(true);
    expect(await countScores()).toBe(1);
  });
});
