// The cache of map statuses, updated each launch from the list of changes since last time
// Maps that were never synced get a full check, and so does everything now and then,
// since the change list can't report deletions and stops at STATUS_CHANGES_LIMIT rows
import api from "../services/api";
import { offlineDetector } from './offlineDetector';
import { STATUS_CHECK_BATCH, STATUS_CHANGES_LIMIT } from '../../../shared/mapStatus';
import type { MapStatusInfo } from '../systems/maps/mapStatusSync';

// POST /v2/maps/check-statuses: mapsetId -> status
type MapStatusMap = Record<string, MapStatusInfo>;

// GET /v2/maps/status-changes
interface MapStatusChanges {
  changes: MapStatusMap;
  syncedAt: string;
}

const LAST_SYNC_KEY = 'mapStatusLastSync';
const SYNCED_IDS_KEY = 'mapStatusSyncedIds';
const LAST_FULL_SYNC_KEY = 'mapStatusLastFullSync';
// How long before a full sync the next delta starts (see fullSync)
const SYNC_CLOCK_MARGIN_MS = 10 * 60 * 1000;
const FULL_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

const readStored = <T>(key: string, fallback: T): T => {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
};
const writeStored = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage might be unavailable
  }
};

class MapStatusService {
  statusCache: Map<string, MapStatusInfo>;
  // The ISO time the next delta starts from
  lastSyncTime: string | null;
  isInitialized: boolean;
  syncedIds: Set<string>;
  lastFullSync: number;

  constructor() {
    this.statusCache = new Map();
    this.lastSyncTime = this.loadLastSyncTime();
    this.isInitialized = false;
    this.syncedIds = new Set(readStored<string[]>(SYNCED_IDS_KEY, []));
    this.lastFullSync = readStored(LAST_FULL_SYNC_KEY, 0);
  }

  // A raw ISO string, not JSON
  loadLastSyncTime(): string | null {
    try {
      return localStorage.getItem(LAST_SYNC_KEY) || null;
    } catch {
      return null;
    }
  }

  saveLastSyncTime(time: string): void {
    this.lastSyncTime = time;
    try {
      localStorage.setItem(LAST_SYNC_KEY, time);
    } catch {
      // localStorage might be unavailable
    }
  }

  getCachedResults(mapsetIds: readonly string[]): MapStatusMap {
    const results: MapStatusMap = {};
    for (const id of mapsetIds) {
      const info = this.statusCache.get(id);
      if (info) results[id] = info;
    }
    return results;
  }

  // `everything` (the whole library) also restarts the delta and the full sync interval
  async fullSync(mapsetIds: readonly string[], { everything = false }: { everything?: boolean } = {}): Promise<void> {
    // The next change list starts from BEFORE this sync, with a margin for clock differences,
    // so a change made while the batches ran isn't missed
    // Seeing a change twice doesn't hurt
    const deltaFrom = new Date(Date.now() - SYNC_CLOCK_MARGIN_MS).toISOString();
    let failed = false;
    for (let i = 0; i < mapsetIds.length; i += STATUS_CHECK_BATCH) {
      const batch = mapsetIds.slice(i, i + STATUS_CHECK_BATCH);
      try {
        const response = await api.post<MapStatusMap | null>('/v2/maps/check-statuses', { mapsetIds: batch });

        if (response) {
          Object.entries(response).forEach(([mapsetId, statusInfo]) => {
            this.statusCache.set(mapsetId, statusInfo);
          });
          // Only batches that answered count as synced, and the rest try again next launch
          batch.forEach(id => this.syncedIds.add(id));
        }
      } catch (error) {
        console.error(error);
        failed = true;
      }
    }
    writeStored(SYNCED_IDS_KEY, [...this.syncedIds]);

    if (everything) {
      this.saveLastSyncTime(deltaFrom);
      if (!failed) {
        this.lastFullSync = Date.now();
        writeStored(LAST_FULL_SYNC_KEY, this.lastFullSync);
      }
    }
  }

  // false if a full sync is needed instead (no baseline, a failure, or a delta that got cut off)
  async incrementalSync(): Promise<boolean> {
    if (!this.lastSyncTime) {
      return false;
    }

    try {
      const response = await api.get<MapStatusChanges | null>(`/v2/maps/status-changes?since=${encodeURIComponent(this.lastSyncTime)}`);

      if (response && response.changes) {
        const changes = Object.entries(response.changes);
        changes.forEach(([mapsetId, statusInfo]) => this.statusCache.set(mapsetId, statusInfo));

        // It got cut off, so older changes might be missing and only a full sync is safe
        if (changes.length >= STATUS_CHANGES_LIMIT) return false;

        if (response.syncedAt) {
          this.saveLastSyncTime(response.syncedAt);
        }

        return true;
      }

      return false;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  shouldRefresh(): boolean {
    return !this.isInitialized;
  }

  async checkMapStatuses(mapsetIds: readonly string[] | null | undefined): Promise<MapStatusMap> {
    if (!mapsetIds || mapsetIds.length === 0) {
      return {};
    }

    if (offlineDetector.isOffline()) {
      return this.getCachedResults(mapsetIds);
    }

    try {
      const fullSyncDue = Date.now() - this.lastFullSync > FULL_SYNC_INTERVAL_MS;
      if (this.lastSyncTime && !fullSyncDue) {
        const syncSuccess = await this.incrementalSync();

        if (syncSuccess) {
          this.isInitialized = true;

          // Maps no full check has covered, since the delta can't describe them
          const unsyncedIds = mapsetIds.filter(id => !this.syncedIds.has(id) && !this.statusCache.has(id));

          if (unsyncedIds.length > 0) {
            await this.fullSync(unsyncedIds);
          }

          return this.getCachedResults(mapsetIds);
        }
      }

      await this.fullSync(mapsetIds, { everything: true });
      this.isInitialized = true;

      return this.getCachedResults(mapsetIds);
    } catch (error) {
      console.error(error);
      return this.getCachedResults(mapsetIds);
    }
  }

  async forceRefreshAll(): Promise<void> {
    this.statusCache.clear();
    this.isInitialized = false;
    // Make the next check a full one, since the delta only reports changes since the last sync
    this.lastFullSync = 0;
    writeStored(LAST_FULL_SYNC_KEY, 0);
  }
}

export const mapStatusService = new MapStatusService();
