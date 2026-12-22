// The submit transaction's writes, each taking its client
import type { PoolClient } from "pg";
import { globalRankOf, countryRankOf } from "../../db/playerTotals";
import type { Activity } from "../../db/activity";
import { topPlayWeight } from "../../../../shared/scoring/constants";
import type { Grade, Judgments } from "../../../../shared/types";
import type { ModSettings } from "../scoreValidation";
import type { PlayDifficulty } from "./playChecks";
import type { OwnStats } from "./priorState";

// The player's new ranked totals, null wherever the play didn't change anything
interface Totals {
  newTotalPP: number | null;
  newAccuracy: number | null;
  newGlobalRank: number | null;
  newCountryRank: number | null;
}

// How many of each grade to add, keyed by the lowercase grade
export type GradeDeltas = Partial<Record<Lowercase<Grade>, number>>;

// The best play per difficulty, where equal pp goes to the newer play
const TOP_PLAYS_SQL = `
  SELECT pp::float8 AS pp, accuracy::float8 AS accuracy FROM (
    SELECT DISTINCT ON (mapset_id, difficulty_name) pp, accuracy
    FROM scores
    WHERE user_id = $1 AND is_ranked AND pp IS NOT NULL
    ORDER BY mapset_id, difficulty_name, pp DESC, played_at DESC, id DESC
  ) best
  ORDER BY pp DESC
  LIMIT 100
`;

// T3: insert the score row
async function insertScoreRow(c: PoolClient, {
  scoreId, shortId, userId, mapId, d, difficultyName,
  score, accuracy, calculatedPP, maxCombo, grade, judgments,
  mods, isRanked, starRating, actualOD, ppVersion, replayId, isFailed, unranked, modSettings,
}: {
  scoreId: string;
  shortId: string;
  userId: string;
  mapId: string;
  d: PlayDifficulty;
  difficultyName: string;
  score: number;
  accuracy: number;
  calculatedPP: number | null;
  maxCombo: number;
  grade: Grade;
  judgments: Judgments;
  mods: string[];
  isRanked: boolean;
  starRating: number;
  actualOD: number;
  ppVersion: string | null;
  replayId: string | null;
  isFailed: boolean;
  unranked: boolean;
  modSettings: ModSettings | null;
}): Promise<void> {
  await c.query(
    `INSERT INTO scores (id, short_id, user_id, mapset_id, difficulty_id,
       difficulty_name, score, accuracy, pp, max_combo, grade,
       perfect_count, good_count, ok_count, miss_count,
       caught_count, catch_miss_count, mods, is_ranked, star_rating, od,
       pp_version, replay_id, failed, unranked, mod_settings)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)`,
    [scoreId, shortId, userId, mapId, d.diff_id, difficultyName,
      score, accuracy, calculatedPP, maxCombo, grade,
      judgments.perfect || 0, judgments.good || 0, judgments.ok || 0, judgments.miss || 0,
      judgments.caught ?? null, judgments.catch_miss ?? null,
      mods, isRanked, starRating, actualOD,
      ppVersion, replayId, isFailed, unranked, modSettings]);
}

// T6: the totals again from top plays, the new score included
async function recomputeTotals(c: PoolClient, { isRanked, userId, userRow, oldTotalPP }: {
  isRanked: boolean;
  userId: string;
  userRow: { country: string | null };
  oldTotalPP: number;
}): Promise<Totals> {
  let newTotalPP: number | null = null;
  let newAccuracy: number | null = null;
  let newGlobalRank: number | null = null;
  let newCountryRank: number | null = null;
  if (isRanked) {
    const top = (await c.query<{ pp: number; accuracy: number }>(TOP_PLAYS_SQL, [userId])).rows;
    newTotalPP = top.reduce((sum, p, i) => sum + p.pp * topPlayWeight(i), 0);
    const wSum = top.reduce((sum, _, i) => sum + topPlayWeight(i), 0);
    newAccuracy = wSum > 0
      ? top.reduce((sum, p, i) => sum + p.accuracy * topPlayWeight(i), 0) / wSum
      : 0;
    if (Math.round(newTotalPP) !== Math.round(oldTotalPP)) {
      newGlobalRank = await globalRankOf(newTotalPP, c);
      if (userRow.country && userRow.country !== "XX") {
        newCountryRank = await countryRankOf(userRow.country, newTotalPP, c);
      }
    }
  }
  return { newTotalPP, newAccuracy, newGlobalRank, newCountryRank };
}

// T8: the one stats update
async function updatePlayerStats(c: PoolClient, {
  userId, stats, achievedActivity, score, playtimeMs, rankedScoreDelta, gradeDeltas, totals,
}: {
  userId: string;
  stats: OwnStats;
  achievedActivity: Activity | null;
  score: number;
  playtimeMs: number;
  rankedScoreDelta: number;
  gradeDeltas: GradeDeltas;
  totals: Totals;
}): Promise<void> {
  const { newTotalPP, newAccuracy, newGlobalRank, newCountryRank } = totals;
  const day = new Date().toISOString().slice(0, 10);
  // Keep the newest 50 activities
  const newRecentActivity = achievedActivity
    ? JSON.stringify([achievedActivity, ...(stats.recent_activity || [])].slice(0, 50))
    : null;
  await c.query(
    `UPDATE player_stats SET
       play_count     = play_count + 1,
       total_score    = total_score + $2,
       playtime_ms    = playtime_ms + $3,
       ranked_score   = ranked_score + $4,
       grades_ss = grades_ss + $5,  grades_s = grades_s + $6,
       grades_a  = grades_a + $7,   grades_b = grades_b + $8,
       grades_c  = grades_c + $9,   grades_d = grades_d + $10,
       grades_f  = grades_f + $11,
       total_pp     = COALESCE($12, total_pp),
       accuracy     = COALESCE($13, accuracy),
       global_rank  = COALESCE($14, global_rank),
       country_rank = COALESCE($15, country_rank),
       play_heatmap = jsonb_set(play_heatmap, ARRAY[$16],
                        to_jsonb(COALESCE((play_heatmap->>$16)::int, 0) + 1), true),
       recent_activity = COALESCE($17::jsonb, recent_activity),
       last_activity = now()
     WHERE user_id = $1`,
    [userId, score, playtimeMs, rankedScoreDelta,
      gradeDeltas.ss || 0, gradeDeltas.s || 0, gradeDeltas.a || 0,
      gradeDeltas.b || 0, gradeDeltas.c || 0, gradeDeltas.d || 0,
      gradeDeltas.f || 0,
      newTotalPP, newAccuracy, newGlobalRank, newCountryRank,
      day, newRecentActivity]);
}

export { insertScoreRow, recomputeTotals, updatePlayerStats };
