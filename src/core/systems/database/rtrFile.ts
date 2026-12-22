// An .rtr replay is flat JSON: { version, score, inputs, releaseOffset? }, recognised by its fields
// The score is required, and importing rebuilds the replay record from it

import { getReplay, saveScoreWithReplay, getScoreByReplayHash, getScoreById } from './localDatabase';
import { mapLoader } from '../maps/mapLoader';
import { normalizeMods } from '../../../../shared/scoring/odCalculations';
import { downloadFile } from '../../../lib/utils/downloadFile';
import { sanitizeFilename } from '../../../lib/utils/idGenerator';
import { queryClient } from '../../query/queryClient';
import { replayQuery } from '../../query/replays';
import type { ModRef } from '../../../../shared/types';
import type { ModSettings } from '../gameplay/gameplayConfig';
import type { ReplayMetadata, ReplayRecord, ScoreRecord, StoredReplayInput } from './localDatabase';

const RTR_VERSION = 1;

// An .rtr file
interface RtrEnvelope {
  version: typeof RTR_VERSION;
  score: ScoreRecord;
  inputs: StoredReplayInput[];
  releaseOffset?: number;
}

type RtrImportResult =
  | { status: 'imported' | 'duplicate' | 'map-missing'; mapsetId: string; difficultyName: string }
  | { status: 'invalid' };

// The fields an export reads from a local record or a board row
export interface ExportableScore {
  replayId?: string | null;
  id?: string;
  userId?: string;
  player?: string;
  username?: string;
  mapsetId: string;
  difficultyName: string;
  date?: number | string;
  rawScore?: number;
  score?: number | string;
  accuracy?: number;
  grade?: ScoreRecord['grade'];
  maxCombo?: number | null;
  judgmentCounts?: ScoreRecord['judgmentCounts'];
  mods?: ModRef[];
  pp?: number | null;
  modSettings?: ModSettings | null;
}

const slimInput = (input: StoredReplayInput): StoredReplayInput => ({
  key: input.key,
  type: input.type,
  timestamp: input.timestamp,
  ...(input.actualChar != null ? { actualChar: input.actualChar } : {})
});

const isValidInput = (input: Partial<StoredReplayInput> | null | undefined) =>
  input &&
  typeof input.key === 'string' && input.key.length > 0 &&
  typeof input.type === 'string' &&
  typeof input.timestamp === 'number' && Number.isFinite(input.timestamp) &&
  (input.actualChar == null || typeof input.actualChar === 'string');

// Only the fields something reads: timestamp for the database index, mods and modSettings,
// difficulty to stop forged imports, and releaseOffset for judging
const reconstructMetadata = (score: ScoreRecord, releaseOffset: unknown): ReplayMetadata => ({
  timestamp: toMs(score.date) || Date.now(),
  mods: normalizeMods(score.mods || []),
  ...(score.modSettings && typeof score.modSettings === 'object' ? { modSettings: score.modSettings } : {}),
  difficulty: score.difficultyName,
  ...(Number.isFinite(releaseOffset) ? { releaseOffset: releaseOffset as number } : {})
});

const toMs = (date: number | string | null | undefined): number | null => {
  if (typeof date === 'number') return date;
  const ms = new Date(date as string).getTime();
  return Number.isFinite(ms) ? ms : null;
};

const buildRtrFilename = (scoreRecord: ScoreRecord, songName: string | undefined): string => {
  const username = scoreRecord.username;
  if (username && songName) {
    const name = `${username} - ${songName} [${scoreRecord.difficultyName}]`;
    return sanitizeFilename(name, { replacement: '_', maxLength: Infinity }) + '.rtr';
  }
  return `replay-${scoreRecord.replayHash.slice(0, 12)}.rtr`;
};

