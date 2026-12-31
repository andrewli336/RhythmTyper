// The queries and score shapes behind the third-party bots' stats endpoints
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";

// The grade ladder from shared/scoring/grades as a SQL literal, built from it so the two can't disagree
import { GRADE_ORDER as GRADES } from "../../../shared/scoring/grades";
const GRADE_ORDER = `ARRAY[${GRADES.map(g => `'${g}'`).join(",")}]::text[]`;

// Only plays made while the map was ranked count, since an earlier play earns no pp
const PLAYED_RANKED = `EXISTS (SELECT 1 FROM scores s
  WHERE s.user_id = $1 AND s.is_ranked
    AND s.mapset_id = d.mapset_id AND s.difficulty_name = d.name)`;
const RANKED_DIFFICULTIES = `difficulties d
  JOIN maps m ON m.mapset_id = d.mapset_id AND m.deleted_at IS NULL
  WHERE m.status = 'ranked'`;

interface BestPlayRow extends JudgmentRow {
  mapset_id: string;
  difficulty_name: string;
  difficulty_id: string | null;
  score: number;
  pp: number | null;
  accuracy: number;
  max_combo: number;
  grade: string | null;
  mods: string[] | null;
  star_rating: number | null;
  played_at: Date;
  updated_at: Date;
  best_grade: string | null;
  song_name: string | null;
  artist_name: string | null;
}

interface AllScoreRow extends JudgmentRow {
  id: string;
  short_id: string | null;
  accuracy: number;
  mapset_id: string;
  difficulty_id: string | null;
  difficulty_name: string;
  pp: number | null;
  score: number;
  mods: string[] | null;
  grade: string | null;
  played_at: Date;
}

// A difficulty's #1 play (topPlaysOnMyDifficulties)
interface TopPlayOnDifficultyRow extends JudgmentRow {
  mapset_id: string;
  difficulty_name: string;
  user_id: string;
  score: number;
  pp: number | null;
  accuracy: number;
  grade: string | null;
  mods: string[] | null;
}

// What bestPlayerBlock reads from either kind of play row
type PlayBlockRow = Pick<BestPlayRow, "score" | "pp" | "accuracy" | "grade" | "mods"> & JudgmentRow;

interface UnplayedRow {
  mapset_id: string;
  song_name: string;
  artist_name: string;
  name: string;
  star_rating: number | null;
}

interface NominatorRosterRow {
  id: string;
  username: string;
  discord_id: string | null;
  is_nominator: boolean;
  is_rank_manager: boolean;
  is_admin: boolean;
  banned: boolean;
}

interface SnapshotDayRow {
  date: Date;
  total_players: number;
  average_pp: number;
  countries_represented: number;
  top_player: unknown;
}

interface SnapshotEntryRow {
  rank: number;
  user_id: string;
  username: string;
  country: string;
  total_pp: number;
  total_playtime: string;
}

// How a player's best play on a difficulty is picked: score (default) or pp
type BestRankBy = "score" | "pp";

const BEST_WINDOW_ORDER: Record<BestRankBy, string> = {
  score: "s.score DESC, s.played_at ASC, s.id ASC",
  pp: "s.pp DESC NULLS LAST, s.score DESC, s.played_at ASC, s.id ASC",
};

const BEST_LIST_ORDER: Record<BestRankBy, string> = {
  score: "p.score DESC, p.played_at ASC, p.id ASC",
  pp: "p.pp DESC NULLS LAST, p.score DESC, p.played_at ASC, p.id ASC",
};

// Per difficulty, the best ranked play plus the best grade ever got and the last play time
function bestPerDifficultySql(rankBy: BestRankBy = "score"): string {
  return `
    WITH plays AS (
      SELECT s.*,
             ROW_NUMBER() OVER (PARTITION BY s.mapset_id, s.difficulty_name
               ORDER BY ${BEST_WINDOW_ORDER[rankBy]}) AS rn,
             min(array_position(${GRADE_ORDER}, s.grade))
               OVER (PARTITION BY s.mapset_id, s.difficulty_name) AS best_grade_idx,
             max(s.played_at) OVER (PARTITION BY s.mapset_id, s.difficulty_name) AS updated_at
      FROM scores s WHERE s.user_id = $1 AND s.is_ranked
    )
    SELECT p.mapset_id, p.difficulty_name, p.difficulty_id,
           p.score::float8 AS score, p.pp, p.accuracy::float8 AS accuracy,
           p.max_combo, p.grade, p.mods, p.star_rating, p.played_at, p.updated_at,
           ${judgmentColumns("p.")},
           (${GRADE_ORDER.replace("::text[]", "")})[p.best_grade_idx] AS best_grade,
           m.song_name, m.artist_name
    FROM plays p LEFT JOIN maps m ON m.mapset_id = p.mapset_id
    WHERE p.rn = 1
  `;
}

