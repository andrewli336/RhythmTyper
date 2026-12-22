// The rhythm_typer_beatmaps IndexedDB, whose schema and transactions live only here

import type { MapStatus } from '../../../../shared/mapStatus';
import type { TimingPoint } from '../../../types/notes';
import type { DifficultyData, DifficultyMeta } from './mapParts';
import type { RtmMetaJson } from './rtmValidation';

// A stored file: its name in the .rtm, and its bytes
export interface StoredFile {
  filename: string;
  blob: Blob;
}

// One map's meta row: everything a screen reads without having to open an asset row
export interface MapMetaRecord {
  // The storage key, usually but not always the mapsetId
  key: string;
  mapsetId: string;
  songName: string;
  artistName: string;
  mapper: string;
  description: string;
  tags: string;
  language: string;
  explicit: boolean;
  bpm: number | undefined;
  // Seconds
  duration: number;
  // ms, -1 means "not set"
  previewTime: number;
  // ms
  offset: number | undefined;
  timingPoints: TimingPoint[] | null;
  hasVideo: boolean;
  videoFilename: string | null;
  // ms
  videoStartTime: number;
  hasCustomHitsounds: boolean;
  audioFilename: string | null;
  backgroundFilenames: string[];
  rawMeta: RtmMetaJson;
  difficulties: DifficultyMeta[];
  // Set when it's downloaded (mapLoader.saveDownloadedMap) and kept up to date by the status sync
  status?: MapStatus;
  ranked?: boolean;
  // An ISO date, null when unranked
  rankedDate?: string | null;
  // ms, the offset the server set for the map
  onlineOffset?: number;
  serverDeleted?: boolean;
  version?: number;
  isDownloaded?: boolean;
  downloadedAt?: number;
  isOnline?: boolean;
  mapperId?: string;
  rtmUrl?: string;
  // Goes up on every re-save, so cached art gets decoded again
  assetRevision?: number;
}

// The mapset's song, plus every song a difficulty brings
interface MapAudioRecord extends StoredFile {
  key: string;
  extra?: StoredFile[];
}

interface MapImagesRecord {
  key: string;
  backgrounds: StoredFile[];
}

// The mapset's video (missing when only difficulties bring their own), plus each difficulty's
interface MapVideoRecord {
  key: string;
  filename: string | null;
  blob: Blob | null;
  // ms
  videoStartTime: number;
  extra?: StoredFile[];
}

interface MapHitsoundsRecord {
  key: string;
  files: StoredFile[];
}

interface MapDifficultyRecord {
  key: string;
  diffId: string;
  json: DifficultyData;
}

// One map's rows, the way putMapParts writes them (mapParts.partsFromParsed)
export interface MapParts {
  meta: MapMetaRecord;
  audio: Omit<MapAudioRecord, 'key'> | null;
  backgrounds: StoredFile[];
  difficulties: Omit<MapDifficultyRecord, 'key'>[];
  video: Omit<MapVideoRecord, 'key'> | null;
  hitsounds: StoredFile[];
}

const DB_NAME = 'rhythm_typer_beatmaps';
const DB_VERSION = 5;

// How long a blocked upgrade waits for another tab to close its connection
const BLOCKED_TIMEOUT_MS = 5000;

// v3 and earlier kept one .rtm archive per mapset in these, which v5 deletes
const LEGACY_STORES = ['beatmaps', 'embeddedBeatmaps'];

// One record for each thing that gets read on its own, keyed by the storage key
const STORE_META = 'beatmapMeta';
const STORE_AUDIO = 'beatmapAudio';
const STORE_IMAGES = 'beatmapImages';
const STORE_DIFFICULTIES = 'beatmapDifficulties';
const STORE_VIDEO = 'beatmapVideo';
const STORE_HITSOUNDS = 'beatmapHitsounds';

// A delete covers all of these in one transaction, or a crash would leave blobs behind
const ALL_STORES = [
  STORE_META, STORE_AUDIO, STORE_IMAGES, STORE_DIFFICULTIES, STORE_VIDEO, STORE_HITSOUNDS
];

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;
    const clearBlockedTimer = () => {
      if (blockedTimer !== null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      for (const name of LEGACY_STORES) {
        if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      for (const name of [STORE_AUDIO, STORE_IMAGES, STORE_VIDEO, STORE_HITSOUNDS]) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'key' });
        }
      }
      if (!db.objectStoreNames.contains(STORE_DIFFICULTIES)) {
        const store = db.createObjectStore(STORE_DIFFICULTIES, { keyPath: ['key', 'diffId'] });
        store.createIndex('key', 'key', { unique: false });
      }
    };

    request.onblocked = () => {
      console.warn('Map database upgrade blocked by another open tab');
      // An older tab without onversionchange never lets go and would hang every read, so fail loudly
      clearBlockedTimer();
      blockedTimer = setTimeout(() => {
        dbPromise = null;
        reject(new Error('Map database upgrade blocked by another open tab'));
      }, BLOCKED_TIMEOUT_MS);
    };

    request.onsuccess = () => {
      clearBlockedTimer();
      const db = request.result;
      // Let another tab's version bump go ahead, and the next call reopens
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      clearBlockedTimer();
      dbPromise = null; // Don't cache opens that failed
      reject(request.error);
    };
  });

  return dbPromise;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// One row by its key, in its own transaction
