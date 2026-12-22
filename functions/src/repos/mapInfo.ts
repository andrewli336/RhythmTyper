// Reads for difficulty boards, limited to the map's current status (db/boardScope)
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { eraScope, type BoardScope, type SqlScope } from "../db/boardScope";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";
import { boardIgnoredMods, BOARD_MOD_EQUIVALENT } from "../../../shared/scoring/odCalculations";

// What a board query needs from a board scope (db/boardScope)
type Scope = Pick<BoardScope, "rankedOnly" | "statusSince">;

type OrderSql = (alias?: string, idCol?: string) => string;

export type BoardSort = "score" | "pp" | "misses" | "accuracy";

// A board row: boardColumns plus the player's name
interface BoardRow extends JudgmentRow {
  score_id: string;
  short_id: string | null;
  user_id: string;
  score: string;
  pp: number | null;
  accuracy: number;
  max_combo: number;
  grade: string | null;
  mods: string[] | null;
  played_at: Date;
  replay_id: string | null;
  username: string;
}

interface DifficultyStripRow {
  id: string;
  name: string;
  star_rating: number | null;
  key_count: number;
  background_url: string | null;
}

interface ReplayScoreRow extends JudgmentRow {
  id: string;
  user_id: string;
  mapset_id: string;
  difficulty_id: string | null;
  difficulty_name: string;
  accuracy: number;
  score: string;
  mods: string[];
  replay_id: string | null;
}

// `id` breaks exact ties so the shown rank, a player's position and submitScore's #1 always agree
const boardOrder: OrderSql = (alias = "", idCol = "id") =>
  `${alias}score DESC, ${alias}played_at ASC, ${alias}${idCol} ASC`;

// Each ?sort= picks both which row is a player's best and the board order
// It must match the client's selectionHelpers.localBoard
// A NULL catch_miss_count, from before catches existed, counts as 0
const BOARD_ORDERS: Record<BoardSort, OrderSql> = {
  score: boardOrder,
  pp: (alias = "", idCol = "id") => `${alias}pp DESC NULLS LAST, ${boardOrder(alias, idCol)}`,
  misses: (alias = "", idCol = "id") =>
    `${alias}miss_count + COALESCE(${alias}catch_miss_count, 0) ASC, ${boardOrder(alias, idCol)}`,
  accuracy: (alias = "", idCol = "id") => `${alias}accuracy DESC, ${boardOrder(alias, idCol)}`,
};

// Exactly the columns boardEntry() reads, shared so the per-user list matches the board
const boardColumns = (a = "s."): string => `
  ${a}id AS score_id, ${a}short_id, ${a}user_id, ${a}score, ${a}pp, ${a}accuracy,
  ${a}max_combo, ${a}grade, ${a}mods, ${a}played_at,
  ${judgmentColumns(a)}, ${a}replay_id`;

const boardSelect = (era: SqlScope, order: OrderSql, modsSql: string): string => `
  SELECT ${boardColumns("s.")}, u.username
  FROM (
    SELECT DISTINCT ON (user_id) *
    FROM scores
    WHERE mapset_id = $1 AND difficulty_name = $2 AND ${era.sql}${modsSql}
    ORDER BY user_id, ${order("", "id")}
  ) s
  JOIN users u ON u.id = s.user_id
  WHERE u.banned = false AND u.deleted_at IS NULL
  ORDER BY ${order("s.", "id")}
`;

// Callers add the LIMIT
// `mods` keeps plays with exactly that set of mods, where [] means no mods
// Sudden Death and Perfect only count when asked for
const boardQuery = (
  scope: Scope, mapsetId: string, difficultyName: string, sort: BoardSort = "score", mods: string[] | null = null,
): SqlScope => {
  const base = mods
    ? [mapsetId, difficultyName, mods, JSON.stringify(BOARD_MOD_EQUIVALENT), boardIgnoredMods(mods)]
    : [mapsetId, difficultyName];
  // Has to match the shared boardModSet helper
  const modsSql = mods
    ? ` AND ARRAY(SELECT DISTINCT COALESCE($4::jsonb ->> m, m) FROM unnest(mods) m
                  WHERE m <> ALL($5::text[]) ORDER BY 1)
            = $3::text[]`
    : "";
  const era = eraScope(scope.rankedOnly, base, scope.statusSince);
  return { sql: boardSelect(era, BOARD_ORDERS[sort], modsSql), params: era.params };
};