// Banned and deleted users are hidden here like everywhere else, so this gives null for them
async function visibleUsername(userId: string, client: Queryable = pool): Promise<string | null> {
  const { rows } = await client.query<{ username: string }>(
    `SELECT username FROM users
     WHERE id = $1 AND banned = false AND deleted_at IS NULL`, [userId]);
  return rows.length ? rows[0].username : null;
}

// Bots read these shapes, so keys only ever get added, never renamed
function bestScoreEntry(r: BestPlayRow) {
  return {
    mapId: r.mapset_id,
    mapTitle: r.song_name,
    mapArtist: r.artist_name,
    difficultyName: r.difficulty_name,
    difficultyId: r.difficulty_id,
    score: r.score,
    pp: r.pp || 0, // Unranked plays store NULL
    accuracy: r.accuracy,
    maxCombo: r.max_combo,
    grade: r.grade,
    bestGrade: r.best_grade,
    mods: r.mods || [],
    playedAt: iso(r.played_at),
    updatedAt: iso(r.updated_at),
    judgments: judgmentsOf(r),
  };
}

function allScoreEntry(r: AllScoreRow) {
  return {
    scoreId: r.short_id || r.id,
    accuracy: r.accuracy || 0,
    mapsetId: r.mapset_id,
    difficultyId: r.difficulty_id || null,
    difficultyName: r.difficulty_name || "",
    pp: r.pp || 0,
    score: r.score || 0,
    mods: r.mods || [],
    grade: r.grade || "",
    playedAt: iso(r.played_at),
    judgments: judgmentsOf(r),
  };
}

function bestPlayerBlock(r: PlayBlockRow) {
  return {
    score: r.score,
    // Unranked plays store NULL
    pp: r.pp || 0,
    accuracy: r.accuracy,
    grade: r.grade,
    mods: r.mods || [],
    judgments: judgmentsOf(r),
  };
}

// The user's best ranked play per difficulty, highest score or pp first
async function bestScores(
  userId: string,
  limit: number,
  rankBy: BestRankBy = "score",
  client: Queryable = pool,
): Promise<BestPlayRow[]> {
  const { rows } = await client.query<BestPlayRow>(
    `${bestPerDifficultySql(rankBy)} ORDER BY ${BEST_LIST_ORDER[rankBy]} LIMIT $2`,
    [userId, limit]);
  return rows;
}

// Every best ranked play per difficulty, in no particular order (compare / compareToTop)
async function bestRankedPlays(
  userId: string,
  rankBy: BestRankBy = "score",
  client: Queryable = pool,
): Promise<BestPlayRow[]> {
  const { rows } = await client.query<BestPlayRow>(bestPerDifficultySql(rankBy), [userId]);
  return rows;
}

async function unplayedDifficulties(userId: string, limit: number, client: Queryable = pool): Promise<UnplayedRow[]> {
  const { rows } = await client.query<UnplayedRow>(
    `SELECT d.mapset_id, m.song_name, m.artist_name, d.name, d.star_rating
       FROM ${RANKED_DIFFICULTIES} AND NOT ${PLAYED_RANKED}
       ORDER BY d.mapset_id, d.name
       LIMIT $2`, [userId, limit]);
  return rows;
}

async function unplayedTotals(userId: string, client: Queryable = pool): Promise<{ total_ranked: number; total_played: number }> {
  const { rows } = await client.query<{ total_ranked: number; total_played: number }>(
    `SELECT (SELECT count(*)::int FROM ${RANKED_DIFFICULTIES}) AS total_ranked,
            (SELECT count(*)::int FROM ${RANKED_DIFFICULTIES} AND ${PLAYED_RANKED}) AS total_played`,
    [userId]);
  return rows[0];
}

