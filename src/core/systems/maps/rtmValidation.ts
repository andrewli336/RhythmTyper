// The required fields of a .rtm's meta.json and difficulty files, filling in missing optional lists

import type { FileNote, TypingSection } from '../../../../shared/types';
import type { Bookmark, Layer, NoteHitsound, TimingPoint } from '../../../types/notes';
import type { DifficultyRatings } from './difficultyRatings';

// A timing point as a file stores it, with `time` in seconds
// Old files keep the grid origin in `offset`, in ms, instead
export type FileTimingPoint = Omit<TimingPoint, 'time'> & { time?: number };

// A note as a difficulty file stores it (ms), where `layer` is only for mapping
export type RtmFileNote = FileNote & {
  id?: string;
  hitsound?: NoteHitsound | null;
  layer?: string;
};

// A typing section the way a difficulty file stores it (ms)
export type RtmFileTypingSection = Partial<TypingSection> & {
  id?: string;
  layer?: string;
};

// One difficulty entry in meta.json: which file it's in
export interface RtmMetaDifficulty {
  diffId: string;
  name: string;
  filename: string;
}

// meta.json as validateMetadata leaves it, in ms except timing points (seconds)
export interface RtmMetaJson {
  mapsetId: string;
  songName: string;
  artistName: string;
  mapper?: string;
  // The old name for `mapper`
  creatorName?: string;
  description?: string;
  tags?: string;
  language?: string;
  explicit?: boolean;
  audioFile: string;
  backgroundFiles: string[];
  videoFile?: string | null;
  videoStartTime?: number;
  timingPoints?: FileTimingPoint[];
  bpm?: number;
  offset?: number;
  // -1 or missing means "not set", but old files can have anything here
  previewTime?: number | null;
  // Only on maps the server packaged
  duration?: number;
  difficulties: RtmMetaDifficulty[];
  hasCustomHitsounds?: boolean;
  // Old files: custom keys per mapset, from before they moved into each difficulty file
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

// A difficulty file the way validateDifficultyData leaves it (ms)
export interface RtmDifficultyJson extends DifficultyRatings {
  mapsetId: string;
  diffId: string;
  name: string;
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
  layersEnabled?: boolean;
  layers?: Layer[];
  bookmarks?: Bookmark[];
  bgFile?: string | null;
  // Its own song and that song's timing (missing when it plays the mapset's)
  audioFile?: string;
  timingPoints?: FileTimingPoint[];
  bpm?: number;
  offset?: number;
  previewTime?: number | null;
  videoFile?: string;
  videoStartTime?: number;
  notes: RtmFileNote[];
  typingSections: RtmFileTypingSection[];
}

export function validateMetadata(metadata: unknown): asserts metadata is RtmMetaJson {
  const fields = metadata as Record<string, unknown>;
  const required = ['mapsetId', 'songName', 'artistName', 'audioFile', 'difficulties'];
  for (const field of required) {
    if (!fields[field]) {
      throw new Error(`Missing required field in meta.json: ${field}`);
    }
  }

  if (!Array.isArray(fields.difficulties) || fields.difficulties.length === 0) {
    throw new Error('meta.json must contain at least one difficulty');
  }

  if (!Array.isArray(fields.backgroundFiles)) {
    fields.backgroundFiles = [];
  }
}

export function validateDifficultyData(diffData: unknown): asserts diffData is RtmDifficultyJson {
  const fields = diffData as Record<string, unknown>;
  const required = ['mapsetId', 'diffId', 'name'];
  for (const field of required) {
    if (!fields[field]) {
      throw new Error('Missing required field in difficulty file: ' + field);
    }
  }

  if (!Array.isArray(fields.notes)) {
    fields.notes = [];
  }

  if (!Array.isArray(fields.typingSections)) {
    fields.typingSections = [];
  }
}
