// Recomputes player stats from the scores table in bulk SQL, which is how every repair is done
import { gradeRankSql } from "../db/gradeSql";
import { pool, type Queryable } from "../db/pool";
import { weightedTotalsCtes } from "../db/playerTotals";
import { rebuildFirstPlaces, pruneOrphanFirstPlaces } from "./firstPlaceRepair";

type GradeTally = Record<"ss" | "s" | "a" | "b" | "c" | "d" | "f", number>;

// A player's stored grade counts next to the recomputed ones
// count(*) comes back as a string, because it's a bigint
interface GradeCheckRow {
  user_id: string;
  grades_ss: number; grades_s: number; grades_a: number; grades_b: number;
  grades_c: number; grades_d: number; grades_f: number;
  n_ss: string; n_s: string; n_a: string; n_b: string; n_c: string; n_d: string; n_f: string;
}

// Each player's best grade counts over ranked scores, as CTEs without the leading WITH
// `join` can join tables onto alias s to limit which scores count
const gradeCountsCtes = (join = ""): string => `
    best_grade AS (
      SELECT s.user_id, min(${gradeRankSql("s.grade")}) AS g
      FROM scores s ${join}
      WHERE s.is_ranked AND s.grade IS NOT NULL
      GROUP BY s.user_id, s.mapset_id, s.difficulty_name),
    grade_counts AS (
      SELECT user_id,
        count(*) FILTER (WHERE g = 0) AS ss, count(*) FILTER (WHERE g = 1) AS s,
        count(*) FILTER (WHERE g = 2) AS a,  count(*) FILTER (WHERE g = 3) AS b,
        count(*) FILTER (WHERE g = 4) AS c,  count(*) FILTER (WHERE g = 5) AS d,
        count(*) FILTER (WHERE g = 6) AS f
      FROM best_grade GROUP BY user_id)`;

// Each player's ranked score, limited the same way as gradeCountsCtes
const rankedScoreCtes = (join = ""): string => `
    best_score AS (
      SELECT DISTINCT ON (s.user_id, s.mapset_id, s.difficulty_name) s.user_id, s.score
      FROM scores s ${join}
      WHERE s.is_ranked
      ORDER BY s.user_id, s.mapset_id, s.difficulty_name, s.score DESC, s.played_at ASC),
    score_sum AS (SELECT user_id, sum(score) AS rs FROM best_score GROUP BY user_id)`;

async function recomputeTotalsAll(client: Queryable = pool): Promise<number | null> {
  const r = await client.query(`
    WITH ${weightedTotalsCtes()}
    UPDATE player_stats ps
    SET total_pp = COALESCE(agg.total_pp, 0),
        accuracy = COALESCE(agg.accuracy, 0)
    FROM agg WHERE ps.user_id = agg.user_id`);
  // players with no ranked plays get set to zero
  await client.query(`
    UPDATE player_stats ps SET total_pp = 0, accuracy = 0
    WHERE total_pp != 0 AND NOT EXISTS (
      SELECT 1 FROM scores s WHERE s.user_id = ps.user_id AND s.is_ranked AND s.pp IS NOT NULL)`);
  return r.rowCount;
}

// Anything that removes plays takes this lock before touching maps or scores, like submitScore
// The other order deadlocked and could write totals from out-of-date data
async function lockPlayerStats(userIds: string[], client: Queryable): Promise<void> {
  if (!userIds.length) return;
  await client.query(
    `SELECT user_id FROM player_stats WHERE user_id = ANY($1::text[])
     ORDER BY user_id FOR UPDATE`, [userIds]);
}

// Locks the stats of every player with a play on the mapset, or only a ranked play if asked
async function lockMapsetPlayers(mapsetId: string, client: Queryable, { rankedOnly = false }: { rankedOnly?: boolean } = {}): Promise<void> {
  await client.query(
    `SELECT ps.user_id FROM player_stats ps
     WHERE ps.user_id IN (SELECT user_id FROM scores
                          WHERE mapset_id = $1 AND (is_ranked OR NOT $2))
     ORDER BY ps.user_id FOR UPDATE OF ps`, [mapsetId, rankedOnly]);
}

// For players who lost plays: a removal can't just be subtracted, because the play
// might be the one their best was counted from
async function recomputeRankedAggregates(userIds: string[], client: Queryable = pool): Promise<number | null> {
  if (!userIds.length) return 0;
  const onlyAffected = "JOIN affected a ON a.user_id = s.user_id";
  const { rowCount } = await client.query(`
    WITH affected AS (SELECT DISTINCT unnest($1::text[]) AS user_id),
    ${weightedTotalsCtes({ join: onlyAffected })},
    ${rankedScoreCtes(onlyAffected)},
    ${gradeCountsCtes(onlyAffected)}
    UPDATE player_stats ps
    SET total_pp = COALESCE(agg.total_pp, 0),
        accuracy = COALESCE(agg.accuracy, 0),
        ranked_score = COALESCE(ss.rs, 0),
        grades_ss = COALESCE(gc.ss, 0), grades_s = COALESCE(gc.s, 0),
        grades_a = COALESCE(gc.a, 0), grades_b = COALESCE(gc.b, 0),
        grades_c = COALESCE(gc.c, 0), grades_d = COALESCE(gc.d, 0),
        grades_f = COALESCE(gc.f, 0)
    FROM affected a
    LEFT JOIN agg ON agg.user_id = a.user_id
    LEFT JOIN score_sum ss ON ss.user_id = a.user_id
    LEFT JOIN grade_counts gc ON gc.user_id = a.user_id
    WHERE ps.user_id = a.user_id`, [userIds]);
  return rowCount;
}