// One page of a user's plays by pp, starting after the score `cursor` (an id) if there is one
async function allScoresPage(userId: string, cursor: string | null | undefined, limit: number, client: Queryable = pool): Promise<AllScoreRow[]> {
  const params: unknown[] = [userId];
  let cursorClause = "";
  if (cursor) {
    const c = await client.query<{ pp: number | null; id: string }>(`SELECT pp, id FROM scores WHERE id = $1`, [cursor]);
    if (c.rows.length) {
      if (c.rows[0].pp == null) {
        params.push(c.rows[0].id);
        cursorClause = `AND s.pp IS NULL AND s.id < $${params.length}`;
      } else {
        params.push(c.rows[0].pp, c.rows[0].id);
        cursorClause = `AND (s.pp < $${params.length - 1} OR s.pp IS NULL
            OR (s.pp = $${params.length - 1} AND s.id < $${params.length}))`;
      }
    }
  }
  params.push(limit);
  const { rows } = await client.query<AllScoreRow>(
    `SELECT s.id, s.short_id, s.accuracy::float8 AS accuracy, s.mapset_id,
              s.difficulty_id, s.difficulty_name, s.pp, s.score::float8 AS score,
              s.mods, s.grade, s.played_at, ${judgmentColumns("s.")}
       FROM scores s
       WHERE s.user_id = $1 ${cursorClause}
       ORDER BY s.pp DESC NULLS LAST, s.id DESC
       LIMIT $${params.length}`, params);
  return rows;
}

async function playersByPP(limit: number, client: Queryable = pool): Promise<{ user_id: string; username: string; total_pp: number }[]> {
  const { rows } = await client.query<{ user_id: string; username: string; total_pp: number }>(
    `SELECT ps.user_id, u.username, ps.total_pp
       FROM player_stats ps
       JOIN users u ON u.id = ps.user_id AND u.banned = false AND u.deleted_at IS NULL
       ORDER BY ps.total_pp DESC LIMIT $1`, [limit]);
  return rows;
}

// Deliberately keeps banned accounts, which a perms audit needs to see
async function nominatorRoster(client: Queryable = pool): Promise<NominatorRosterRow[]> {
  const { rows } = await client.query<NominatorRosterRow>(
    `SELECT id, username, discord_id, is_nominator, is_rank_manager, is_admin, banned
       FROM users
       WHERE deleted_at IS NULL AND (is_nominator OR is_rank_manager)
       ORDER BY lower(username)`);
  return rows;
}

async function snapshotDays(limit: number, client: Queryable = pool): Promise<SnapshotDayRow[]> {
  const { rows } = await client.query<SnapshotDayRow>(
    `SELECT date, total_players, average_pp, countries_represented, top_player
       FROM leaderboard_snapshot_days ORDER BY date DESC LIMIT $1`,
    [limit]);
  return rows;
}

async function snapshotDay(date: string, client: Queryable = pool): Promise<{ date: Date; total_players: number } | null> {
  const day = await client.query<{ date: Date; total_players: number }>(
    `SELECT date, total_players FROM leaderboard_snapshot_days WHERE date = $1`, [date]);
  return day.rows[0] || null;
}

async function snapshotEntries(date: string, client: Queryable = pool): Promise<SnapshotEntryRow[]> {
  const { rows } = await client.query<SnapshotEntryRow>(
    `SELECT rank, user_id, username, country, total_pp, total_playtime
       FROM leaderboard_snapshot_entries WHERE date = $1 ORDER BY rank`, [date]);
  return rows;
}

// The #1 on the public board for each difficulty the user has played
async function topPlaysOnMyDifficulties(
  userId: string,
  rankBy: BestRankBy = "score",
  client: Queryable = pool,
): Promise<TopPlayOnDifficultyRow[]> {
  const { rows } = await client.query<TopPlayOnDifficultyRow>(
    `SELECT DISTINCT ON (s.mapset_id, s.difficulty_name)
            s.mapset_id, s.difficulty_name, s.user_id,
            s.score::float8 AS score, s.pp, s.accuracy::float8 AS accuracy,
            s.grade, s.mods, ${judgmentColumns("s.")}
     FROM scores s
     JOIN users u ON u.id = s.user_id AND u.banned = false AND u.deleted_at IS NULL
     JOIN (
       SELECT DISTINCT mapset_id, difficulty_name
       FROM scores
       WHERE user_id = $1 AND is_ranked
     ) m ON m.mapset_id = s.mapset_id AND m.difficulty_name = s.difficulty_name
     WHERE s.is_ranked
     ORDER BY s.mapset_id, s.difficulty_name, ${BEST_WINDOW_ORDER[rankBy]}`,
    [userId]);
  return rows;
}

export type { BestRankBy };
export {
  bestScoreEntry, allScoreEntry, bestPlayerBlock,
  visibleUsername, bestScores, bestRankedPlays, unplayedDifficulties, unplayedTotals,
  allScoresPage, playersByPP, nominatorRoster, snapshotDays, snapshotDay,
  snapshotEntries, topPlaysOnMyDifficulties,
};