// The maps JOIN matters, because difficulties has no soft delete of its own
async function resolveDifficulty(difficultyId: string, client: Queryable = pool): Promise<{ id: string; mapset_id: string; name: string } | null> {
  const { rows } = await client.query<{ id: string; mapset_id: string; name: string }>(
    `SELECT d.id, d.mapset_id, d.name
     FROM difficulties d
     JOIN maps m ON m.mapset_id = d.mapset_id AND m.deleted_at IS NULL
     WHERE d.id = $1`, [difficultyId]);
  return rows[0] || null;
}

function boardEntry(r: BoardRow, i: number) {
  return {
    rank: i + 1,
    sid: r.short_id,
    uid: r.user_id,
    username: r.username,
    pp: r.pp || 0,
    acc: r.accuracy || 0,
    sc: Number(r.score),
    cb: r.max_combo,
    gr: r.grade,
    mods: r.mods || [],
    at: iso(r.played_at),
    judgments: judgmentsOf(r),
    replayId: r.replay_id || null,
  };
}

// `limit` must be a validated integer, since it goes straight into the SQL
async function boardRows(
  scope: Scope, mapsetId: string, difficultyName: string, sort: BoardSort, mods: string[] | null, limit: number,
  client: Queryable = pool,
): Promise<BoardRow[]> {
  const board = boardQuery(scope, mapsetId, difficultyName, sort, mods);
  const { rows } = await client.query<BoardRow>(`${board.sql} LIMIT ${limit}`, board.params);
  return rows;
}

// Recomputes the whole board, since counting better scores would be a second definition of it
async function userBoardScoreRow(
  scope: Scope, mapsetId: string, difficultyName: string, userId: string, client: Queryable = pool,
): Promise<(BoardRow & { position: number }) | null> {
  const board = boardQuery(scope, mapsetId, difficultyName);
  const params = [...board.params, userId];
  // row_number() runs after WHERE, so filtering on it needs an outer query
  // ::int because pg returns a bigint as text
  const { rows } = await client.query<BoardRow & { position: number }>(
    `WITH board AS (${board.sql})
     SELECT * FROM (
       SELECT b.*, (row_number() OVER (ORDER BY ${boardOrder("b.", "score_id")}))::int AS position
       FROM board b
     ) ranked
     WHERE ranked.user_id = $${params.length}`, params);
  return rows[0] || null;
}

// In board order, so rows[0] is the same as userBoardScoreRow's row
async function userPlayRows(
  scope: Scope, mapsetId: string, difficultyName: string, userId: string, limit: number, client: Queryable = pool,
): Promise<BoardRow[]> {
  const era = eraScope(scope.rankedOnly, [mapsetId, difficultyName, userId], scope.statusSince, "s.");
  const params = [...era.params, limit];
  const { rows } = await client.query<BoardRow>(
    `SELECT ${boardColumns("s.")}, u.username
     FROM scores s
     JOIN users u ON u.id = s.user_id
     WHERE s.mapset_id = $1 AND s.difficulty_name = $2 AND s.user_id = $3
       AND ${era.sql}
       AND u.banned = false AND u.deleted_at IS NULL
     ORDER BY ${boardOrder("s.", "id")}
     LIMIT $${params.length}`, params);
  return rows;
}

// The difficulty tabs, deliberately one plain SELECT
async function difficultyStripRows(mapsetId: string, client: Queryable = pool): Promise<DifficultyStripRow[]> {
  const { rows } = await client.query<DifficultyStripRow>(
    `SELECT d.id, d.name, d.star_rating, d.key_count,
              COALESCE(d.background_url, m.background_image_url) AS background_url
       FROM difficulties d JOIN maps m ON m.mapset_id = d.mapset_id
       WHERE d.mapset_id = $1
       ORDER BY d.star_rating ASC NULLS LAST`, [mapsetId]);
  return rows;
}

// The newest score with this short id (what its replay endpoint reports), or null
async function replayScoreByShortId(scoreId: string, client: Queryable = pool): Promise<ReplayScoreRow | null> {
  const { rows } = await client.query<ReplayScoreRow>(
    `SELECT id, user_id, mapset_id, difficulty_id, difficulty_name,
              accuracy, score, mods, replay_id, ${judgmentColumns()}
       FROM scores WHERE short_id = $1
       ORDER BY played_at DESC LIMIT 1`, [scoreId]);
  return rows[0] || null;
}

export {
  BOARD_ORDERS, boardEntry, resolveDifficulty, boardRows, userBoardScoreRow, userPlayRows, difficultyStripRows,
  replayScoreByShortId,
};
