// Copies star ratings and OD from one copy of a mapset's difficulties into another

// A difficulty's star ratings and OD, both plain and with the speed mods (NC = 1.5x, HT = 0.75x)
export interface DifficultyRatings {
  overallDifficulty?: number;
  overallDifficultyNC?: number | null;
  overallDifficultyHT?: number | null;
  starRating?: number | null;
  starRatingNC?: number | null;
  starRatingHT?: number | null;
  // 'server' once we have the server's values, otherwise the formula version that worked them out
  starRatingVersion?: string;
  isServerCalculated?: boolean;
}

// A difficulty the way the server lists it (a map row's `difficulties`, or the status sync's)
export interface ServerDifficulty extends Omit<DifficultyRatings, 'starRatingVersion' | 'isServerCalculated'> {
  // The server's difficulties.id, which isn't the .rtm diffId
  id: string;
  name: string;
  noteCount?: number | null;
  tapCount?: number | null;
  catchCount?: number | null;
  holdCount?: number | null;
  typingCount?: number | null;
  length?: number | null;
  backgroundUrl?: string | null;
  playCount?: number;
  keyCount?: number;
}

// The parts of a difficulty the merges read and write
type RatedDifficulty = DifficultyRatings & { diffId?: string; name?: string; onlineDiffId?: string };

export function mergeStoredRatings<T extends RatedDifficulty>(target: T[], source: readonly RatedDifficulty[] | null | undefined): T[] {
  if (!source?.length) return target;
  return target.map((diff) => {
    // Only by identity, since the stored and in-memory arrays can be in different orders
    const match = source.find(d => d.diffId === diff.diffId);
    if (!match) return diff;
    return {
      ...diff,
      starRating: match.starRating,
      starRatingNC: match.starRatingNC,
      starRatingHT: match.starRatingHT,
      starRatingVersion: match.starRatingVersion,
      isServerCalculated: match.isServerCalculated,
      overallDifficulty: match.overallDifficulty ?? diff.overallDifficulty,
      overallDifficultyNC: match.overallDifficultyNC,
      overallDifficultyHT: match.overallDifficultyHT,
      onlineDiffId: match.onlineDiffId ?? diff.onlineDiffId
    };
  });
}

// The same, but for a fresh download, where the server's values are the right ones
export function mergeServerRatings<T extends RatedDifficulty>(target: T[], serverDifficulties: readonly ServerDifficulty[]): T[] {
  return target.map((diff) => {
    // By name, because the .rtm diffId and the server's difficulties.id are different id spaces
    const match = serverDifficulties.find(d => d.name === diff.name);
    if (!match) return diff;
    return {
      ...diff,
      // The server's difficulties.id, which is what /v2/maps/:difficultyId/... takes
      onlineDiffId: match.id,
      starRating: match.starRating,
      starRatingNC: match.starRatingNC,
      starRatingHT: match.starRatingHT,
      overallDifficulty: match.overallDifficulty || diff.overallDifficulty,
      overallDifficultyNC: match.overallDifficultyNC,
      overallDifficultyHT: match.overallDifficultyHT,
      starRatingVersion: 'server',
      isServerCalculated: true
    };
  });
}

// Applies the status sync's difficulties in place, returning whether anything changed
export function applyServerDifficulties(difficulties: RatedDifficulty[] | null | undefined, serverDifficulties: readonly ServerDifficulty[]): boolean {
  let dataUpdated = false;
  serverDifficulties.forEach(serverDiff => {
    // By name, because serverDiff.id is a different id space from the .rtm diffId
    const localDiff = difficulties?.find(d => d.name === serverDiff.name);

    // Fills it in when the stored copy doesn't have onlineDiffId yet
    if (localDiff && serverDiff.id && localDiff.onlineDiffId !== serverDiff.id) {
      localDiff.onlineDiffId = serverDiff.id;
      dataUpdated = true;
    }

    const ratingsChanged = localDiff && serverDiff.starRating !== undefined && (
      localDiff.starRating !== serverDiff.starRating ||
      localDiff.starRatingNC !== serverDiff.starRatingNC ||
      localDiff.starRatingHT !== serverDiff.starRatingHT ||
      !localDiff.isServerCalculated ||
      (serverDiff.overallDifficulty !== undefined && localDiff.overallDifficulty !== serverDiff.overallDifficulty) ||
      (serverDiff.overallDifficultyNC !== undefined && localDiff.overallDifficultyNC !== serverDiff.overallDifficultyNC) ||
      (serverDiff.overallDifficultyHT !== undefined && localDiff.overallDifficultyHT !== serverDiff.overallDifficultyHT)
    );
    if (ratingsChanged) {
      localDiff.starRating = serverDiff.starRating;
      localDiff.starRatingNC = serverDiff.starRatingNC;
      localDiff.starRatingHT = serverDiff.starRatingHT;
      localDiff.isServerCalculated = true;
      localDiff.starRatingVersion = 'server';

      if (serverDiff.overallDifficulty !== undefined) {
        localDiff.overallDifficulty = serverDiff.overallDifficulty;
      }
      if (serverDiff.overallDifficultyNC !== undefined) {
        localDiff.overallDifficultyNC = serverDiff.overallDifficultyNC;
      }
      if (serverDiff.overallDifficultyHT !== undefined) {
        localDiff.overallDifficultyHT = serverDiff.overallDifficultyHT;
      }
      dataUpdated = true;
    }
  });
  return dataUpdated;
}
