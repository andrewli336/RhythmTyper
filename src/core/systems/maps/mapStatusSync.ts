// The launch-time status sync for the in-memory library

import { sortDifficultiesByStarRating } from './mapSorting';
import { mapStatusService } from "../../services/mapStatusService";
import { applyServerDifficulties } from './difficultyRatings';
import { updateStatusInStorage, updateMapperInStorage, updateStarRatingsInStorage } from './mapStorageUpdates';
import type { MapStatus } from '../../../../shared/mapStatus';
import type { ServerDifficulty } from './difficultyRatings';
import type { LibraryMap } from './mapParts';

// One map in the server's status check (/v2/maps/check-statuses, /v2/maps/status-changes)
export type MapStatusInfo =
  | {
      exists: true;
      status: MapStatus;
      rankedDate?: string;
      difficulties?: ServerDifficulty[];
      version?: number;
      onlineOffset?: number;
      mapper?: string;
      // Null for a map row with no file
      rtmUrl: string | null;
    }
  | { exists: false; status: 'not_found' };

// A downloaded map that's been re-uploaded since it was downloaded
export interface OutdatedMap {
  mapsetId: string;
  statusInfo: Extract<MapStatusInfo, { exists: true }>;
}

// The library a sync updates (mapLoader's)
export interface MapLibrary {
  maps: Map<string, LibraryMap>;
}

// Resolves to whether any status changed and which maps were re-uploaded (left for outdatedMaps.ts)
export async function syncMapStatuses(loader: MapLibrary): Promise<{ changed: boolean; outdated: OutdatedMap[] }> {
  let changed = false;
  const outdatedMaps: OutdatedMap[] = [];
  try {
    const mapsetIds = Array.from(loader.maps.entries())
      .filter(([, map]) => map.status !== 'local')
      .map(([mapsetId]) => mapsetId);

    if (mapsetIds.length === 0) {
      return { changed, outdated: outdatedMaps };
    }

    const statusMap = await mapStatusService.checkMapStatuses(mapsetIds) as Record<string, MapStatusInfo>;
    const entries = Object.entries(statusMap);

    // A whole library "not found" means a broken server, not every map deleted
    if (entries.length >= 10 && entries.every(([, statusInfo]) => !statusInfo.exists)) {
      console.warn(`Status check returned not_found for all ${entries.length} maps — treating as a server fault, not demoting`);
      return { changed, outdated: outdatedMaps };
    }

    for (const [mapsetId, statusInfo] of entries) {
      const map = loader.maps.get(mapsetId);
      if (!map) continue;

      if (statusInfo.exists && statusInfo.version && statusInfo.version > (map.version || 1) && map.isDownloaded) {
        outdatedMaps.push({ mapsetId, statusInfo });
        continue; // Its new version brings the status with it
      }

      if (statusInfo.exists) {
        const onlineOffset = statusInfo.onlineOffset ?? 0;
        // null and missing both mean the same "no date" / "no offset" on both sides
        const statusChanged = map.status !== statusInfo.status ||
          (map.rankedDate ?? null) !== (statusInfo.rankedDate ?? null) ||
          (map.onlineOffset ?? 0) !== onlineOffset;
        map.status = statusInfo.status;
        map.ranked = statusInfo.status === 'ranked';
        map.rankedDate = statusInfo.rankedDate;
        // Saved with the status so it still applies when you play offline
        map.onlineOffset = onlineOffset;
        if (statusChanged) changed = true;

        // This is how a rename gets to the map's players, since the .rtm keeps the name from upload time
        if (statusInfo.mapper && map.mapper !== statusInfo.mapper) {
          map.mapper = statusInfo.mapper;
          changed = true;
          if (map.isDownloaded) updateMapperInStorage(map.key, statusInfo.mapper).catch(console.error);
        }

        if (map.isDownloaded && statusChanged) {
          updateStatusInStorage(map.key, statusInfo.status, map.ranked, statusInfo.rankedDate, map.onlineOffset)
            .catch(console.error);
        }

        if (statusInfo.difficulties && statusInfo.difficulties.length > 0) {
          const dataUpdated = applyServerDifficulties(map.difficulties, statusInfo.difficulties);

          if (dataUpdated) {
            changed = true;
            // The render copy re-sorts on every render, so keep the two orders in step
            sortDifficultiesByStarRating(map.difficulties);
          }

          if (dataUpdated && map.isDownloaded) updateStarRatingsInStorage(map.key, map.difficulties).catch(console.error);
        }
      } else if (map.isDownloaded && map.status !== 'local') {
        changed = true;
        map.status = 'local';
        map.ranked = false;
        map.isOnline = false;
        map.onlineOffset = 0;
        void updateStatusInStorage(map.key, 'local', false, null, 0);
      }
    }
  } catch (error) {
    console.error(error);
  }
  return { changed, outdated: outdatedMaps };
}
