// Converts a parsed .rtm to and from its stored rows, working out ahead what screens read

import { sortDifficultiesByStarRating } from './mapSorting';
import { keyCountOf } from './keyMode';
import type { ParsedDifficulty, ParsedMap } from './rtmParser';
import type { MapMetaRecord, MapParts, StoredFile } from './mapDB';
import type { RtmMetaJson } from './rtmValidation';
import type { ArchiveFile } from './zipEntries';

// Display fields lifted into the meta row, the rest read only when played
const DIFFICULTY_META_FIELDS = [
  'diffId', 'name', 'filename',
  'overallDifficulty', 'overallDifficultyNC', 'overallDifficultyHT',
  'starRating', 'starRatingNC', 'starRatingHT',
  'isServerCalculated', 'starRatingVersion',
  // Used for the Taps/Holds line, the length display and sorting by length
  'stats',
  // A difficulty's own files, since song select picks music and art before any difficulty loads
  'audioFile', 'previewTime', 'bgFile', 'videoFile', 'videoStartTime'
] as const satisfies readonly (keyof ParsedDifficulty)[];

const DIFFICULTY_DATA_FIELDS = [
  'notes', 'typingSections', 'bursts',
  'customKeysEnabled', 'numberRowEnabled', 'spacebarEnabled',
  'layersEnabled', 'layers', 'bookmarks',
  // The timing of a difficulty's own song, missing when it plays the mapset's
  'timingPoints', 'bpm', 'offset'
] as const satisfies readonly (keyof ParsedDifficulty)[];

// A difficulty as the meta row holds it, gaining onlineDiffId on download or status sync
export type DifficultyMeta = Pick<ParsedDifficulty, typeof DIFFICULTY_META_FIELDS[number]> & {
  keyCount: number;
  onlineDiffId?: string;
};

// A difficulty's data row: what only gets read when it's played or edited
export type DifficultyData = Pick<ParsedDifficulty, typeof DIFFICULTY_DATA_FIELDS[number]>;

// A playable difficulty: its display fields with its data row laid over them
export type LoadedDifficulty<D = DifficultyMeta> = D & DifficultyData;

// The library's in-memory map, built from a meta row
export type LibraryMap = Omit<MapMetaRecord, 'rawMeta'> & {
  metadata: RtmMetaJson;
  backgroundFiles: { filename: string }[];
};

const pick = <T extends object, K extends keyof T>(source: T, fields: readonly K[]): Pick<T, K> => {
  const out = {} as Pick<T, K>;
  for (const field of fields) out[field] = source[field];
  return out;
};

// meta.json only has `duration` for maps the server packaged, so we work it out from the notes
function resolveDuration(parsed: ParsedMap): number {
  if (parsed.duration > 0) return parsed.duration;
  let last = 0;
  for (const diff of parsed.difficulties || []) {
    for (const note of diff.notes || []) {
      const end = note.endTime ?? note.startTime ?? 0;
      if (end > last) last = end;
    }
  }
  return last;
}

// Splits a parsed .rtm into stored rows; `key` is NOT always the mapsetId
export function partsFromParsed(
  parsed: ParsedMap, { key, overrides = {} }: { key: string; overrides?: Partial<MapMetaRecord> }
): MapParts {
  const difficulties = [...(parsed.difficulties || [])];
  sortDifficultiesByStarRating(difficulties);

  const meta: MapMetaRecord = {
    key,
    mapsetId: parsed.mapsetId,
    songName: parsed.songName,
    artistName: parsed.artistName,
    mapper: parsed.mapper,
    description: parsed.description,
    tags: parsed.tags,
    language: parsed.language,
    explicit: parsed.explicit,
    bpm: parsed.bpm,
    duration: resolveDuration(parsed),
    previewTime: parsed.previewTime,
    offset: parsed.offset,
    timingPoints: parsed.timingPoints,
    hasVideo: !!parsed.videoFile,
    videoFilename: parsed.videoFile?.filename || null,
    videoStartTime: parsed.videoStartTime,
    hasCustomHitsounds: !!parsed.hitsoundsData,
    audioFilename: parsed.audioFile?.name || null,
    backgroundFilenames: (parsed.backgroundFiles || []).map(bg => bg.filename),
    // meta.json exactly as it was, for the .rtm rebuild and anything that reads `map.metadata.*`
    rawMeta: parsed.metadata,
    // keyCount is the 30K/40K label song select draws, so it doesn't have to read the data row
    difficulties: difficulties.map(diff => ({ ...pick(diff, DIFFICULTY_META_FIELDS), keyCount: keyCountOf(diff) })),
    ...overrides
  };

  // One audio row per mapset with every distinct difficulty song too, and the same for video
  const extra = new Map<string, ArchiveFile>();
  const extraVideos = new Map<string, ArchiveFile>();
  for (const diff of difficulties) {
    if (diff.audioFile && diff.audioData) extra.set(diff.audioFile, diff.audioData);
    if (diff.videoFile && diff.videoData) extraVideos.set(diff.videoFile, diff.videoData);
  }
  const asEntries = (map: Map<string, ArchiveFile>): StoredFile[] => [...map].map(([filename, blob]) => ({ filename, blob }));

  return {
    meta,
    audio: parsed.audioFile
      ? {
          filename: parsed.audioFile.name || 'audio.mp3',
          blob: parsed.audioFile,
          extra: asEntries(extra)
        }
      : null,
    backgrounds: (parsed.backgroundFiles || [])
      .filter(bg => bg.file)
      .map(bg => ({ filename: bg.filename, blob: bg.file })),
    difficulties: difficulties.map(diff => ({
      diffId: diff.diffId,
      json: pick(diff, DIFFICULTY_DATA_FIELDS)
    })),
    // Kept even when there's no mapset video, if a difficulty brings its own
    video: parsed.videoFile?.file || extraVideos.size
      ? {
          filename: parsed.videoFile?.filename ?? null,
          blob: parsed.videoFile?.file ?? null,
          videoStartTime: parsed.videoStartTime,
          extra: asEntries(extraVideos)
        }
      : null,
    hitsounds: parsed.hitsoundsData
      ? [...parsed.hitsoundsData.entries()].map(([filename, arrayBuffer]) => ({
          filename,
          blob: new Blob([arrayBuffer])
        }))
      : []
  };
}

// The in-memory map from one meta row, with no blobs or URLs since assets load on demand
export function mapFromMeta(meta: MapMetaRecord): LibraryMap {
  const { rawMeta, ...rest } = meta;
  // The order is WORKED OUT here, never trusted from storage (what ends up on disk can be alphabetical)
  const difficulties = (meta.difficulties || []).map(diff => ({ ...diff }));
  sortDifficultiesByStarRating(difficulties);
  return {
    ...rest,
    metadata: rawMeta,
    // The blobs live in mapImages and get loaded for each card that's on screen
    backgroundFiles: (meta.backgroundFilenames || []).map(filename => ({ filename })),
    difficulties
  };
}
