// Helpers that seed and read the test database with the same SQL production uses
// setupPgEnv.ts has already pointed DATABASE_URL at the test database
import fs from "fs";
import path from "path";
import { pool } from "../src/db/pool";
import { clearFormulaCache } from "../src/formulas/formulas";
import { clearBoardCache } from "../src/repos/leaderboard";
import { loadBoardScope } from "../src/db/boardScope";
import { boardRows, type BoardSort } from "../src/repos/mapInfo";
import type { AuthUserRow } from "../src/http/auth";

// The client's fallback formulas are plain JS once you strip the leading `export `
const FALLBACKS = path.join(__dirname, "../../src/core/systems/formulas/fallbacks");
const loadFormulaCode = (file: string) =>
  fs.readFileSync(path.join(FALLBACKS, file), "utf8").replace(/^export\s+/m, "");

const NOTES = Array.from({ length: 10 }, (_, i) => ({
  type: "tap",
  key: "a",
  startTime: i * 500,
}));

const TRUNCATE = `TRUNCATE users, username_history, player_stats, rank_history,
  maps, difficulties, scores, first_places, favorites, follows, comments,
  comment_likes, nominations, pinned_scores, formulas, formula_current, attempts,
  player_flags CASCADE`;

// seedBaseline seeds the pp formula
async function seedFormula(type: "pp" | "star_rating") {
  const file = type === "pp" ? "ppFormula.js" : "starRatingFormula.js";
  await pool.query(
    `INSERT INTO formulas (type, version, code, is_active) VALUES ($1,'2.0.0',$2,true)`,
    [type, loadFormulaCode(file)]);
  await pool.query(`INSERT INTO formula_current (type, version) VALUES ($1,'2.0.0')`, [type]);
}

// Names besides "Normal" get their own rows, or a query ignoring difficulty_name would
// still look right
interface SeedMapOptions {
  id?: string;
  status?: string;
  diffId?: string;
  difficulties?: string[];
}

async function seedMap({ id = "bm1", status = "ranked", diffId, difficulties = ["Normal"] }: SeedMapOptions = {}) {
  await pool.query(
    `INSERT INTO maps (mapset_id, song_name, artist_name, mapper_name, bpm, duration, status)
     VALUES ($1, 'Test Song', 'Test Artist', 'Mapper', 120, 10, $2)`, [id, status]);
  const baseId = diffId || (id === "bm1" ? "diff1" : `diff_${id}`);
  for (const [i, name] of difficulties.entries()) {
    await pool.query(
      `INSERT INTO difficulties (id, mapset_id, name, star_rating, overall_difficulty,
         note_count, length_seconds, notes, typing_sections)
       VALUES ($3, $1, $4, 3, 5, 10, 10, $2, '[]')`,
      [id, JSON.stringify(NOTES), i === 0 ? baseId : `${baseId}_${i}`, name]);
  }
}

// Changes a map's status the same way the endpoints do, with a plain UPDATE
// That way the trigger records when the status began exactly like it does on production
async function setStatus(mapsetId: string, status: string) {
  await pool.query(`UPDATE maps SET status = $2 WHERE mapset_id = $1`, [mapsetId, status]);
}

// Two now() calls can land in the same microsecond, so status start times are set apart by hand
async function backdateScores(mapsetId: string, interval = "1 hour") {
  await pool.query(
    `UPDATE scores SET played_at = played_at - $2::interval WHERE mapset_id = $1`,
    [mapsetId, interval]);
}

async function getStatusSince(mapsetId: string) {
  const { rows } = await pool.query(
    `SELECT status_since FROM maps WHERE mapset_id = $1`, [mapsetId]);
  return rows[0]?.status_since ?? null;
}

// The route's own board SQL
// null, not [], means the map has no board at all
async function getEraBoard(
  mapsetId: string, diff = "Normal", sort: BoardSort = "score", mods: string[] | null = null,
) {
  const scope = await loadBoardScope(mapsetId);
  return scope.hasBoard ? boardRows(scope, mapsetId, diff, sort, mods, 10000) : null;
}

// Counts the same rows the public board shows, so the status tests check the production SQL
async function getEraScorerCount(mapsetId: string, diff = "Normal") {
  const rows = await getEraBoard(mapsetId, diff);
  return rows ? rows.length : 0;
}

