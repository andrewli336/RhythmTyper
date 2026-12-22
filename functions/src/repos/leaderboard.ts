// The global leaderboards, with top plays and countries cached in full and paged from memory
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";

interface TopPlayRow extends JudgmentRow {
  id: string;
  user_id: string;
  mapset_id: string;
  difficulty_id: string | null;
  difficulty_name: string;
  pp: number | null;
  accuracy: number;
  score: number;
  max_combo: number;
  grade: string | null;
  mods: string[] | null;
  played_at: Date;
  username: string | null;
  country: string | null;
  avatar_url: string | null;
  song_name: string | null;
  artist_name: string | null;
}

interface CountryRow {
  country_code: string;
  player_count: number;
  total_pp: number;
  total_score: number;
  total_play_count: number;
}

interface PlayerBoardRow {
  user_id: string;
  username: string | null;
  country: string | null;
  avatar_url: string | null;
  total_pp: number;
  accuracy: number;
  play_count: number;
  total_playtime: string;
  ranked_score: string;
  previous_rank: number | null;
}

const SORT_COLUMNS: Record<string, string> = {
  totalPP: "total_pp",
  rankedScore: "ranked_score",
  playTime: "total_playtime",
  playCount: "play_count",
};

// An offset up to 450 plus a limit up to 50 reaches 500 rows deep, like the player boards
const BOARD_CAP = 500;
const BOARD_TTL_MS = 60 * 1000;

// Remove duplicates first and cap second, because capping first shrank the board to ~191 rows
// Keep the CTEs narrow so wide rows never go into a sort
const topPlaysQuery = (unique: boolean): string => `
  WITH bests AS (
    SELECT DISTINCT ON (s.user_id, s.mapset_id, s.difficulty_name)
           s.id, s.user_id, s.pp, s.played_at
    FROM scores s
    WHERE s.is_ranked AND s.pp IS NOT NULL
    ORDER BY s.user_id, s.mapset_id, s.difficulty_name,
             s.pp DESC NULLS LAST, s.played_at DESC, s.id DESC
  ),
  visible AS (
    -- Banned and deleted players drop out before the cap so they can't use up slots
    SELECT b.* FROM bests b
    JOIN users u ON u.id = b.user_id
    WHERE u.banned = false AND u.deleted_at IS NULL
  ),
  board AS (${unique ? `
    SELECT DISTINCT ON (v.user_id) v.*
    FROM visible v
    ORDER BY v.user_id, v.pp DESC NULLS LAST, v.played_at DESC, v.id DESC` : `
    SELECT * FROM visible`}
  ),
  top AS (
    SELECT id FROM board
    ORDER BY pp DESC NULLS LAST, played_at DESC, id DESC
    LIMIT ${BOARD_CAP}
  )
  SELECT s.id, s.user_id, s.mapset_id, s.difficulty_id, s.difficulty_name,
         s.pp::float8 AS pp, s.accuracy::float8 AS accuracy,
         s.score::float8 AS score, s.max_combo, s.grade, s.mods, s.played_at,
         ${judgmentColumns("s.")},
         u.username, u.country, u.avatar_url, m.song_name, m.artist_name
  FROM top
  JOIN scores s ON s.id = top.id
  JOIN users u  ON u.id = s.user_id
  LEFT JOIN maps m ON m.mapset_id = s.mapset_id
  ORDER BY s.pp DESC NULLS LAST, s.played_at DESC, s.id DESC`;

const boardCache = new Map<string, { rows: unknown[]; fetchedAt: number }>();
const inflight = new Map<string, Promise<unknown[]>>();

// Runs the slow query at most once per board each time the cache expires
// Requests that arrive meanwhile share it, and a failure caches nothing
async function cachedBoard<Row>(key: string, sql: string): Promise<Row[]> {
  const hit = boardCache.get(key);
  if (hit && Date.now() - hit.fetchedAt < BOARD_TTL_MS) return hit.rows as Row[];
  if (!inflight.has(key)) {
    inflight.set(key, pool.query(sql)
      .then(({ rows }) => {
        boardCache.set(key, { rows, fetchedAt: Date.now() });
        return rows;
      })
      .finally(() => inflight.delete(key)));
  }
  return inflight.get(key) as Promise<Row[]>;
}

const loadCountriesBoard = (sortCol: string): Promise<CountryRow[]> =>
  cachedBoard<CountryRow>(`countries:${sortCol}`, countriesQuery(sortCol));

const loadTopPlaysBoard = (unique: boolean): Promise<TopPlayRow[]> =>
  cachedBoard<TopPlayRow>(unique ? "plays:unique" : "plays:all", topPlaysQuery(unique));

function clearBoardCache(): void {
  boardCache.clear();
  inflight.clear();
}

