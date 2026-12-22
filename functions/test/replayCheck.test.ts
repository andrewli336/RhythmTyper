// Replays on maps with a board are judged again
// On ranked maps the judged result is stored as the play, on others it's only measured
// Needs the judge bundle from scripts/build-headless-replay.ts
import fs from "fs";
import path from "path";
import { submitScore } from "../src/score/submission/submitScore";
import { drainReplayChecks, compareCounts, setRankedJudging } from "../src/score/replayCheck";
import { pool, seedBaseline, userRow } from "./pgSeed";
import { ssScore, bScore } from "./fixtures";

const bundleBuilt = fs.existsSync(path.join(__dirname, "..", "build", "headlessReplay.cjs"));
const withBundle = bundleBuilt ? test : test.skip;

// The seeded difficulty: ten "a" taps, one every 500ms starting at 0
const pressAll = (offsetMs = 0) => Array.from({ length: 10 }, (_, i) => [
  { type: "keydown", key: "a", timestamp: i * 500 + offsetMs, actualChar: "a" },
  { type: "keyup", key: "a", timestamp: i * 500 + offsetMs + 60, actualChar: "a" },
]).flat();

const checkOf = async (scoreId: string) => {
  await drainReplayChecks();
  return (await pool.query("SELECT * FROM replay_checks WHERE score_id = $1", [scoreId])).rows[0];
};

const scoreRow = async (scoreId: string) => (await pool.query(
  `SELECT score::int AS score, max_combo, accuracy::float8 AS accuracy, grade,
     perfect_count, good_count, ok_count, miss_count, caught_count, catch_miss_count
   FROM scores WHERE id = $1`, [scoreId])).rows[0];

beforeEach(async () => {
  await seedBaseline();
  setRankedJudging(true);
});

afterAll(async () => {
  await pool.end();
});

describe("replay check on submit", () => {
  withBundle("a replay that reproduces its counts is a match, and the first note may be pressed before 0", async () => {
    const replayData = { inputs: pressAll(-5), metadata: { version: "1.0.0", clientVersion: "1790000000000" } };
    // 3013 is the score the game gives for ten perfects in a row here
    const { scoreId } = await submitScore(ssScore({ score: 3013, replayData }), userRow());
    const check = await checkOf(scoreId);
    expect(check).toMatchObject({ status: "match", count_diff: 0, client_version: "1790000000000" });
    expect(check.judged).toMatchObject({ perfect: 10, miss: 0, maxCombo: 10, comboMatches: true });
    expect(check.judge_version).toMatch(/^[0-9a-f]{12}$/);
  });

  withBundle("a ranked replay that does not reproduce is stored as the replay judged it", async () => {
    // Submitted as 6/3/0/1 for 2000, but the replay hits all ten dead on
    const { scoreId } = await submitScore(bScore({ replayData: { inputs: pressAll(), metadata: {} } }), userRow());
    expect(await scoreRow(scoreId)).toEqual({
      score: 3013, max_combo: 10, accuracy: 100, grade: "SS",
      perfect_count: 10, good_count: 0, ok_count: 0, miss_count: 0, caught_count: null, catch_miss_count: null,
    });
    const check = await checkOf(scoreId);
    expect(check).toMatchObject({ status: "mismatch", count_diff: 8 });
    expect(check.replay_key).toMatch(/^replays\/.+\.json\.gz$/);
    // The player's totals come from the judged play
    const { rows: [stats] } = await pool.query(
      "SELECT ranked_score::int AS ranked_score, grades_ss FROM player_stats WHERE user_id = 'user1'");
    expect(stats).toMatchObject({ ranked_score: 3013, grades_ss: 1 });
  });

  withBundle("a ranked replay judged worse than submitted lowers the play", async () => {
    // Submitted as a full combo, but the replay only presses the first five notes
    const replayData = { inputs: pressAll().slice(0, 10), metadata: {} };
    const { scoreId } = await submitScore(ssScore({ score: 3013, replayData }), userRow());
    expect(await scoreRow(scoreId)).toMatchObject({
      perfect_count: 5, miss_count: 5, max_combo: 5, accuracy: 50, grade: "F",
    });
  });

  withBundle("the same counts with a different combo or score store the judged score", async () => {
    // All ten hit, as submitted, but with a score of 3000 where the game gives 3013
    const { scoreId } = await submitScore(ssScore({ replayData: { inputs: pressAll(), metadata: {} } }), userRow());
    const check = await checkOf(scoreId);
    expect(check).toMatchObject({ status: "mismatch", count_diff: 0 });
    expect(check.judged).toMatchObject({ comboMatches: true, scoreMatches: false });
    expect(await scoreRow(scoreId)).toMatchObject({ score: 3013, perfect_count: 10 });
  });

  withBundle("a loved play that does not reproduce is a mismatch, and the score stands", async () => {
    await pool.query("UPDATE maps SET status = 'loved' WHERE mapset_id = 'bm1'");
    const { scoreId } = await submitScore(bScore({ replayData: { inputs: pressAll(), metadata: {} } }), userRow());
    expect(await checkOf(scoreId)).toMatchObject({ status: "mismatch", count_diff: 8 });
    expect(await scoreRow(scoreId)).toMatchObject({ score: 2000, perfect_count: 6, miss_count: 1 });
  });

  withBundle("whether a ranked play failed is the judge's answer, not the client's", async () => {
    // A No Fail run that misses every note fails, whatever the client says
    const replayData = { inputs: [], metadata: { isFailed: false } };
    const { scoreId } = await submitScore(ssScore({ mods: ["NF"], replayData }), userRow());
    const { rows: [row] } = await pool.query("SELECT failed, pp FROM scores WHERE id = $1", [scoreId]);
    expect(row).toMatchObject({ failed: true });
    expect(Number(row.pp)).toBe(0);
  });

  withBundle("a map without a board is not checked", async () => {
    await pool.query("UPDATE maps SET status = 'unranked' WHERE mapset_id = 'bm1'");
    const { scoreId } = await submitScore(ssScore({ replayData: { inputs: pressAll(), metadata: {} } }), userRow());
    expect(await checkOf(scoreId)).toBeUndefined();
  });
});

test("counts compare on the keys submitted; an absent catch count is not compared", () => {
  const judged = { perfect: 9, good: 1, ok: 0, miss: 0, caught: 2, catch_miss: 0 };
  expect(compareCounts({ perfect: 9, good: 1, ok: 0, miss: 0 }, judged)).toEqual({ matches: true, diff: 0 });
  expect(compareCounts({ perfect: 10, good: 0, ok: 0, miss: 0, caught: 2, catch_miss: 0 }, judged))
    .toEqual({ matches: false, diff: 2 });
});
