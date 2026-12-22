// Star ratings for difficulties with mods
// Precalculated for NC and HT, and worked out on demand for Custom Rate and Custom OD

import { transformODWithRate, transformNotesWithRate, transformDurationWithRate } from "../../../../shared/scoring/modTransforms";
import { speedModsOf } from "../../../../shared/scoring/odCalculations";
import { playableLengthSeconds } from "../../../../shared/mapLength";
import type { Note, TypingSection } from '../../../../shared/types';
import type { RunMods } from '../mods/runMods';
import type { DifficultyRatings } from './difficultyRatings';
import type { MapAssetsSource } from './mapAssets';

// A difficulty as song select or the loader holds it, without notes on library rows
type RatedDifficulty = DifficultyRatings & {
  name?: string; diffId?: string; notes?: Note[]; typingSections?: TypingSection[];
  bursts?: readonly { startTime: number; endTime: number }[];
};
type RatedMap = MapAssetsSource & { mapsetId?: string; difficulties?: RatedDifficulty[] };

type RatingArgs = [difficulty: RatedDifficulty, map: RatedMap | null | undefined, rate: number, cacheKey: string, customOD: number | null];
interface RatingRequest {
  cacheKey: string;
  args: RatingArgs;
}

// Keyed by map, difficulty, rate and OD, so nothing ever needs clearing
const customRateCache = new Map<string, number>();
// The last custom rating shown per difficulty, kept while a new one calculates so sliders don't flicker
const lastShown = new Map<string, number | undefined>();
// One calculation at a time per difficulty, after which only the newest request runs
const inFlight = new Map<string, { current: string; next: RatingRequest | null }>();

async function drain(diffKey: string, request: RatingRequest): Promise<void> {
  let next: RatingRequest | null = request;
  while (next) {
    await calculateStarRatingWithRate(...next.args);
    lastShown.set(diffKey, customRateCache.get(next.cacheKey));
    const slot = inFlight.get(diffKey)!;
    next = slot.next && !customRateCache.has(slot.next.cacheKey) ? slot.next : null;
    slot.next = null;
    if (next) slot.current = next.cacheKey;
  }
  inFlight.delete(diffKey);
  // Settles a request whose value an earlier one already worked out
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('starRatingUpdated'));
}

function requestCustomRating(diffKey: string, cacheKey: string, args: RatingArgs): void {
  const slot = inFlight.get(diffKey);
  if (slot) {
    if (slot.current !== cacheKey) slot.next = { cacheKey, args };
    return;
  }
  inFlight.set(diffKey, { current: cacheKey, next: null });
  void drain(diffKey, { cacheKey, args });
}

// Precalculated for speed mods, worked out in the background and cached for Custom Rate / Custom OD
export const getModdedStarRating = (
  difficulty: RatedDifficulty | null | undefined, map: RatedMap | null | undefined, run: RunMods | null | undefined
): number => {
  if (!difficulty || !run) {
    return difficulty?.starRating || 0;
  }

  const { customRate, customOD } = run;
  if (customRate !== null || customOD !== null) {
    const rate = customRate ?? 1.0;
    const diffKey = `${map?.mapsetId || 'unknown'}_${difficulty.name || 'default'}`;
    const cacheKey = `${diffKey}_${rate}_${customOD ?? 'base'}`;
    if (customRateCache.has(cacheKey)) {
      lastShown.set(diffKey, customRateCache.get(cacheKey));
      return customRateCache.get(cacheKey)!;
    }

    // Work it out in the background, showing the last rating meanwhile
    requestCustomRating(diffKey, cacheKey, [difficulty, map, rate, cacheKey, customOD]);
    return lastShown.get(diffKey) ?? (difficulty.starRating || 0);
  }

  // NC and DT share 1.5x and so a star rating, as HT and DC share 0.75x
  const { fast, slow } = speedModsOf(run.mods);
  if (fast && difficulty.starRatingNC !== null && difficulty.starRatingNC !== undefined) {
    return difficulty.starRatingNC;
  }
  if (slow && difficulty.starRatingHT !== null && difficulty.starRatingHT !== undefined) {
    return difficulty.starRatingHT;
  }

  return difficulty.starRating || 0;
};

// Settles once the cache has a value for cacheKey
async function calculateStarRatingWithRate(
  difficulty: RatedDifficulty, map: RatedMap | null | undefined, rate: number, cacheKey: string, customOD: number | null = null
): Promise<void> {
  try {
    // Library rows don't have notes (mapDB.ts), so load the difficulty's note row
    if (!difficulty.notes || difficulty.notes.length === 0) {
      const { mapLoader } = await import('./mapLoader');
      const { loadDifficulty } = await import('./mapAssets');
      const fullMap: RatedMap | null | undefined = mapLoader.getMap(map?.mapsetId) || map;
      // A rendered copy might not have the diffId, but the loader's row does
      const withId = difficulty.diffId
        ? difficulty
        : fullMap?.difficulties?.find(d => d.name === difficulty.name);
      const playable = withId ? await loadDifficulty(fullMap, withId) : null;

      if (!playable?.notes?.length) {
        customRateCache.set(cacheKey, difficulty?.starRating || 0);
        return;
      }

      difficulty = playable;
    }

    const notes = difficulty.notes || [];
    // The difficulty's own length, bursts included, as an upload rates it
    const duration = playableLengthSeconds([...notes, ...(difficulty.bursts || [])], difficulty.typingSections, 1) || 60;

    // Off the main thread, since the formula is roughly quadratic
    const { calculateStarRatingOffThread } = await import('../formulas/formulaWorkerClient');
    const starRating = await calculateStarRatingOffThread({
      notes: transformNotesWithRate(notes, rate),
      overallDifficulty: transformODWithRate((customOD !== null ? customOD : difficulty.overallDifficulty) as number, rate),
      typingSections: difficulty.typingSections || []
    }, { duration: transformDurationWithRate(duration, rate) }, []);

    customRateCache.set(cacheKey, starRating || 0);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('starRatingUpdated'));
    }
  } catch (error) {
    console.error(error);
    customRateCache.set(cacheKey, difficulty?.starRating || 0);
  }
}
