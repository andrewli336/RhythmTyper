// Writes to one map's stored meta row, leaving memory to mapLoader.ts

import { updateMapMeta } from './mapDB';
import { mergeStoredRatings } from './difficultyRatings';
import type { MapStatus } from '../../../../shared/mapStatus';
import type { DifficultyMeta } from './mapParts';

// Storage only, keeping the stored onlineOffset if none is given
export async function updateStatusInStorage(
  key: string, status: MapStatus, ranked: boolean, rankedDate: string | null | undefined = null, onlineOffset: number | undefined = undefined
): Promise<boolean> {
  try {
    await updateMapMeta(key, (meta) => {
      meta.status = status;
      meta.ranked = ranked;
      // Always written, because an out-of-date date reloads as a status change on every sync
      meta.rankedDate = rankedDate ?? null;
      if (onlineOffset !== undefined) {
        meta.onlineOffset = onlineOffset;
      }
      if (status === 'local') {
        meta.isOnline = false;
      }
      return meta;
    });
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

export async function updateMapperInStorage(key: string, mapper: string): Promise<void> {
  await updateMapMeta(key, (meta) => {
    meta.mapper = mapper;
    return meta;
  });
}

export async function updateStarRatingsInStorage(key: string, difficulties: readonly DifficultyMeta[]): Promise<void> {
  try {
    await updateMapMeta(key, (meta) => {
      if (!meta.difficulties) return null; // Nothing to update, so skip the write
      meta.difficulties = mergeStoredRatings(meta.difficulties, difficulties);
      return meta;
    });
  } catch (error) {
    console.error(error);
  }
}
