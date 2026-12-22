// Uses the difficulties' current ratings with mods, so a star recalc changes the level too
import { pool, type Queryable } from "../db/pool";
import { SPEED_UP_MODS, SLOW_DOWN_MODS } from "../../../shared/scoring/odCalculations";

const RECOMMENDED_DEFAULT_SR = 1;
const RECOMMENDED_SPREAD = 1.2;

const LEVEL_SQL = `
  SELECT avg(CASE
      WHEN best.mods && $2::text[] THEN COALESCE(d.star_rating_nc, d.star_rating)
      WHEN best.mods && $3::text[] THEN COALESCE(d.star_rating_ht, d.star_rating)
      ELSE d.star_rating END * best.accuracy / 95)::float8 AS level
  FROM (
    SELECT * FROM (
      SELECT DISTINCT ON (mapset_id, difficulty_name) mapset_id, difficulty_name, pp, accuracy, mods
      FROM scores
      WHERE user_id = $1 AND is_ranked AND pp IS NOT NULL
      ORDER BY mapset_id, difficulty_name, pp DESC, played_at DESC, id DESC
    ) per_difficulty
    ORDER BY pp DESC LIMIT 100
  ) best
  JOIN difficulties d ON d.mapset_id = best.mapset_id AND d.name = best.difficulty_name
  WHERE d.star_rating IS NOT NULL`;

async function recommendedLevel(userId: string, client: Queryable = pool): Promise<number> {
  if (userId === "guest") return RECOMMENDED_DEFAULT_SR;
  const { rows } = await client.query<{ level: number | null }>(LEVEL_SQL, [userId, SPEED_UP_MODS, SLOW_DOWN_MODS]);
  return rows[0].level ?? RECOMMENDED_DEFAULT_SR;
}

// Their level, plus or minus RECOMMENDED_SPREAD
async function recommendedStarRange(userId: string, client: Queryable = pool): Promise<{ min: number; max: number }> {
  const level = await recommendedLevel(userId, client);
  return { min: level - RECOMMENDED_SPREAD, max: level + RECOMMENDED_SPREAD };
}

export { recommendedStarRange };
