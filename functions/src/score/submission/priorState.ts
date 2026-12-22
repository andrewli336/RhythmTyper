// The submit transaction's first steps: the locks, whose order matters, and the state
// from before the insert
import type { PoolClient } from "pg";
import { AppError, ErrorCode } from "../../http/appError";
import { gradeRankSql } from "../../db/gradeSql";
import { eraScope } from "../../db/boardScope";
import { GRADE_ORDER, isGradeBetter } from "../../../../shared/scoring/grades";
import type { Grade } from "../../../../shared/types";
import type { Activity } from "../../db/activity";
import type { PlayDifficulty } from "./playChecks";
import type { GradeDeltas } from "./playWrites";

// The player's own stats row, as the submit locks it
export interface OwnStats {
  total_pp: number;
  recent_activity: Activity[] | null;
}

const timeOf = (t: Date | string | null | undefined): number | null => (t ? new Date(t).getTime() : null);

// T1: lock (or create) the player's own stats row, so one player's submits run one at a time
async function lockOwnStats(c: PoolClient, userId: string): Promise<OwnStats> {
  let stats = (await c.query<OwnStats>(
    `SELECT total_pp::float8 AS total_pp, recent_activity
     FROM player_stats WHERE user_id = $1 FOR UPDATE`, [userId])).rows[0];
  if (!stats) {
    await c.query(
      `INSERT INTO player_stats (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [userId]);
    stats = (await c.query<OwnStats>(
      `SELECT total_pp::float8 AS total_pp, recent_activity
       FROM player_stats WHERE user_id = $1 FOR UPDATE`, [userId])).rows[0];
  }
  return stats;
}

// T2a: these row locks make submits on a map take turns, so they must come before the board reads
// Otherwise two submits could both name the same previous #1 as the one who lost it
// If the status changed since the play was checked, the play is refused (409 MAP_STATUS_CHANGED)
async function lockMapForPlay(c: PoolClient, { mapId, d, statusSince }: { mapId: string; d: PlayDifficulty; statusSince: Date }): Promise<void> {
  const locked = (await c.query<{ status: string; status_since: Date; deleted_at: Date | null }>(
    `UPDATE maps SET play_count = play_count + 1, last_played = now()
     WHERE mapset_id = $1
     RETURNING status, status_since, deleted_at`, [mapId])).rows[0];
  if (!locked || locked.deleted_at || locked.status !== d.status ||
      timeOf(locked.status_since) !== timeOf(statusSince)) {
    throw new AppError(ErrorCode.MAP_STATUS_CHANGED, 409, "Map status changed during submission");
  }
  await c.query(
    `UPDATE difficulties SET play_count = play_count + 1 WHERE id = $1`, [d.diff_id]);
}

// T2: the state from before the insert that this submission is judged against
async function priorBests(c: PoolClient, {
  isRanked, isLoved, userId, mapId, difficultyName, statusSince, score, grade,
}: {
  isRanked: boolean;
  isLoved: boolean;
  userId: string;
  mapId: string;
  difficultyName: string;
  statusSince: Date;
  score: number;
  grade: Grade;
}): Promise<{ rankedScoreDelta: number; isNewBestScore: boolean; gradeDeltas: GradeDeltas }> {
  let rankedScoreDelta = 0;
  let isNewBestScore = false;
  const gradeDeltas: GradeDeltas = {};
  // Loved maps need this too, or a live submission could never give them a #1
  if (isRanked || isLoved) {
    const prevEra = eraScope(isRanked, [userId, mapId, difficultyName], statusSince);
    const prev = (await c.query<{ score: number }>(
      `SELECT score::float8 AS score FROM scores
       WHERE user_id = $1 AND mapset_id = $2 AND difficulty_name = $3
         AND ${prevEra.sql}
       ORDER BY score DESC, played_at ASC, id ASC LIMIT 1`,
      prevEra.params)).rows[0];
    isNewBestScore = !prev || score > prev.score;
    // ranked_score and the grade counts only count ranked plays
    if (isRanked) {
      rankedScoreDelta = !prev ? score : (score > prev.score ? score - prev.score : 0);
    }
  }
  if (isRanked) {
    const prevGradeRow = (await c.query<{ r: number | null }>(
      `SELECT min(${gradeRankSql("grade")}) AS r
       FROM scores
       WHERE user_id = $1 AND mapset_id = $2 AND difficulty_name = $3 AND is_ranked`,
      [userId, mapId, difficultyName])).rows[0];
    const prevBestGrade = prevGradeRow.r === null ? null : GRADE_ORDER[prevGradeRow.r];
    if (isGradeBetter(grade, prevBestGrade)) {
      gradeDeltas[grade.toLowerCase() as Lowercase<Grade>] = 1;
      if (prevBestGrade) {
        gradeDeltas[prevBestGrade.toLowerCase() as Lowercase<Grade>] =
          (gradeDeltas[prevBestGrade.toLowerCase() as Lowercase<Grade>] || 0) - 1;
      }
    }
  }
  return { rankedScoreDelta, isNewBestScore, gradeDeltas };
}

export { lockOwnStats, lockMapForPlay, priorBests };
