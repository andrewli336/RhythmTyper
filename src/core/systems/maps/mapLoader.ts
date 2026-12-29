// Maps are stored in pieces, so reading a map never opens a zip
// A map only gets parsed when it comes in

import { rtmParser } from './rtmParser';
import {
  getAllMapMeta, getMapMeta, getMapDifficulties, updateMapMeta, putMapParts
} from './mapDB';
import { partsFromParsed, mapFromMeta } from './mapParts';
import { keyCountOf } from './keyMode';
import { mapStatusService } from "../../services/mapStatusService";
import { eventBus, EVENTS } from "../../../lib/utils/eventBus";
import { mergeServerRatings } from './difficultyRatings';
import { computeLocalStarRatings } from './localStarRatings';
import { syncMapStatuses } from './mapStatusSync';
import { updateOutdatedMaps } from './outdatedMaps';
import { updateStatusInStorage } from './mapStorageUpdates';
import type { MapStatus } from '../../../../shared/mapStatus';
import type { MapMetaRecord } from './mapDB';
import type { DifficultyMeta, LibraryMap } from './mapParts';
import type { ServerDifficulty } from './difficultyRatings';

// A map the way the API lists it, from the server's serializeMapRow
// Browse, map info and rooms all use it
export interface RemoteMap {
  mapsetId: string;
  songName: string;
  artistName: string;
  mapper: string;
  mapperId: string | null;
  bpm: number | null;
  duration: number | null;
  offset: number | null;
  previewTime: number | null;
  status: MapStatus;
  description: string | null;
  tags: string | null;
  language: string | null;
  explicit: boolean;
  hasVideo: boolean;
  hasCustomHitsounds: boolean;
  audioPreviewUrl: string | null;
  backgroundImageUrl: string | null;
  rtmUrl: string | null;
  version: number;
  playCount: number;
  favoriteCount: number;
  uploadedAt: string;
  rankedDate?: string;
  qualifiedDate?: string;
  lovedDate?: string;
  onlineOffset: number;
  difficulties: ServerDifficulty[];
}

// The parts of a downloading map a save reads, usually its RemoteMap or the status sync's entry
export interface DownloadMetadata {
  status?: MapStatus;
  ranked?: boolean;
  rankedDate?: string | null;
  onlineOffset?: number;
  version?: number;
  mapper?: string;
  mapperId?: string;
  rtmUrl?: string;
  difficulties?: ServerDifficulty[];
}

// The tutorial (by olc) every new player starts with, shipped as public/tutorial.rtm
// The status sync fills in the rest, and downloads the map again if the server has a newer version
const TUTORIAL = { mapsetId: 'zv6h8v17tng8', version: 3 };
// Set once a player has had any map, so deleting the tutorial doesn't bring it back
const HAD_MAPS_KEY = 'rhythmTyper_hasHadMaps';

export class MapLoader {
  // By mapsetId, display fields only
  maps = new Map<string, LibraryMap>();
  isLoaded = false;
  loadPromise: Promise<LibraryMap[]> | null = null;
  forceRefreshPromise: Promise<void> | null = null;

  async requestPersistentStorage(): Promise<void> {
    try {
      if (navigator.storage?.persist && !await navigator.storage.persisted() && !await navigator.storage.persist()) {
        console.warn('Persistent storage denied - maps may be evicted by browser');
      }
    } catch {
      // Not important if this fails
    }
  }

  async loadAllMaps(): Promise<LibraryMap[]> {
    if (this.isLoaded) {
      return Array.from(this.maps.values());
    }

    if (this.loadPromise) {
      return await this.loadPromise;
    }

    this.loadPromise = this.performLoad();

    try {
      const result = await this.loadPromise;
      this.isLoaded = true;
      return result;
    } catch (error) {
      console.error(error);
      return Array.from(this.maps.values());
    } finally {
      this.loadPromise = null; // Clear it so retries make a fresh promise
    }
  }

  async performLoad(): Promise<LibraryMap[]> {
    await this.requestPersistentStorage();

    await this.loadFromMeta();
    await this.addTutorialIfNew();

    // Not awaited, so each map shows its stored status until it finishes
    if (mapStatusService.shouldRefresh()) {
      this.checkMapStatuses()
        .then(changed => { if (changed) eventBus.emit(EVENTS.MAP_STATUSES_SYNCED); })
        .catch(error => console.error(error));
    }

    return Array.from(this.maps.values());
  }

  async loadFromMeta(): Promise<void> {
    const rows = await getAllMapMeta();
    for (const row of rows) {
      try {
        const map = mapFromMeta(row);
        this.maps.set(map.mapsetId, map);
      } catch (error) {
        console.error(error);
      }
    }
    // Not awaited, so those maps show no key mode labels until it finishes
    this.backfillKeyCounts(rows)
      .then(changed => { if (changed) eventBus.emit(EVENTS.MAP_LIBRARY_CHANGED, {}); })
      .catch(error => console.error(error));
  }

  // A failure leaves the library empty, and the next launch tries again
  async addTutorialIfNew(): Promise<void> {
    try {
      if (localStorage.getItem(HAD_MAPS_KEY)) return;
      if (this.maps.size === 0) {
        const response = await fetch('/tutorial.rtm');
        if (!response.ok) throw new Error(`Failed to load the tutorial: ${response.status}`);
        await this.saveDownloadedMap(await response.blob(), TUTORIAL.mapsetId, { version: TUTORIAL.version });
      }
      localStorage.setItem(HAD_MAPS_KEY, 'true');
    } catch (error) {
      console.error(error);
    }
  }