// @throws if the replay can't be found locally or on the server
export const exportScoreAsRtr = async (
  score: ExportableScore, { map }: { map?: { songName?: string; title?: string; metadata?: { title?: string } } | null } = {}
): Promise<void> => {
  const replayHash = score.replayId;
  if (!replayHash) {
    throw new Error('Score has no replay');
  }

  let replayRecord: Pick<ReplayRecord, 'inputs' | 'metadata'> | null = await getReplay(replayHash).catch(() => null);
  if (!replayRecord) {
    const result = await queryClient.fetchQuery(replayQuery(replayHash)) as { replay?: { inputs?: unknown; metadata?: ReplayMetadata } } | null;
    const serverReplay = result?.replay;
    if (!serverReplay || !Array.isArray(serverReplay.inputs)) {
      throw new Error('Replay not found');
    }
    replayRecord = { inputs: serverReplay.inputs as StoredReplayInput[], metadata: serverReplay.metadata || {} as ReplayMetadata };
  }

  const songName = map?.songName || map?.title || map?.metadata?.title ||
    replayRecord.metadata?.songName;

  const userId = score.userId || 'guest';
  const mapsetId = score.mapsetId;
  const difficultyName = score.difficultyName;
  const date = toMs(score.date) || replayRecord.metadata?.timestamp || Date.now();

  const scoreRecord: ScoreRecord = {
    id: score.id || `${userId}-${mapsetId}-${difficultyName}-${date}`,
    userId,
    username: score.player || score.username || 'Unknown',
    mapsetId,
    difficultyName,
    score: typeof score.rawScore === 'number' ? score.rawScore : Number(score.score) || 0,
    accuracy: score.accuracy || 0,
    grade: score.grade || 'F',
    date,
    replayHash,
    maxCombo: score.maxCombo ?? null,
    judgmentCounts: score.judgmentCounts ?? null,
    mods: score.mods || [],
    pp: score.pp ?? null
  };
  // Only a play with unranked mods has these, and needs them to play back
  const modSettings = score.modSettings ?? replayRecord.metadata?.modSettings ?? null;
  if (modSettings) scoreRecord.modSettings = modSettings;

  const envelope: RtrEnvelope = {
    version: RTR_VERSION,
    score: scoreRecord,
    inputs: replayRecord.inputs.map(slimInput),
    ...(Number.isFinite(replayRecord.metadata?.releaseOffset)
      ? { releaseOffset: replayRecord.metadata.releaseOffset } : {})
  };

  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
  downloadFile(blob, buildRtrFilename(scoreRecord, songName));
};

// Expected failures come back as a status rather than a throw
export const importRtrFile = async (file: Blob): Promise<RtrImportResult> => {
  let envelope: Partial<RtrEnvelope> | null;
  try {
    envelope = JSON.parse(await file.text()) as Partial<RtrEnvelope> | null;
  } catch {
    return { status: 'invalid' };
  }

  if (
    !envelope ||
    envelope.version !== RTR_VERSION ||
    typeof envelope.score !== 'object' || !envelope.score ||
    !Array.isArray(envelope.inputs) || envelope.inputs.length === 0
  ) {
    return { status: 'invalid' };
  }

  const { score, inputs } = envelope as RtrEnvelope;
  if (
    typeof score.replayHash !== 'string' || !score.replayHash ||
    !score.mapsetId || !score.difficultyName ||
    !inputs.every(isValidInput)
  ) {
    return { status: 'invalid' };
  }

  // It's only playable if that exact difficulty is here
  await mapLoader.loadAllMaps();
  const map = mapLoader.getMap(score.mapsetId);
  const matchedDifficulty = map?.difficulties?.find(d => d.name === score.difficultyName);
  if (!map || !matchedDifficulty) {
    return { status: 'map-missing', mapsetId: score.mapsetId, difficultyName: score.difficultyName };
  }

  // The replayHash lookup is GLOBAL so a file can't dodge the duplicate check by lying about its map
  const existingReplay = await getReplay(score.replayHash).catch(() => null);
  const existingScoreRow = await getScoreByReplayHash(score.replayHash).catch(() => null);

  if (existingReplay && existingScoreRow) {
    return { status: 'duplicate', mapsetId: score.mapsetId, difficultyName: score.difficultyName };
  }

  // If the map doesn't match an existing record, the file is corrupt or forged
  if (existingReplay && (
    existingReplay.mapsetId !== score.mapsetId ||
    (existingReplay.metadata?.difficulty && existingReplay.metadata.difficulty !== score.difficultyName)
  )) {
    return { status: 'invalid' };
  }
  if (existingScoreRow && (
    existingScoreRow.mapsetId !== score.mapsetId ||
    existingScoreRow.difficultyName !== score.difficultyName
  )) {
    return { status: 'invalid' };
  }

  // Imports only add: never overwrite a stored replay, and reuse the existing score row so a
  // different file id doesn't add a second one
  const replayToWrite: ReplayRecord = existingReplay ?? {
    replayHash: score.replayHash,
    userId: score.userId || 'guest',
    mapsetId: score.mapsetId,
    inputs,
    metadata: reconstructMetadata(score, envelope.releaseOffset)
  };
  const scoreToWrite: ScoreRecord = existingScoreRow
    ?? { ...score, date: toMs(score.date) || replayToWrite.metadata.timestamp, isImported: true };

  // Don't overwrite an unrelated score record that just happens to have the same id
  if (!existingScoreRow) {
    const idOwner = await getScoreById(scoreToWrite.id).catch(() => null);
    if (idOwner && idOwner.replayHash !== score.replayHash) {
      return { status: 'invalid' };
    }
  }

  try {
    await saveScoreWithReplay(scoreToWrite, replayToWrite);
  } catch {
    // It promises never to throw
    return { status: 'invalid' };
  }

  return { status: 'imported', mapsetId: score.mapsetId, difficultyName: score.difficultyName };
};
