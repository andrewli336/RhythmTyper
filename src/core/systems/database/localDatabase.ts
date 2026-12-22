// A wrapper around IndexedDB for storing replays and scores locally
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase, IDBPObjectStore } from 'idb';
import { calculateGrade } from '../../../../shared/scoring/grades';
import { calculateAccuracy } from '../gameplay/scoringSystem';
import type { Grade, Judgments, ModRef } from '../../../../shared/types';
import type { ModSettings } from '../gameplay/gameplayConfig';
import type { RecordedInput } from '../gameplay/inputHandlers';

// An input as a replay stores it; imported (.rtr) ones may lack actualChar
export type StoredReplayInput = Omit<RecordedInput, 'actualChar'> & { actualChar?: string | null };

export interface ReplayMetadata {
  // ms since the epoch, indexed by the replays store
  timestamp: number;
  // The difficulty's name
  difficulty?: string;
  mods?: ModRef[];
  modSettings?: ModSettings;
  // In ms, needed to judge the replay the same way
  releaseOffset?: number;
  songName?: string;
}

export interface ReplayRecord {
  // The SHA-256 of the record without this field (generateReplayHash)
  replayHash: string;
  userId: string;
  mapsetId: string;
  inputs: StoredReplayInput[];
  metadata: ReplayMetadata;
  // Before v3 this was a combined `${mapsetId}_${difficulty}` id (migrateScoreData)
  beatmapId?: string;
}

// userId/username/grade/maxCombo/judgmentCounts/mods/pp might be missing on imported (.rtr) records
export interface ScoreRecord {
  id: string;
  userId?: string;
  username?: string;
  mapsetId: string;
  difficultyName: string;
  score: number;
  accuracy: number;
  grade?: Grade;
  // ms since the epoch
  date: number;
  replayHash: string;
  maxCombo?: number | null;
  judgmentCounts?: Partial<Judgments> | null;
  mods?: ModRef[];
  // The unranked mods' values. null or missing if there aren't any
  modSettings?: ModSettings | null;
  pp?: number | null;
  isImported?: boolean;
  // Before v3, same as on ReplayRecord
  beatmapId?: string;
}

interface ScoresDB extends DBSchema {
  scores: {
    key: string;
    value: ScoreRecord;
    indexes: {
      userId: string;
      mapsetId: string;
      mapsetDifficulty: [string, string];
      userMapsetDifficulty: [string, string, string];
      date: number;
      score: number;
      replayHash: string;
    };
  };
  replays: {
    key: string;
    value: ReplayRecord;
    indexes: {
      userId: string;
      mapsetId: string;
      timestamp: number;
    };
  };
}

// The upgrade also deals with indexes and stores the schema doesn't list anymore
type UpgradeStore = IDBPObjectStore<unknown, ArrayLike<string>, string, 'versionchange'>;

// Recomputes accuracy and grade from the record's counts with the current weights
// A record without counts keeps what it saved
function withCurrentAccuracy<T extends ScoreRecord>(record: T): T {
  const counts = record?.judgmentCounts;
  if (!counts || typeof counts !== 'object') return record;
  const judged = Object.values(counts).reduce<number>((a, n) => a + (Number(n) || 0), 0);
  if (judged === 0) return record;
  const accuracy = calculateAccuracy(counts);
  return { ...record, accuracy, grade: calculateGrade(accuracy, counts) };
}

const DB_NAME = 'rhythm_typer';
const DB_VERSION = 6;
// Runs lazily after the database opens, and a failure leaves the flag unset so the next open retries
const MIGRATION_KEY = `rhythm_typer_migrated_v${DB_VERSION}`;

const STORES = {
  SCORES: 'scores',
  REPLAYS: 'replays'
} as const;

let dbPromise: Promise<IDBPDatabase<ScoresDB>> | null = null;

const ensureIndex = (store: UpgradeStore, name: string, keyPath: string | string[]) => {
  if (!store.indexNames.contains(name)) store.createIndex(name, keyPath);
};