  // Backfills keyCount into old meta rows once, so later loads never open a data row for it
  async backfillKeyCounts(rows: MapMetaRecord[]): Promise<boolean> {
    const missing = rows.filter(row =>
      row.difficulties?.some(diff => !Number.isFinite(diff.keyCount)));
    for (const row of missing) {
      try {
        const dataRows = await getMapDifficulties(row.key);
        const counts = new Map(dataRows.map(r => [r.diffId, keyCountOf(r.json)]));
        const withCount = (diff: DifficultyMeta): DifficultyMeta => Number.isFinite(diff.keyCount)
          ? diff
          : { ...diff, keyCount: counts.get(diff.diffId) ?? 30 };
        await updateMapMeta(row.key, meta => ({
          ...meta,
          difficulties: (meta.difficulties || []).map(withCount)
        }));
        const map = this.maps.get(row.mapsetId);
        if (map?.difficulties) map.difficulties = map.difficulties.map(withCount);
      } catch (error) {
        console.error(error);
      }
    }
    return missing.length > 0;
  }

  // Resyncs one map from storage, since another tab may have replaced or deleted it
  async syncFromStorage(mapsetId: string): Promise<void> {
    if (!this.isLoaded) return; // The load that's still coming reads storage itself
    const key = this.maps.get(mapsetId)?.key ?? mapsetId;
    const meta = await getMapMeta(key);
    if (meta) {
      const map = mapFromMeta(meta);
      this.maps.set(map.mapsetId, map);
    } else {
      this.maps.delete(mapsetId);
    }
    eventBus.emit(EVENTS.MAP_LIBRARY_CHANGED, { mapsetId });
  }

  getMap(mapsetId: string | null | undefined): LibraryMap | undefined {
    return this.maps.get(mapsetId!);
  }

  hasMap(mapsetId: string): boolean {
    return this.maps.has(mapsetId);
  }

  // Display fields only, since the note data has its own row
  getDifficulty(mapsetId: string, diffId: string): DifficultyMeta | null {
    const map = this.getMap(mapsetId);
    if (!map) return null;
    return map.difficulties.find(diff => diff.diffId === diffId) ?? null;
  }

  // A difficulty by the server's difficulties.id (saved as onlineDiffId when it was downloaded)
  getDifficultyByOnlineId(mapsetId: string, onlineDiffId: string): DifficultyMeta | null {
    const map = this.getMap(mapsetId);
    if (!map) return null;
    return map.difficulties.find(diff => diff.onlineDiffId === onlineDiffId) ?? null;
  }

  // Memory only, since mapDownload's delete handles storage
  removeMap(mapsetId: string): boolean {
    return this.maps.delete(mapsetId);
  }

  // Parsed once here and written as rows, without keeping the archive
  async saveDownloadedMap(rtmFile: Blob | ArrayBuffer, mapsetId: string, metadata: DownloadMetadata = {}): Promise<true> {
    const parsed = await rtmParser.parseRtmFile(rtmFile instanceof Blob ? await rtmFile.arrayBuffer() : rtmFile);

    // Rate a local map before the write so the list never shows a blank
    if (metadata.status === 'local' && parsed.difficulties) {
      await computeLocalStarRatings(parsed);
    }

    const previous = this.maps.get(mapsetId);
    const overrides: Partial<MapMetaRecord> = {
      mapsetId,
      status: metadata.status || 'unranked',
      ranked: metadata.status === 'ranked',
      rankedDate: metadata.rankedDate,
      // From the browse/info row, since no status sync runs for a mid-session download
      onlineOffset: metadata.onlineOffset ?? 0,
      serverDeleted: false,
      version: metadata.version || 1,
      isDownloaded: true,
      downloadedAt: Date.now(),
      isOnline: metadata.status !== 'local',
      mapperId: metadata.mapperId,
      // The server's name is current, the .rtm's is from upload time
      ...(metadata.mapper ? { mapper: metadata.mapper } : {}),
      rtmUrl: metadata.rtmUrl,
      // The bump tells the image cache to decode the new art again
      assetRevision: (previous?.assetRevision ?? 0) + 1
    };

    const parts = partsFromParsed(parsed, { key: mapsetId, overrides });

    if (metadata.difficulties) {
      parts.meta.difficulties = mergeServerRatings(parts.meta.difficulties, metadata.difficulties);
    }

    await putMapParts(parts);

    this.maps.set(mapsetId, mapFromMeta(parts.meta));
    return true;
  }

  // Resolves to whether any status changed, while outdated maps update in the background
  async checkMapStatuses(): Promise<boolean> {
    const { changed, outdated } = await syncMapStatuses(this);
    if (outdated.length > 0) {
      updateOutdatedMaps(this, outdated).catch(error => console.error(error));
    }
    return changed;
  }

  // Calls that overlap share one sync
  forceRefreshStatuses(): Promise<void> {
    if (!this.forceRefreshPromise) {
      this.forceRefreshPromise = (async () => {
        await mapStatusService.forceRefreshAll();
        await this.checkMapStatuses();
      })().finally(() => {
        this.forceRefreshPromise = null;
      });
    }
    return this.forceRefreshPromise;
  }

  // Memory and storage, and only a ranked map has a ranked date
  async updateMapStatus(mapsetId: string, status: MapStatus, rankedDate: string | null = null): Promise<boolean> {
    try {
      if (status !== 'ranked') rankedDate = null;
      const map = this.maps.get(mapsetId);
      if (map) {
        map.status = status;
        map.ranked = status === 'ranked';
        map.rankedDate = rankedDate;
      }
      return await updateStatusInStorage(map?.key ?? mapsetId, status, status === 'ranked', rankedDate);
    } catch (error) {
      console.error(error);
      return false;
    }
  }
}

export const mapLoader = new MapLoader();