import { getCurrentVersions } from '../formulas/calculator';
import { playableLengthSeconds } from '../../../../shared/mapLength';
import type { ParsedMap } from './rtmParser';

// Rates an unrated map in place, in the worker since the formula froze the tab on huge imports
export async function computeLocalStarRatings(parsed: ParsedMap): Promise<void> {
  const { calculateStarRatingOffThread } = await import('../formulas/formulaWorkerClient');
  // With no current version the worker runs the bundled formula, so say that
  const starRatingVersion = (await getCurrentVersions()).starRating || 'fallback';

  for (const diff of parsed.difficulties) {
    try {
      // Each difficulty's own length, bursts included, as an upload rates it
      const metadata = { duration: playableLengthSeconds([...diff.notes, ...diff.bursts], diff.typingSections, 1) };
      const input = { notes: diff.notes, typingSections: diff.typingSections, overallDifficulty: diff.overallDifficulty };
      const base = await calculateStarRatingOffThread(input, metadata, []);
      const nc = await calculateStarRatingOffThread(input, metadata, ['NC']);
      const ht = await calculateStarRatingOffThread(input, metadata, ['HT']);

      if (base && nc && ht) {
        diff.starRating = base;
        diff.starRatingNC = nc;
        diff.starRatingHT = ht;
        diff.starRatingVersion = starRatingVersion;
      }
    } catch (error) {
      console.error(error);
    }
  }
}