async function getRow<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await getDB();
  const store = db.transaction([storeName], 'readonly').objectStore(storeName);
  return idbRequest(store.get(key) as IDBRequest<T | undefined>);
}

export async function hasMap(key: string): Promise<boolean> {
  const db = await getDB();
  const store = db.transaction([STORE_META], 'readonly').objectStore(STORE_META);
  return (await idbRequest(store.getKey(key))) !== undefined;
}

// One small meta row plus a row per asset, so reads are gets by key and Blobs stay on disk

export async function getAllMapMeta(): Promise<MapMetaRecord[]> {
  const db = await getDB();
  const store = db.transaction([STORE_META], 'readonly').objectStore(STORE_META);
  return idbRequest(store.getAll() as IDBRequest<MapMetaRecord[]>);
}

export const getMapMeta = (key: string) => getRow<MapMetaRecord>(STORE_META, key);

// mutatorFn returns the meta to save, or null, and MUST be synchronous
// Awaiting anything that isn't IndexedDB would commit the transaction early
export async function updateMapMeta(key: string, mutatorFn: (meta: MapMetaRecord) => MapMetaRecord | null | undefined): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction([STORE_META], 'readwrite');
  const store = tx.objectStore(STORE_META);

  const meta = await idbRequest(store.get(key) as IDBRequest<MapMetaRecord | undefined>);
  if (!meta) return false;

  const updated = mutatorFn(meta);
  if (!updated) return false;

  store.put(updated);
  await txDone(tx);
  return true;
}

export const getMapAudio = (key: string) => getRow<MapAudioRecord>(STORE_AUDIO, key);
export const getMapImages = (key: string) => getRow<MapImagesRecord>(STORE_IMAGES, key);
export const getMapVideo = (key: string) => getRow<MapVideoRecord>(STORE_VIDEO, key);
export const getMapHitsounds = (key: string) => getRow<MapHitsoundsRecord>(STORE_HITSOUNDS, key);
export const getMapDifficulty = (key: string, diffId: string) => getRow<MapDifficultyRecord>(STORE_DIFFICULTIES, [key, diffId]);

export async function getMapDifficulties(key: string): Promise<MapDifficultyRecord[]> {
  const db = await getDB();
  const index = db.transaction([STORE_DIFFICULTIES], 'readonly')
    .objectStore(STORE_DIFFICULTIES).index('key');
  return idbRequest(index.getAll(key) as IDBRequest<MapDifficultyRecord[]>);
}

// Replaces one map's rows in ONE transaction, so nobody can ever see a half-written map
export async function putMapParts(parts: MapParts): Promise<void> {
  const { meta, audio, backgrounds, difficulties, video, hitsounds } = parts;
  const key = meta?.key;
  if (!key) throw new Error('putMapParts requires meta.key');

  const db = await getDB();

  const tx = db.transaction(ALL_STORES, 'readwrite');

  // Clear first, because a put on meta doesn't get rid of old assets or renamed difficulties
  clearMapRows(tx, key);

  tx.objectStore(STORE_META).put(meta);

  if (audio) tx.objectStore(STORE_AUDIO).put({ key, ...audio });
  if (backgrounds?.length) tx.objectStore(STORE_IMAGES).put({ key, backgrounds });
  if (video) tx.objectStore(STORE_VIDEO).put({ key, ...video });
  if (hitsounds?.length) tx.objectStore(STORE_HITSOUNDS).put({ key, files: hitsounds });

  const diffStore = tx.objectStore(STORE_DIFFICULTIES);
  for (const { diffId, json } of difficulties || []) {
    diffStore.put({ key, diffId, json });
  }

  await txDone(tx);
}

// Synchronous, so the clear and the writes share the caller's write transaction
function clearMapRows(tx: IDBTransaction, key: string): void {
  for (const name of [STORE_META, STORE_AUDIO, STORE_IMAGES, STORE_VIDEO, STORE_HITSOUNDS]) {
    tx.objectStore(name).delete(key);
  }
  // [key] sorts before every [key, x], and an array sorts after any string or number diffId
  tx.objectStore(STORE_DIFFICULTIES).delete(IDBKeyRange.bound([key], [key, []]));
}

export async function deleteMapEverywhere(key: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  clearMapRows(tx, key);
  await txDone(tx);
}
