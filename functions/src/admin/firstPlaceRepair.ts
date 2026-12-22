// Rebuilds or audits first places from the scores table, leaving correct rows' history alone
import { pool, type Queryable } from "../db/pool";
import { withTxn } from "../db/txn";
import { eraFilterJoined } from "../db/boardScope";

// A (mapset id, difficulty name) board
export type BoardPair = [mapsetId: string, difficultyName: string];

interface FirstPlaceStats {
  deleted: number;
  created: number;
  ties: number;
  pairs: number;
}

type Verdict = "map_gone" | "no_board_status" | "not_winner" | "wrong_is_tied" | "dangling_score_id" | "ok" | "missing_row";

// One row of the audit: a first_places row (or a missing winner) and what's wrong with it
interface AuditedFirstPlace {
  user_id: string;
  mapset_id: string;
  difficulty_name: string;
  score_id: string | null;
  achieved_at: Date | null;
  is_tied: boolean | null;
  should_be_tied: boolean | null;
  verdict: Verdict;
}

// Rebuilds first places for the given boards, or for every ranked and loved map when null
// A full rebuild empties the table first, so pass it a transaction's client
async function rebuildFirstPlaces(pairs: BoardPair[] | null = null, client: Queryable = pool): Promise<FirstPlaceStats> {
  const stats: FirstPlaceStats = { deleted: 0, created: 0, ties: 0, pairs: 0 };
  let targetPairs = pairs;
  if (!targetPairs) {
    const { rows } = await client.query<{ mapset_id: string; difficulty_name: string }>(`
      SELECT DISTINCT s.mapset_id, s.difficulty_name
      FROM scores s JOIN maps m ON m.mapset_id = s.mapset_id
      WHERE m.status IN ('ranked','loved') AND m.deleted_at IS NULL
        -- Skip boards whose scores all come from before the current status
        -- Their board is empty, so the rebuild would insert nothing
        AND ${eraFilterJoined()}`);
    targetPairs = rows.map((r): BoardPair => [r.mapset_id, r.difficulty_name]);
    const del = await client.query(`DELETE FROM first_places`);
    stats.deleted = del.rowCount!;
  }
  for (const [mapsetId, diff] of targetPairs) {
    stats.pairs++;
    if (pairs) {
      const del = await client.query(
        `DELETE FROM first_places WHERE mapset_id = $1 AND difficulty_name = $2`,
        [mapsetId, diff]);
      stats.deleted += del.rowCount!;
    }
    const ins = await client.query(`
      -- Only ranked and loved maps keep first places, whatever status sent us here
      WITH m AS (SELECT status, status_since FROM maps
                  WHERE mapset_id = $1 AND status IN ('ranked','loved') AND deleted_at IS NULL),
      board AS (
        SELECT s.user_id, s.id, s.score, s.played_at
        FROM (SELECT DISTINCT ON (user_id) user_id, id, score, played_at
              FROM scores, m
              WHERE mapset_id = $1 AND difficulty_name = $2
                -- Only scores from the current status, like the public board
                -- Otherwise a score from before the map was loved could take #1
                -- from the one players see on top
                AND ${eraFilterJoined("", "m.")}
              ORDER BY user_id, score DESC, played_at ASC, id ASC) s
        JOIN users u ON u.id = s.user_id
        WHERE u.banned = false AND u.deleted_at IS NULL),
      top AS (SELECT max(score) AS ts FROM board),
      winners AS (SELECT b.* FROM board b, top WHERE b.score = top.ts)
      INSERT INTO first_places (user_id, mapset_id, difficulty_name, score_id, achieved_at, is_tied)
      SELECT user_id, $1, $2, id, played_at, (SELECT count(*) FROM winners) > 1
      FROM winners
      ON CONFLICT (user_id, mapset_id, difficulty_name) DO UPDATE
        SET score_id = EXCLUDED.score_id, achieved_at = EXCLUDED.achieved_at,
            is_tied = EXCLUDED.is_tied`, [mapsetId, diff]);
    stats.created += ins.rowCount!;
    if (ins.rowCount! > 1) stats.ties += ins.rowCount!;
  }
  return stats;
}

