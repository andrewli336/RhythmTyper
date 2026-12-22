// Recalculates star ratings without rebuilding the .rtm file
// Bumping content_updated_at is enough to make clients fetch the new values
import { pool } from "../db/pool";
import { calculateStarRating, loadStarFormula, clearFormulaCache } from "../formulas/formulas";
import { transformOD } from "../../../shared/scoring/modTransforms";
import { updateJob } from "./jobs";
import type { FileNote, TypingSection } from "../../../shared/types";

interface StarRow {
  id: string;
  mapset_id: string;
  name: string;
  notes: FileNote[] | null;
  typing_sections: TypingSection[] | null;
  overall_difficulty: number | null;
  star_rating: number | null;
  star_rating_nc: number | null;
  star_rating_ht: number | null;
  length_seconds: number | null;
}

// A tracked job, because it takes longer than any proxy timeout
async function runStarRecalc(jobId: string): Promise<void> {
  clearFormulaCache();
  const srVersion = (await loadStarFormula()).version;

  let processed = 0, failed = 0, difficultiesUpdated = 0;
  const changedMapsets = new Set<string>();
  const total = (await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM difficulties d JOIN maps m ON m.mapset_id = d.mapset_id
     WHERE m.deleted_at IS NULL`)).rows[0].n;
  const report = () => updateJob(jobId, { progress: {
    phase: "stars", total, processed, succeeded: processed - failed, failed, difficultiesUpdated } });

  let lastId = "";
  for (;;) {
    const { rows } = await pool.query<StarRow>(
      `SELECT d.id, d.mapset_id, d.name, d.notes, d.typing_sections,
              d.overall_difficulty, d.star_rating, d.star_rating_nc, d.star_rating_ht,
              d.length_seconds
       FROM difficulties d JOIN maps m ON m.mapset_id = d.mapset_id
       WHERE d.id > $1 AND m.deleted_at IS NULL
       ORDER BY d.id LIMIT 100`, [lastId]);
    if (!rows.length) break;
    lastId = rows[rows.length - 1].id;

    for (const d of rows) {
      processed++;
      try {
        const difficulty = {
          notes: d.notes || [],
          typingSections: d.typing_sections || [],
          overallDifficulty: d.overall_difficulty ?? 5,
        };
        // The difficulty's own playable length, the same one the upload rated it with
        const metadata = { duration: d.length_seconds || 60 };
        // A failing formula skips the row, never writing 0 over a real rating
        const [base, nc, ht] = await Promise.all([
          calculateStarRating({ difficulty, metadata, mods: [], throwOnError: true }),
          calculateStarRating({ difficulty, metadata, mods: ["NC"], throwOnError: true }),
          calculateStarRating({ difficulty, metadata, mods: ["HT"], throwOnError: true }),
        ]);
        const r2 = (x: number): number => Math.round(x * 100) / 100;
        const changed =
          Math.abs((d.star_rating ?? 0) - r2(base)) > 0.01 ||
          Math.abs((d.star_rating_nc ?? 0) - r2(nc)) > 0.01 ||
          Math.abs((d.star_rating_ht ?? 0) - r2(ht)) > 0.01;
        if (changed) {
          await pool.query(
            `UPDATE difficulties SET star_rating = $2, star_rating_nc = $3,
               star_rating_ht = $4, od_nc = $5, od_ht = $6,
               sr_version = $7, last_calculated = now()
             WHERE id = $1`,
            [d.id, r2(base), r2(nc), r2(ht),
              transformOD(d.overall_difficulty ?? 5, ["NC"]),
              transformOD(d.overall_difficulty ?? 5, ["HT"]),
              srVersion]);
          difficultiesUpdated++;
          changedMapsets.add(d.mapset_id);
        }
      } catch (error) {
        failed++;
        console.error(error);
      }
    }
    await report();
  }

  if (changedMapsets.size) {
    // Makes clients fetch the new stars from the status-changes endpoint
    await pool.query(
      `UPDATE maps SET content_updated_at = now() WHERE mapset_id = ANY($1)`,
      [[...changedMapsets]]);
  }
  await report();
}

export { runStarRecalc };
