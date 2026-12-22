// Which song, background and video a difficulty uses: its own, else the mapset's
// The rules are shared with the upload
// A difficulty with its own song never falls back to the mapset's video

import * as SharedDifficultyFiles from '../../../../shared/difficultyFiles';
import type { FileTimingPoint } from './rtmValidation';
const { ownFile, backgroundFor } = SharedDifficultyFiles;

// The parts of a map these read: a library map (mapParts.mapFromMeta), or a copy of one
export interface MapFilesSource {
  audioFilename?: string | null;
  previewTime?: number | null;
  metadata?: { previewTime?: number | null } | null;
  timingPoints?: FileTimingPoint[] | null;
  offset?: number;
  bpm?: number;
  backgroundFiles?: readonly { filename: string }[];
  videoFilename?: string | null;
  videoStartTime?: number;
}

// The parts of a difficulty these read: its own files, and its own song's timing
export interface DifficultyFilesSource {
  name?: string;
  audioFile?: string;
  previewTime?: number | null;
  timingPoints?: FileTimingPoint[] | null;
  offset?: number;
  bpm?: number;
  bgFile?: string | null;
  videoFile?: string;
  videoStartTime?: number;
}

type MapArg = MapFilesSource | null | undefined;
type DifficultyArg = DifficultyFilesSource | null | undefined;

// The difficulty's own audio filename, or null when it plays the mapset's
export function ownAudioFile(map: MapArg, difficulty: DifficultyArg): string | null {
  return ownFile(difficulty?.audioFile, map?.audioFilename);
}

export function audioFilenameFor(map: MapArg, difficulty: DifficultyArg): string | null {
  return ownAudioFile(map, difficulty) || map?.audioFilename || null;
}

// The preview point (ms, -1 means "not set") for the song a difficulty plays
export function previewTimeFor(map: MapArg, difficulty?: DifficultyArg): number | null | undefined {
  if (ownAudioFile(map, difficulty)) return difficulty!.previewTime ?? -1;
  return map?.previewTime ?? map?.metadata?.previewTime;
}

// Not normalised, so callers with old objects run normalizeTimingPoints on it
export function timingPointsFor(map: MapArg, difficulty: DifficultyArg): FileTimingPoint[] {
  const own = ownAudioFile(map, difficulty);
  const source = own ? difficulty : map;
  if (Array.isArray(source?.timingPoints) && source.timingPoints.length > 0) {
    return source.timingPoints;
  }
  return [{ offset: source?.offset || 0, bpm: source?.bpm || 120, timeSignature: [4, 4] }];
}

export function backgroundFilenameFor(map: MapArg, difficulty: DifficultyArg): string | null {
  return backgroundFor(difficulty?.bgFile, (map?.backgroundFiles || []).map(bg => bg.filename));
}

// The video a difficulty shows: its file and its start (ms)
interface ShownVideo {
  filename: string | null;
  startTime: number;
}

// null when it has its own song but no video of its own
export function videoFor(map: MapArg, difficulty: DifficultyArg): ShownVideo | null {
  const own = ownFile(difficulty?.videoFile, map?.videoFilename);
  if (own) return { filename: own, startTime: difficulty!.videoStartTime || 0 };
  if (ownAudioFile(map, difficulty)) return null;
  return { filename: map?.videoFilename ?? null, startTime: map?.videoStartTime || 0 };
}