const dropIndex = (store: UpgradeStore, name: string) => {
  if (store.indexNames.contains(name)) store.deleteIndex(name);
};

const initDB = async (): Promise<IDBPDatabase<ScoresDB>> => {
  if (dbPromise) return dbPromise;

  dbPromise = openDB<ScoresDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, transaction) {
      if (!db.objectStoreNames.contains(STORES.SCORES)) {
        const scoresStore = db.createObjectStore(STORES.SCORES, { keyPath: 'id' });
        scoresStore.createIndex('userId', 'userId');
        scoresStore.createIndex('mapsetId', 'mapsetId');
        scoresStore.createIndex('mapsetDifficulty', ['mapsetId', 'difficultyName']);
        scoresStore.createIndex('userMapsetDifficulty', ['userId', 'mapsetId', 'difficultyName']);
        scoresStore.createIndex('date', 'date');
        scoresStore.createIndex('score', 'score');
        scoresStore.createIndex('replayHash', 'replayHash');
      }

      if (!db.objectStoreNames.contains(STORES.REPLAYS)) {
        const replaysStore = db.createObjectStore(STORES.REPLAYS, { keyPath: 'replayHash' });
        replaysStore.createIndex('userId', 'userId');
        replaysStore.createIndex('mapsetId', 'mapsetId');
        replaysStore.createIndex('timestamp', 'metadata.timestamp');
      }

      const legacyDb = db as unknown as IDBPDatabase;
      if (legacyDb.objectStoreNames.contains('starRatings')) legacyDb.deleteObjectStore('starRatings');

      if (oldVersion < 3 && oldVersion >= 1) {
        const scoresStore = transaction.objectStore(STORES.SCORES) as unknown as UpgradeStore;
        dropIndex(scoresStore, 'beatmapId');
        dropIndex(scoresStore, 'userBeatmap');
        ensureIndex(scoresStore, 'mapsetId', 'mapsetId');
        ensureIndex(scoresStore, 'mapsetDifficulty', ['mapsetId', 'difficultyName']);
        ensureIndex(scoresStore, 'userMapsetDifficulty', ['userId', 'mapsetId', 'difficultyName']);

        const replaysStore = transaction.objectStore(STORES.REPLAYS) as unknown as UpgradeStore;
        dropIndex(replaysStore, 'beatmapId');
        ensureIndex(replaysStore, 'mapsetId', 'mapsetId');
      }
    },

    // Without these, a tab opening a newer DB_VERSION blocks forever and every read hangs
    blocking(_currentVersion, _blockedVersion, event) {
      dbPromise = null;
      (event.target as IDBDatabase | null)?.close();
    },
    blocked() {
      console.warn('Score database upgrade blocked by another open tab');
    },
    terminated() {
      // The browser closed the connection (eviction, a crash), so don't hand out a dead handle
      dbPromise = null;
    }
  });

  dbPromise = dbPromise.then(async (opened) => {
    await migrateScoreData(opened);
    return opened;
  }).catch((error) => {
    // Never cache an open that failed, or every call after it throws for as long as the tab is open
    dbPromise = null;
    throw error;
  });

  return dbPromise;
};

const hasCompositeId = (record: ScoreRecord | ReplayRecord) => (!record.mapsetId && record.beatmapId) ||
  (record.beatmapId && record.mapsetId === record.beatmapId);

// The mapset part of an old combined id: `${mapsetId}_${diffName.replace(/\s+/g, '_')}`
const stripDifficultySuffix = (mapId: string, diffName: string): string => {
  const suffix = '_' + diffName.replace(/\s+/g, '_');
  return mapId.endsWith(suffix) ? mapId.slice(0, -suffix.length) : mapId;
};