// The one definition of who should hold #1, shared by the audit and the repair so they agree
// It only covers boards that already have a row, and qualified maps have no #1
const FIRST_PLACE_TRUTH_CTE = `
  WITH pairs AS (
    SELECT DISTINCT mapset_id, difficulty_name FROM first_places),
  best AS (
    SELECT DISTINCT ON (s.user_id, s.mapset_id, s.difficulty_name)
           s.user_id, s.mapset_id, s.difficulty_name,
           s.id AS score_id, s.score, s.played_at
    FROM scores s
    JOIN pairs p ON p.mapset_id = s.mapset_id
                AND p.difficulty_name = s.difficulty_name
    JOIN maps m ON m.mapset_id = s.mapset_id
    JOIN users u ON u.id = s.user_id
    WHERE m.deleted_at IS NULL AND m.status IN ('ranked','loved')
      AND u.banned = false AND u.deleted_at IS NULL
      AND ${eraFilterJoined()}
    ORDER BY s.user_id, s.mapset_id, s.difficulty_name,
             s.score DESC, s.played_at ASC, s.id ASC),
  ranked_best AS (
    SELECT b.*, rank() OVER (PARTITION BY b.mapset_id, b.difficulty_name
                             ORDER BY b.score DESC) AS rk
    FROM best b),
  winners AS (
    SELECT r.*, count(*) OVER (PARTITION BY r.mapset_id, r.difficulty_name) > 1 AS tied
    FROM ranked_best r WHERE r.rk = 1),
  audited AS (
    SELECT fp.user_id, fp.mapset_id, fp.difficulty_name, fp.score_id,
           fp.achieved_at, fp.is_tied, w.tied AS should_be_tied,
           CASE
             WHEN m.mapset_id IS NULL OR m.deleted_at IS NOT NULL THEN 'map_gone'
             WHEN m.status NOT IN ('ranked','loved')              THEN 'no_board_status'
             WHEN w.user_id IS NULL                               THEN 'not_winner'
             WHEN fp.is_tied IS DISTINCT FROM w.tied              THEN 'wrong_is_tied'
             WHEN s.id IS NULL                                    THEN 'dangling_score_id'
             ELSE 'ok' END AS verdict
    FROM first_places fp
    LEFT JOIN maps m ON m.mapset_id = fp.mapset_id
    LEFT JOIN winners  w ON w.user_id = fp.user_id
                        AND w.mapset_id = fp.mapset_id
                        AND w.difficulty_name = fp.difficulty_name
    LEFT JOIN scores   s ON s.id = fp.score_id),
  missing AS (
    SELECT w.user_id, w.mapset_id, w.difficulty_name, w.score_id,
           w.played_at AS achieved_at, NULL::boolean AS is_tied,
           w.tied AS should_be_tied, 'missing_row' AS verdict
    FROM winners w
    LEFT JOIN first_places fp ON fp.user_id = w.user_id
                             AND fp.mapset_id = w.mapset_id
                             AND fp.difficulty_name = w.difficulty_name
    WHERE fp.user_id IS NULL)`;

// Rows the live board disagrees with, plus winners the table is missing
interface FirstPlaceAudit {
  total: number;
  byVerdict: Record<string, number>;
  orphans: number;
  rows: AuditedFirstPlace[];
}

async function auditFirstPlaces({ limit = 500 }: { limit?: number } = {}): Promise<FirstPlaceAudit> {
  const total = (await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM first_places`)).rows[0].n;
  const counts = (await pool.query<{ verdict: Verdict; n: number }>(`${FIRST_PLACE_TRUTH_CTE}
    SELECT verdict, count(*)::int AS n
    FROM (SELECT verdict FROM audited UNION ALL SELECT verdict FROM missing) v
    GROUP BY verdict ORDER BY n DESC`)).rows;
  const rows = (await pool.query<AuditedFirstPlace>(`${FIRST_PLACE_TRUTH_CTE}
    SELECT * FROM (SELECT * FROM audited WHERE verdict <> 'ok'
                   UNION ALL SELECT * FROM missing) x
    ORDER BY mapset_id, difficulty_name, user_id LIMIT $1`, [limit])).rows;
  const byVerdict = Object.fromEntries(counts.map((c) => [c.verdict, c.n]));
  return { total, byVerdict, orphans: rows.length, rows };
}

// Fixes only the wrong rows, so correct rows keep achieved_at, which nothing can recompute
// Missing winners are read before the delete, because the delete hides some boards from the query
// They're inserted last, after the old holders are gone, so first_places_one_untied can't clash
type FirstPlacePrune =
  | (FirstPlaceAudit & { dryRun: true; deleted: number; retied: number; filled: number })
  | {
    dryRun: false; total: number; byVerdict: Record<string, number>;
    deleted: number | null; retied: number | null; filled: number; samples: AuditedFirstPlace[];
  };

async function pruneOrphanFirstPlaces({ dryRun = false, fillMissing = true }: { dryRun?: boolean; fillMissing?: boolean } = {}): Promise<FirstPlacePrune> {
  const audit = await auditFirstPlaces({ limit: 200 });
  if (dryRun) return { ...audit, dryRun: true as const, deleted: 0, retied: 0, filled: 0 };

  const missing = fillMissing
    ? (await pool.query<AuditedFirstPlace>(`${FIRST_PLACE_TRUTH_CTE} SELECT * FROM missing`)).rows
    : [];

  return withTxn(async (c) => {
    const del = await c.query(`${FIRST_PLACE_TRUTH_CTE}
      DELETE FROM first_places fp
      USING audited a
      WHERE a.user_id = fp.user_id AND a.mapset_id = fp.mapset_id
        AND a.difficulty_name = fp.difficulty_name
        AND a.verdict IN ('map_gone','no_board_status','not_winner')`);

    // dangling_score_id is left alone, because fixing it would mean rewriting achieved_at
    const tie = await c.query(`${FIRST_PLACE_TRUTH_CTE}
      UPDATE first_places fp SET is_tied = a.should_be_tied
      FROM audited a
      WHERE a.user_id = fp.user_id AND a.mapset_id = fp.mapset_id
        AND a.difficulty_name = fp.difficulty_name
        AND a.verdict = 'wrong_is_tied'`);

    // Winners with no row at all, from a tie bigger than the top 50 that submission checks
    // played_at is the only date we have for them
    let filled = 0;
    for (const m of missing) {
      const ins = await c.query(
        `INSERT INTO first_places (user_id, mapset_id, difficulty_name,
                                   score_id, achieved_at, is_tied)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id, mapset_id, difficulty_name) DO NOTHING`,
        [m.user_id, m.mapset_id, m.difficulty_name, m.score_id,
          m.achieved_at, m.should_be_tied]);
      filled += ins.rowCount!;
    }

    return {
      dryRun: false as const, total: audit.total, byVerdict: audit.byVerdict,
      deleted: del.rowCount, retied: tie.rowCount, filled,
      samples: audit.rows.slice(0, 20),
    };
  });
}

export { rebuildFirstPlaces, pruneOrphanFirstPlaces };