function boardPage(board: TopPlayRow[], offset: number, limit: number) {
  const plays = board.slice(offset, offset + limit).map((r, index) => ({
    rank: offset + index + 1,
    scoreId: r.id,
    mapId: r.mapset_id,
    difficultyId: r.difficulty_id || "",
    username: r.username || "Unknown",
    mapTitle: r.song_name || "",
    mapArtist: r.artist_name || "",
    difficultyName: r.difficulty_name || "",
    pp: r.pp || 0,
    accuracy: r.accuracy || 0,
    maxCombo: r.max_combo || 0,
    mods: r.mods || [],
    playedAt: iso(r.played_at),
    userId: r.user_id,
    country: r.country || null,
    profilePictureUrl: r.avatar_url || null,
    judgments: judgmentsOf(r),
  }));
  return { plays, total: board.length, offset };
}

const COUNTRY_SORT_COLUMNS: Record<string, string> = {
  totalPP: "total_pp", totalScore: "total_score",
  totalPlayCount: "total_play_count", playerCount: "player_count",
};

// sortCol is looked up in COUNTRY_SORT_COLUMNS, never pasted in from the request
const countriesQuery = (sortCol: string): string => `
  SELECT country_code, player_count::int AS player_count,
         total_pp::float8 AS total_pp, total_score::float8 AS total_score,
         total_play_count::int AS total_play_count
  FROM country_stats
  ORDER BY ${sortCol} DESC, country_code`;

function countriesPage(board: CountryRow[], offset: number, limit: number) {
  const countries = board.slice(offset, offset + limit).map((r, index) => ({
    rank: offset + index + 1,
    countryCode: r.country_code,
    totalPP: Math.round(r.total_pp || 0),
    totalScore: r.total_score || 0,
    totalPlayCount: r.total_play_count || 0,
    playerCount: r.player_count || 0,
  }));
  return { countries, total: board.length, offset };
}

// sortCol must be a SORT_COLUMNS value, since it's pasted into the SQL
async function playerBoardRows(
  { sortCol, country, offset, limit }: { sortCol: string; country?: string | null; offset: number; limit: number },
  client: Queryable = pool,
): Promise<PlayerBoardRow[]> {
  const params: unknown[] = [];
  const p = (v: unknown): string => { params.push(v); return `$${params.length}`; };
  const countryParam = country ? p(country) : null;
  const countryFilter = countryParam ? `AND u.country = ${countryParam}` : "";
  // A country board's previous rank is the player's place among that country's snapshot rows
  // The snapshot keeps the global top 500, which holds everyone above any player in it
  const previousRank = countryParam
    ? `CASE WHEN se.country = ${countryParam} THEN (
         SELECT count(*)::int FROM leaderboard_snapshot_entries e
         WHERE e.date = se.date AND e.country = se.country AND e.rank <= se.rank) END`
    : "se.rank";

  // rankChange compares against the most recent daily snapshot
  const { rows } = await client.query<PlayerBoardRow>(`
      WITH latest AS (SELECT max(date) AS d FROM leaderboard_snapshot_days)
      SELECT
        ps.user_id,
        u.username,
        u.country,
        u.avatar_url,
        ps.total_pp, ps.accuracy, ps.play_count, ps.total_playtime, ps.ranked_score,
        ${previousRank} AS previous_rank
      FROM player_stats ps
      JOIN users u ON u.id = ps.user_id
      LEFT JOIN leaderboard_snapshot_entries se
        ON se.user_id = ps.user_id AND se.date = (SELECT d FROM latest)
      WHERE u.banned = false AND u.deleted_at IS NULL ${countryFilter}
      ORDER BY ps.${sortCol} DESC, ps.user_id
      OFFSET ${p(offset)} LIMIT ${p(limit)}`, params);
  return rows;
}

function playerBoardEntries(rows: PlayerBoardRow[], offset: number) {
  return rows.map((r, i) => {
    const rank = offset + i + 1;
    const previousRank = r.previous_rank ?? null;
    return {
      rank,
      userId: r.user_id,
      username: r.username || "Unknown",
      totalPP: r.total_pp || 0,
      accuracy: r.accuracy || 0,
      playCount: r.play_count || 0,
      playTime: Number(r.total_playtime) || 0,
      rankedScore: Number(r.ranked_score) || 0,
      country: r.country || "XX",
      profilePictureUrl: r.avatar_url || null,
      rankChange: previousRank === null ? null : previousRank - rank,
      previousRank,
    };
  });
}

export {
  SORT_COLUMNS, playerBoardRows, playerBoardEntries,
  clearBoardCache, loadTopPlaysBoard, boardPage,
  loadCountriesBoard, countriesPage, COUNTRY_SORT_COLUMNS,
};