const migrateScoreData = async (db: IDBPDatabase<ScoresDB>): Promise<void> => {
  if (localStorage.getItem(MIGRATION_KEY)) return;

  try {
    const tx = db.transaction([STORES.SCORES, STORES.REPLAYS], 'readwrite');
    const scoresStore = tx.objectStore(STORES.SCORES);
    const replaysStore = tx.objectStore(STORES.REPLAYS);

    let scoreCursor = await scoresStore.openCursor();
    while (scoreCursor) {
      const score = scoreCursor.value;

      if (hasCompositeId(score)) {
        let diffName: string | null = null;
        if (score.replayHash) {
          try {
            diffName = (await replaysStore.get(score.replayHash))?.metadata?.difficulty || null;
          } catch { /* no usable replay: fall back to the id split below */ }
        }

        if (diffName) {
          score.mapsetId = stripDifficultySuffix(score.beatmapId!, diffName);
          score.difficultyName = diffName;
        } else {
          // There's no replay, so fall back to splitting on the last underscore
          const lastUnderscore = score.beatmapId!.lastIndexOf('_');
          if (lastUnderscore > 0) {
            score.mapsetId = score.beatmapId!.substring(0, lastUnderscore);
            score.difficultyName = score.beatmapId!.substring(lastUnderscore + 1);
          } else {
            score.mapsetId = score.beatmapId!;
            score.difficultyName = 'Unknown';
          }
        }
        await scoreCursor.update(score);
      } else if (!score.mapsetId) {
        score.mapsetId = 'unknown';
        score.difficultyName = score.difficultyName || 'Unknown';
        await scoreCursor.update(score);
      }
      scoreCursor = await scoreCursor.continue();
    }

    let replayCursor = await replaysStore.openCursor();
    while (replayCursor) {
      const replay = replayCursor.value;

      if (hasCompositeId(replay)) {
        const diffName = replay.metadata?.difficulty;
        replay.mapsetId = diffName
          ? stripDifficultySuffix(replay.beatmapId!, diffName)
          : replay.beatmapId!;
        await replayCursor.update(replay);
      }
      replayCursor = await replayCursor.continue();
    }

    await tx.done;
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch (error) {
    console.error(error);
  }
};

const generateReplayHash = async (replayData: Omit<ReplayRecord, 'replayHash'>): Promise<string> => {
  const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(replayData)));
  return Array.from(new Uint8Array(hashBuffer), b => b.toString(16).padStart(2, '0')).join('');
};