interface GradeRepair {
  total: number;
  repaired: number;
  wouldRepair: number;
  alreadyCorrect: number;
  samples: { userId: string; before: GradeTally; after: GradeTally }[];
}

async function recomputeGrades({ dryRun = false }: { dryRun?: boolean } = {}): Promise<GradeRepair> {
  const { rows } = await pool.query<GradeCheckRow>(`WITH ${gradeCountsCtes()}
    SELECT ps.user_id,
           ps.grades_ss, ps.grades_s, ps.grades_a, ps.grades_b, ps.grades_c, ps.grades_d, ps.grades_f,
           COALESCE(c.ss,0) AS n_ss, COALESCE(c.s,0) AS n_s, COALESCE(c.a,0) AS n_a,
           COALESCE(c.b,0) AS n_b, COALESCE(c.c,0) AS n_c, COALESCE(c.d,0) AS n_d, COALESCE(c.f,0) AS n_f
    FROM player_stats ps LEFT JOIN grade_counts c ON c.user_id = ps.user_id`);

  const wrong = rows.filter((r) =>
    r.grades_ss !== Number(r.n_ss) || r.grades_s !== Number(r.n_s) ||
    r.grades_a !== Number(r.n_a) || r.grades_b !== Number(r.n_b) ||
    r.grades_c !== Number(r.n_c) || r.grades_d !== Number(r.n_d) ||
    r.grades_f !== Number(r.n_f));

  const samples = wrong.slice(0, 20).map((r) => ({
    userId: r.user_id,
    before: { ss: r.grades_ss, s: r.grades_s, a: r.grades_a, b: r.grades_b, c: r.grades_c, d: r.grades_d, f: r.grades_f },
    after: { ss: Number(r.n_ss), s: Number(r.n_s), a: Number(r.n_a), b: Number(r.n_b), c: Number(r.n_c), d: Number(r.n_d), f: Number(r.n_f) },
  }));

  if (!dryRun && wrong.length) {
    await pool.query(`WITH ${gradeCountsCtes()}
      UPDATE player_stats ps
      SET grades_ss = COALESCE(c.ss,0), grades_s = COALESCE(c.s,0), grades_a = COALESCE(c.a,0),
          grades_b = COALESCE(c.b,0), grades_c = COALESCE(c.c,0), grades_d = COALESCE(c.d,0),
          grades_f = COALESCE(c.f,0)
      FROM (SELECT ps2.user_id FROM player_stats ps2) all_players
      LEFT JOIN grade_counts c ON c.user_id = all_players.user_id
      WHERE ps.user_id = all_players.user_id`);
  }
  return { total: rows.length, repaired: dryRun ? 0 : wrong.length,
    wouldRepair: wrong.length, alreadyCorrect: rows.length - wrong.length, samples };
}

async function recomputeRankedScores(): Promise<number | null> {
  const r = await pool.query(`
    WITH ${rankedScoreCtes()}
    UPDATE player_stats ps
    SET ranked_score = COALESCE(s.rs, 0)
    FROM (SELECT ps2.user_id FROM player_stats ps2) ap
    LEFT JOIN score_sum s ON s.user_id = ap.user_id
    WHERE ps.user_id = ap.user_id`);
  return r.rowCount;
}

// For the given players, or everyone when null
// Submitting only adds to the counts, so deleted plays are taken out here
async function recomputeHeatmaps(userIds: string[] | null = null, client: Queryable = pool): Promise<number | null> {
  if (userIds && !userIds.length) return 0;
  const filter = userIds ? "WHERE ps2.user_id = ANY ($1::text[])" : "";
  const r = await client.query(`
    WITH players AS (SELECT ps2.user_id FROM player_stats ps2 ${filter}),
    days AS (
      SELECT s.user_id, to_char(s.played_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*) AS n
      FROM scores s JOIN players p ON p.user_id = s.user_id
      GROUP BY s.user_id, day),
    maps AS (SELECT user_id, jsonb_object_agg(day, n) AS hm FROM days GROUP BY user_id)
    UPDATE player_stats ps SET play_heatmap = COALESCE(m.hm, '{}'::jsonb)
    FROM players p LEFT JOIN maps m ON m.user_id = p.user_id
    WHERE ps.user_id = p.user_id`, userIds ? [userIds] : []);
  return r.rowCount;
}

// Only needed when the rule for what counts changes, since writes keep the running total
async function recomputePlaytime(client: Queryable = pool): Promise<number | null> {
  const r = await client.query(`
    WITH players AS (SELECT ps2.user_id FROM player_stats ps2),
    sums AS (
      SELECT a.user_id, sum(a.duration_ms) AS ms
      FROM attempts a JOIN players p ON p.user_id = a.user_id
      GROUP BY a.user_id)
    UPDATE player_stats ps SET playtime_ms = COALESCE(s.ms, 0)
    FROM players p LEFT JOIN sums s ON s.user_id = p.user_id
    WHERE ps.user_id = p.user_id AND ps.playtime_ms IS DISTINCT FROM COALESCE(s.ms, 0)`);
  return r.rowCount;
}

export {
  recomputeTotalsAll, recomputeGrades, recomputeRankedAggregates,
  recomputeRankedScores, recomputeHeatmaps, recomputePlaytime, rebuildFirstPlaces,
  pruneOrphanFirstPlaces, lockPlayerStats, lockMapsetPlayers,
};