interface SeedPlayerOptions {
  userId?: string;
  username?: string;
  country?: string;
  isAdmin?: boolean;
  isRankManager?: boolean;
  isNominator?: boolean;
}

async function seedPlayer({
  userId = "user1", username = "tester", country = "XX",
  isAdmin = false, isRankManager = false, isNominator = false,
}: SeedPlayerOptions = {}) {
  await pool.query(
    `INSERT INTO users (id, username, country, is_admin, is_rank_manager, is_nominator)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [userId, username, country, isAdmin, isRankManager, isNominator]);
  // player_stats is NOT seeded, because we're testing that it gets created when it's missing
}

// The users row that submitScore gets from verifyAuth
// Routes always take the identity from the token, while tests pass it in directly
function userRow(userId = "user1", over: Partial<AuthUserRow> = {}) {
  return {
    id: userId, username: "tester",
    country: "XX", is_admin: false, ...over,
  };
}

// Checks the connection itself, in case a run ever skips setupPgEnv.ts, or the
// TRUNCATE below would hit whatever DATABASE_URL the shell has, production included
let verifiedDatabase: string | null = null;
async function assertTestDatabase() {
  if (verifiedDatabase) return;

  const { rows: [{ current_database: db }] } = await pool.query("SELECT current_database()");
  if (!db.includes("test")) {
    throw new Error(
      `refusing to TRUNCATE "${db}": not a test database. ` +
      "Run the suite with `npm test` (which uses jest.pg.config.js), not a bare `npx jest`.");
  }
  verifiedDatabase = db;
}

async function seedBaseline(opts: { map?: SeedMapOptions; player?: SeedPlayerOptions } = {}) {
  await assertTestDatabase();
  await pool.query(TRUNCATE);
  clearFormulaCache(); // Otherwise the TTL cache would keep the formula evaluated before the truncate
  clearBoardCache(); // Same here: an old board would survive the truncate
  await seedFormula("pp");
  await seedMap(opts.map);
  await seedPlayer(opts.player);
}

// One play inserted directly, by default a ranked bm1/diff1 row for user1
// Its catch counts are NULL, like a play from before catches, unless asked for
interface SeedScoreOptions {
  id: string;
  userId?: string;
  mapsetId?: string;
  diffId?: string | null;
  diffName?: string;
  shortId?: string | null;
  score?: number;
  pp?: number | null;
  accuracy?: number;
  isRanked?: boolean;
  minutesAgo?: number;
  playedAt?: string | Date | null;
  caught?: number | null;
  mods?: string[];
  judgments?: { perfect?: number; good?: number; ok?: number; miss?: number };
}

async function seedScore({
  id, userId = "user1", mapsetId = "bm1", diffId = "diff1", diffName = "Normal",
  shortId = id.substring(0, 8), score = 1000000, pp = 100, accuracy = 99,
  isRanked = true, minutesAgo = 0, playedAt = null, caught = null, mods = [],
  judgments: { perfect = 480, good = 15, ok = 3, miss = 2 } = {},
}: SeedScoreOptions) {
  await pool.query(
    `INSERT INTO scores (id, short_id, user_id, mapset_id, difficulty_id,
       difficulty_name, score, accuracy, pp, max_combo, grade,
       perfect_count, good_count, ok_count, miss_count,
       caught_count, catch_miss_count, is_ranked, played_at, mods)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 500, 'S',
             $10, $11, $12, $13, $14, $15, $16,
             COALESCE($17::timestamptz, now() - ($18 || ' minutes')::interval), $19)`,
    [id, shortId, userId, mapsetId, diffId, diffName, score, accuracy, pp,
      perfect, good, ok, miss, caught, caught === null ? null : 0, isRanked,
      playedAt, minutesAgo, mods]);
}

// ---- readable accessors, with Number() on anything that might be a bigint ----
async function getScore(id: string) {
  const { rows } = await pool.query(`SELECT * FROM scores WHERE id = $1`, [id]);
  if (!rows.length) return null;
  const r = rows[0];
  return {
    ...r, score: Number(r.score), pp: r.pp, isRanked: r.is_ranked,
    difficultyId: r.difficulty_id, starRating: r.star_rating,
  };
}

async function getStats(uid: string) {
  const { rows } = await pool.query(`SELECT * FROM player_stats WHERE user_id = $1`, [uid]);
  if (!rows.length) return null;
  const r = rows[0];
  return {
    playCount: r.play_count,
    totalPP: r.total_pp,
    accuracy: r.accuracy,
    totalScore: Number(r.total_score),
    rankedScore: Number(r.ranked_score),
    playTime: Number(r.total_playtime),
    globalRank: r.global_rank,
    countryRank: r.country_rank,
    grades: {
      ss: r.grades_ss, s: r.grades_s, a: r.grades_a, b: r.grades_b,
      c: r.grades_c, d: r.grades_d, f: r.grades_f,
    },
    playHeatmap: r.play_heatmap,
    recentActivity: r.recent_activity,
    lastActivity: r.last_activity,
  };
}

async function getTopPlays(uid: string) {
  const { rows } = await pool.query(
    `SELECT pp::float8 AS pp, accuracy::float8 AS accuracy FROM (
       SELECT DISTINCT ON (mapset_id, difficulty_name) pp, accuracy
       FROM scores WHERE user_id = $1 AND is_ranked AND pp IS NOT NULL
       ORDER BY mapset_id, difficulty_name, pp DESC, played_at DESC, id DESC
     ) best ORDER BY pp DESC LIMIT 100`, [uid]);
  return rows;
}

// A player's best RANKED play on a difficulty, by score
// Only is_ranked plays count, so a qualified or loved play doesn't
async function getBest(uid: string, mapsetId: string, diff: string) {
  const { rows } = await pool.query(
    `SELECT s.*, s.score::float8 AS score FROM scores s
     WHERE user_id = $1 AND mapset_id = $2 AND difficulty_name = $3 AND is_ranked
     ORDER BY s.score DESC, s.played_at ASC LIMIT 1`,
    [uid, mapsetId, diff]);
  return rows[0] || null;
}

// A board that ignores the map's status, both is_ranked and when the status began
async function getBoard(mapsetId: string, diff: string) {
  const { rows } = await pool.query(
    `SELECT s.user_id AS uid, s.score::float8 AS sc, s.pp,
            row_number() OVER (ORDER BY s.score DESC, s.played_at ASC, s.id ASC) AS position
     FROM (SELECT DISTINCT ON (user_id) user_id, id, score, pp, played_at
           FROM scores WHERE mapset_id = $1 AND difficulty_name = $2
           ORDER BY user_id, score DESC, played_at ASC, id ASC) s
     JOIN users u ON u.id = s.user_id
     WHERE u.banned = false AND u.deleted_at IS NULL
     ORDER BY position`, [mapsetId, diff]);
  return rows;
}

async function getFirstPlace(uid: string, mapsetId: string, diff: string) {
  const { rows } = await pool.query(
    `SELECT * FROM first_places WHERE user_id = $1 AND mapset_id = $2 AND difficulty_name = $3`,
    [uid, mapsetId, diff]);
  return rows[0] || null;
}

// The orphan tests check every holder, because the bug is a row left for a user nobody asks about
async function getFirstPlaces(mapsetId: string, diff: string) {
  const { rows } = await pool.query(
    `SELECT * FROM first_places WHERE mapset_id = $1 AND difficulty_name = $2
     ORDER BY user_id`, [mapsetId, diff]);
  return rows;
}

async function getCountryStats(cc: string) {
  const { rows } = await pool.query(
    `SELECT country_code, player_count::int AS player_count,
            total_pp::float8 AS total_pp,
            total_play_count::int AS total_play_count,
            total_score::float8 AS total_score
     FROM country_stats WHERE country_code = $1`, [cc]);
  return rows[0] || null;
}

async function countScores() {
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM scores`);
  return rows[0].n;
}

async function getMapRow(id: string) {
  const { rows } = await pool.query(
    `SELECT play_count::int AS play_count, last_played FROM maps WHERE mapset_id = $1`, [id]);
  return rows[0] || null;
}

async function getDifficultyPlayCount(diffId: string) {
  const { rows } = await pool.query(
    `SELECT play_count::int AS play_count FROM difficulties WHERE id = $1`, [diffId]);
  return rows[0]?.play_count ?? null;
}

export {
  pool, seedBaseline, seedMap, seedPlayer, seedScore, userRow, getScore, getStats,
  getTopPlays, getBest, getBoard, getFirstPlace, getFirstPlaces, getCountryStats,
  countScores, getMapRow, getDifficultyPlayCount, setStatus, backdateScores,
  getStatusSince, getEraBoard, getEraScorerCount,
};