const validateReplayData = (replayData: ReplayRecord): void => {
  for (const field of ['userId', 'mapsetId', 'inputs', 'metadata']) {
    if (!(field in replayData)) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  if (!Array.isArray(replayData.inputs)) {
    throw new Error('Inputs must be an array');
  }

  if (typeof replayData.metadata !== 'object' || !replayData.metadata) {
    throw new Error('Metadata must be an object');
  }

  if (typeof replayData.metadata.timestamp !== 'number' || replayData.metadata.timestamp <= 0) {
    throw new Error('Metadata timestamp must be a positive number');
  }
};

const validateScoreData = (scoreRecord: ScoreRecord): void => {
  for (const field of ['id', 'mapsetId', 'difficultyName', 'replayHash'] as const) {
    if (typeof scoreRecord[field] !== 'string' || !scoreRecord[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  for (const field of ['score', 'accuracy', 'date'] as const) {
    if (typeof scoreRecord[field] !== 'number') {
      throw new Error(`Field must be a number: ${field}`);
    }
  }
};

export const getReplay = async (replayHash: string): Promise<ReplayRecord | null> => {
  try {
    const db = await initDB();
    return (await db.get(STORES.REPLAYS, replayHash)) || null;
  } catch (error) {
    throw new Error(`Failed to get replay: ${(error as Error).message}`);
  }
};

// The score and the replay are saved in one transaction
// Never re-hash here: the hash depends on key order, so re-hashing an imported record would
// break its link to the score
export const saveScoreWithReplay = async (scoreRecord: ScoreRecord, replayRecord: ReplayRecord): Promise<{ scoreId: string; replayHash: string }> => {
  try {
    validateScoreData(scoreRecord);
    validateReplayData(replayRecord);

    if (typeof replayRecord.replayHash !== 'string' || !replayRecord.replayHash) {
      throw new Error('Replay record must have a replayHash');
    }
    if (replayRecord.replayHash !== scoreRecord.replayHash) {
      throw new Error('Score and replay records must reference the same replayHash');
    }

    const db = await initDB();
    const tx = db.transaction([STORES.SCORES, STORES.REPLAYS], 'readwrite');
    await Promise.all([
      tx.objectStore(STORES.REPLAYS).put(replayRecord),
      tx.objectStore(STORES.SCORES).put(scoreRecord),
      tx.done,
    ]);

    return { scoreId: scoreRecord.id, replayHash: replayRecord.replayHash };
  } catch (error) {
    throw new Error(`Failed to save score with replay: ${(error as Error).message}`);
  }
};

export const getAllScoresForMap = async (mapsetId: string, difficultyName: string | null | undefined, limit = 100): Promise<ScoreRecord[]> => {
  try {
    const db = await initDB();
    const scores = difficultyName
      ? await db.getAllFromIndex(STORES.SCORES, 'mapsetDifficulty', IDBKeyRange.only([mapsetId, difficultyName]))
      : await db.getAllFromIndex(STORES.SCORES, 'mapsetId', IDBKeyRange.only(mapsetId));
    // The index is in key order, so sort before limiting
    return scores.sort((a, b) => b.score - a.score).slice(0, limit).map(withCurrentAccuracy);
  } catch (error) {
    throw new Error(`Failed to get all scores for map: ${(error as Error).message}`);
  }
};

export const getScoreByReplayHash = async (replayHash: string): Promise<ScoreRecord | null> => {
  try {
    const db = await initDB();
    try {
      const matches = await db.getAllFromIndex(STORES.SCORES, 'replayHash', replayHash);
      return matches[0] ? withCurrentAccuracy(matches[0]) : null;
    } catch {
      // For installs from before the replayHash index existed
      const all = await db.getAll(STORES.SCORES);
      const found = all.find(s => s.replayHash === replayHash);
      return found ? withCurrentAccuracy(found) : null;
    }
  } catch (error) {
    throw new Error(`Failed to get score by replay hash: ${(error as Error).message}`);
  }
};

export const getScoreById = async (id: string): Promise<ScoreRecord | null> => {
  try {
    const db = await initDB();
    const score = await db.get(STORES.SCORES, id);
    return score ? withCurrentAccuracy(score) : null;
  } catch (error) {
    throw new Error(`Failed to get score by id: ${(error as Error).message}`);
  }
};

// A finished play, the way the score screen passes it over
interface GameResult {
  userId: string;
  username: string;
  mapsetId: string;
  difficultyName: string;
  scoringState: {
    score: number;
    accuracy: number;
    judgmentCounts: Partial<Judgments>;
    maxCombo: number;
    pp?: number;
  };
  inputs: StoredReplayInput[];
  metadata?: Partial<ReplayMetadata>;
}

export const saveGameResult = async (gameData: GameResult): Promise<{ scoreId: string; replayHash: string }> => {
  try {
    const { userId, username, mapsetId, difficultyName, scoringState, inputs, metadata = {} } = gameData;

    const timestamp = Date.now();
    // Hash the record WITHOUT the hash field
    const replayData = { userId, mapsetId, inputs, metadata: { timestamp, ...metadata } };
    const replayHash = await generateReplayHash(replayData);

    const scoreData: ScoreRecord = {
      id: `${userId}-${mapsetId}-${difficultyName}-${timestamp}`,
      userId,
      username,
      mapsetId,
      difficultyName,
      score: scoringState.score,
      accuracy: scoringState.accuracy,
      grade: calculateGrade(scoringState.accuracy, scoringState.judgmentCounts),
      date: timestamp,
      replayHash,
      maxCombo: scoringState.maxCombo,
      judgmentCounts: scoringState.judgmentCounts,
      mods: metadata.mods || [],
      // The unranked mods' values (custom rate/OD, placement seed). null if there aren't any
      modSettings: metadata.modSettings ?? null,
      pp: scoringState.pp || 0
    };

    return await saveScoreWithReplay(scoreData, { ...replayData, replayHash });
  } catch (error) {
    throw new Error(`Failed to save game result: ${(error as Error).message}`);
  }
};

