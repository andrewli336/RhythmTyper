// The one place a player's weighted totals and rank are defined, for everything
// that works them out (submit, unrank, admin repair, profile)
import { pool, type Queryable } from "./pool";
import { TOP_PLAY_WEIGHT } from "../../../shared/scoring/constants";

// CTEs without the leading WITH
// Score submission does the same sum in JS, and a test checks the two agree
// The weight is a trusted constant, so it goes into the SQL as a literal
function weightedTotalsCtes({ join = "" }: { join?: string } = {}): string {
  return `
    best AS (
      SELECT DISTINCT ON (s.user_id, s.mapset_id, s.difficulty_name)
             s.user_id, s.pp::float8 AS pp, s.accuracy::float8 AS accuracy
      FROM scores s ${join}
      WHERE s.is_ranked AND s.pp IS NOT NULL
      ORDER BY s.user_id, s.mapset_id, s.difficulty_name, s.pp DESC, s.played_at DESC, s.id DESC),
    ranked AS (
      SELECT user_id, pp, accuracy,
             row_number() OVER (PARTITION BY user_id ORDER BY pp DESC) - 1 AS i
      FROM best),
    agg AS (
      SELECT user_id,
             sum(pp * power(${TOP_PLAY_WEIGHT}, i))       FILTER (WHERE i < 100) AS total_pp,
             sum(accuracy * power(${TOP_PLAY_WEIGHT}, i)) FILTER (WHERE i < 100)
               / NULLIF(sum(power(${TOP_PLAY_WEIGHT}, i)) FILTER (WHERE i < 100), 0) AS accuracy
      FROM ranked GROUP BY user_id)`;
}

// Ties share a rank, the same rule as the stored RANK() sync
async function globalRankOf(totalPP: number, client: Queryable = pool): Promise<number> {
  const { rows } = await client.query<{ rank: number }>(
    `SELECT count(*)::int + 1 AS rank FROM player_stats ps
     JOIN users u ON u.id = ps.user_id
     WHERE u.banned = false AND u.deleted_at IS NULL AND ps.total_pp > $1`, [totalPP]);
  return rows[0].rank;
}

async function countryRankOf(country: string, totalPP: number, client: Queryable = pool): Promise<number> {
  const { rows } = await client.query<{ rank: number }>(
    `SELECT count(*)::int + 1 AS rank FROM player_stats ps
     JOIN users u ON u.id = ps.user_id
     WHERE u.banned = false AND u.deleted_at IS NULL
       AND u.country = $1 AND ps.total_pp > $2`, [country, totalPP]);
  return rows[0].rank;
}

// RANK(), not ROW_NUMBER, so ties share a rank like the live rank above
const STORED_RANKS = `
  SELECT ps.user_id,
         RANK() OVER (ORDER BY ps.total_pp DESC) AS global_rank,
         RANK() OVER (PARTITION BY u.country ORDER BY ps.total_pp DESC) AS country_rank
  FROM player_stats ps
  JOIN users u ON u.id = ps.user_id
  WHERE u.banned = false AND u.deleted_at IS NULL`;

const ALL_RANKS_SYNC = `
  WITH r AS (${STORED_RANKS})
  UPDATE player_stats ps
  SET global_rank = r.global_rank, country_rank = r.country_rank
  FROM r WHERE r.user_id = ps.user_id`;

export {
  weightedTotalsCtes, globalRankOf, countryRankOf, STORED_RANKS, ALL_RANKS_SYNC,
};
