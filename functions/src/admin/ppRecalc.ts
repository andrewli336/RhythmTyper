// Recalculates pp for every score, whatever the map's status
// Player totals still count only ranked pp
import { pool } from "../db/pool";
import { loadPPFormula, calculatePP, clearFormulaCache } from "../formulas/formulas";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";
import { updateJob, type JobProgress } from "./jobs";
import { recomputeTotalsAll, recomputeGrades } from "./recompute";
import { unrankedPPParams } from "../score/unrankedPP";
import { ALL_RANKS_SYNC } from "../db/playerTotals";
import { normalizeMods } from "../../../shared/scoring/odCalculations";
import { calculateAccuracy } from "../../../shared/scoring/scoringCore";
import { calculateGrade } from "../../../shared/scoring/grades";
import type { FileNote, Grade, Judgments, TypingSection } from "../../../shared/types";
import { modZeroesPP, type ModSettings } from "../score/scoreValidation";

interface CachedDifficulty {
  notes: FileNote[];
  typingSections: TypingSection[];
  overallDifficulty: number;
}

interface DifficultyRow {
  id: string;
  mapset_id: string;
  name: string;
  notes: FileNote[] | null;
  typing_sections: TypingSection[] | null;
  overall_difficulty: number | null;
}

type ScoreRow = JudgmentRow & {
  id: string;
  difficulty_id: string | null;
  mapset_id: string;
  difficulty_name: string;
  accuracy: number;
  mods: string[] | null;
  failed: boolean | null;
  unranked: boolean;
  mod_settings: ModSettings | null;
};

interface RecalcProgress extends JobProgress {
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  skippedNoDifficulty: number;
  skippedUnranked: number;
  accuracyUpdated?: number;
  keptNoJudgments?: number;
  gradesRepaired?: number;
  usersUpdated?: number | null;
}

// The formula is read once for the whole run, so a switch can't split scores across versions
// `reaccuracy` also redoes accuracy and grade, but rows with all-zero counts keep theirs
async function runPPRecalc(jobId: string, version: string | null | undefined, { reaccuracy = false }: { reaccuracy?: boolean } = {}): Promise<void> {
  clearFormulaCache();
  const formula = await loadPPFormula();
  if (version && formula.version !== version) {
    throw new Error(`PP formula v${formula.version} is live, not v${version}`);
  }

  // Holds notes too, which is what uses the memory
  const difficulties = new Map<string, CachedDifficulty>();
  const byMapsetName = new Map<string, CachedDifficulty>(); // old scores have no difficulty_id, so look them up by name
  {
    // Keyset paging, not OFFSET, because an upload or delete between pages would skip a difficulty
    let lastDiffId = "";
    for (;;) {
      const { rows } = await pool.query<DifficultyRow>(
        `SELECT id, mapset_id, name, notes, typing_sections, overall_difficulty
         FROM difficulties WHERE id > $1 ORDER BY id LIMIT 200`, [lastDiffId]);
      if (!rows.length) break;
      lastDiffId = rows[rows.length - 1].id;
      for (const d of rows) {
        const entry = {
          notes: d.notes || [],
          typingSections: d.typing_sections || [],
          overallDifficulty: d.overall_difficulty ?? 5,
        };
        difficulties.set(d.id, entry);
        byMapsetName.set(`${d.mapset_id}\0${d.name}`, entry);
      }
    }
  }

  const total = (await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM scores`)).rows[0].n;
  const progress: RecalcProgress = {
    total, processed: 0, succeeded: 0, failed: 0, skippedNoDifficulty: 0, skippedUnranked: 0,
  };
  if (reaccuracy) Object.assign(progress, { accuracyUpdated: 0, keptNoJudgments: 0 });

  let lastId = "";
  for (;;) {
    const { rows } = await pool.query<ScoreRow>(
      `SELECT id, difficulty_id, mapset_id, difficulty_name,
              accuracy::float8 AS accuracy, mods, failed, unranked, mod_settings, ${judgmentColumns()}
       FROM scores WHERE id > $1
       ORDER BY id LIMIT 1000`, [lastId]);
    if (!rows.length) break;
    lastId = rows[rows.length - 1].id;

    const ids: string[] = [];
    const pps: number[] = [];
    const accs: number[] = [];
    const grades: Grade[] = [];
    // Accuracy and grade are written even when pp is skipped or fails
    const accIds: string[] = [];
    for (const s of rows) {
      progress.processed++;
      // The scores table always has its judgment columns
      const judgments = judgmentsOf(s) as Judgments;
      let accuracy = s.accuracy;
      if (reaccuracy) {
        const counted = Object.values(judgments).reduce((a, n) => a + (n || 0), 0);
        if (counted > 0) {
          accuracy = calculateAccuracy(judgments);
          accIds.push(s.id);
          accs.push(accuracy);
          grades.push(calculateGrade(accuracy, judgments));
          progress.accuracyUpdated!++;
        } else {
          progress.keptNoJudgments!++;
        }
      }
      const diff = (s.difficulty_id && difficulties.get(s.difficulty_id))
        || byMapsetName.get(`${s.mapset_id}\0${s.difficulty_name}`)
        || null;
      if (!diff) {
        progress.skippedNoDifficulty++;
        continue;
      }
      try {
        // Old or imported rows might have mods that aren't in standard form
        const mods = normalizeMods(s.mods || []);
        // Unranked-mod plays need the headless bundle's rebuilt difficulty, or they keep their pp
        const ppParams = s.unranked
          ? unrankedPPParams({
            notes: diff.notes, typingSections: diff.typingSections,
            overallDifficulty: diff.overallDifficulty, mods, modSettings: s.mod_settings,
          })
          : { notes: diff.notes, typingSections: diff.typingSections, overallDifficulty: diff.overallDifficulty, mods };
        if (!ppParams) {
          progress.skippedUnranked++;
          continue;
        }
        const result = await calculatePP({
          ...ppParams,
          accuracy,
          judgments,
          // A throw or non-finite pp skips the row, never writing 0 over its pp
          throwOnError: true,
          formula,
        });
        ids.push(s.id);
        pps.push(modZeroesPP(mods, judgments, s.failed) ? 0 : result.pp);
        progress.succeeded++;
      } catch (error) {
        progress.failed++;
        console.error(error);
      }
    }
    if (accIds.length) {
      await pool.query(
        `UPDATE scores s SET accuracy = v.accuracy, grade = v.grade
         FROM unnest($1::text[], $2::float8[], $3::text[]) AS v(id, accuracy, grade)
         WHERE s.id = v.id`, [accIds, accs, grades]);
    }
    if (ids.length) {
      await pool.query(
        `UPDATE scores s SET pp = v.pp, pp_version = $3
         FROM unnest($1::text[], $2::float8[]) AS v(id, pp)
         WHERE s.id = v.id`, [ids, pps, formula.version]);
    }
    await updateJob(jobId, { progress });
  }

  const usersUpdated = await recomputeTotalsAll();
  // New grades change the grade counts, but not first places, which go by score
  if (reaccuracy) progress.gradesRepaired = (await recomputeGrades()).repaired;
  await pool.query(ALL_RANKS_SYNC);
  progress.usersUpdated = usersUpdated;
  await updateJob(jobId, { progress });
}

export { runPPRecalc };
