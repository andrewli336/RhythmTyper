// Pure helper functions for uploading a map (submitMap.ts)
import JSZip from 'jszip';
import { VALID_LANGUAGES } from '../../../shared/languages';
import { CORE_KEY_SET, NUMBER_ROW_KEY_LIST } from '../../../shared/keys';
import { filterToASCII } from '../../../shared/text';
import { strayBlockNotes, bridgeFixes } from '../../../shared/blocks';
import { isKnownType, customFeatures } from '../../../shared/noteKinds';
import { burstKeys, isBurst, normalizeBurst } from '../../../shared/bursts';
import { normalizePreviewTime as sharedNormalizePreviewTime } from '../../../shared/mapMeta';
import type { BlockId } from '../../../shared/types';

// An object from an uploaded file, with none of its fields checked yet
export type FileObject = Record<string, unknown>;

// A note as uploaded, before validation, with any type name, old ones too, and times in ms
export interface RawNote {
  key?: string;
  type?: string;
  time?: number;
  startTime?: number;
  endTime?: number;
  keys?: string[];
  count?: number;
  catchStart?: boolean;
  catchEnd?: boolean;
  block?: BlockId;
  bridges?: string[];
  // Its position among the objects in the file's notes
  rawIndex?: number;
}

// A typing section that validateTypingSections kept: its own fields, with the bounds checked
export type ValidTypingSection = FileObject & { text: string; startTime: number; endTime: number };

// The custom key flags, which come from a difficulty's notes (autoDetectCustomKeyFlags)
interface KeyFlagged {
  notes?: RawNote[] | null;
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

// What we write into each difficulty file when rebuilding the stored file
interface SortedDifficulty {
  diffId: unknown;
  name?: string;
  starRating: number;
  starRatingNC: number;
  starRatingHT: number;
  filename?: string;
  keptNotes?: RawNote[];
  typingSections?: ValidTypingSection[];
  overallDifficulty?: number;
}

const VALIDATION_LIMITS = {
  MAX_BPM: 1000,
  MIN_BPM: 1,
  MAX_OFFSET: 10000,
  MIN_OFFSET: -10000,
  MAX_DURATION: 3600,           // One hour, in seconds
  MAX_TYPING_SECTIONS_PER_DIFFICULTY: 1000,
  MAX_DIFFICULTIES: 100,
  MAX_STRING_LENGTH: 1000
};
const MAX_TIME_MS = VALIDATION_LIMITS.MAX_DURATION * 1000;

// Only the bounds are checked, never the order, because negative-length sections
// are a mapper gimmick the client plays
function validateTypingSections(sections: unknown): ValidTypingSection[] {
  return objectsIn(sections)
    .map((section): ValidTypingSection => ({
      ...section,
      text: filterToASCII(section.text),
      startTime: Number.isFinite(section.startTime) ? section.startTime as number : 0,
      endTime: Number.isFinite(section.endTime) ? section.endTime as number : 0
    }))
    .filter(section =>
      section.text &&
      section.startTime >= 0 &&
      section.endTime >= 0 &&
      section.startTime <= MAX_TIME_MS &&
      section.endTime <= MAX_TIME_MS
    )
    .slice(0, VALIDATION_LIMITS.MAX_TYPING_SECTIONS_PER_DIFFICULTY);
}

// The extractor and the stored-file rebuild both count notes through this, so indexes agree
function objectsIn(list: unknown): FileObject[] {
  return Array.isArray(list) ? (list as unknown[]).filter((n): n is FileObject => !!n && typeof n === 'object') : [];
}

// rawIndex lets the rebuild keep exactly the notes validation kept
// It's hidden from enumeration so it never gets stored in the database
function setRawIndex<T extends object>(note: T, index: number): T & { rawIndex?: number } {
  Object.defineProperty(note, 'rawIndex', { value: index, enumerable: false });
  return note;
}

// Drops out-of-range notes, backwards holds and duplicates
// There's no note cap, because the 50MB zip limit is the real one
function validateNotes<T extends RawNote>(notes: T[] | null | undefined): T[] {
  if (!Array.isArray(notes)) return [];

  const seen = new Set<string>();
  const kept = notes
    .filter(note => {
      const time = note.startTime ?? note.time ?? 0;
      const endTime = note.endTime ?? time;
      if (!Number.isFinite(time) || time < 0 || time > MAX_TIME_MS || endTime > MAX_TIME_MS) {
        return false;
      }
      if (note.type === 'hold' && !(Number.isFinite(endTime) && endTime >= time)) return false;
      // A note kind the game doesn't know isn't a note (shared/noteKinds.ts)
      if (!isKnownType(note.type)) return false;
      // A burst needs keys and a length, and is normalized in place
      if (isBurst(note)) {
        const burst = normalizeBurst(note);
        if (!burst) return false;
        Object.assign(note, { key: burst.key, keys: burst.keys, count: burst.count });
      }
      // Deduplicate by key + time + type, as gameplay's NoteStateManager does
      const noteId = note.type === 'hold' || isBurst(note)
        ? `${note.key}_${time}_${endTime}_${note.type}`
        : `${note.key}_${time}_${note.type || 'tap'}`;
      if (seen.has(noteId)) return false;
      seen.add(noteId);
      return true;
    });
  // Done last, since dropping a note can leave a block with one note in it
  // Done in place, since a copy would lose rawIndex
  for (const note of strayBlockNotes(kept, 1000)) delete note.block;
  return kept;
}

// Written into the stored .rtm too, because the client judges with the file's OD
function normalizeOD(value: unknown): number {
  const od = Number(value ?? 5);
  return Number.isFinite(od) ? Math.max(0, Math.min(9, od)) : 5;
}

// Overrides the client's custom key flags with the editor's check on the notes themselves
function autoDetectCustomKeyFlags(difficulties: KeyFlagged[]): void {
  for (const diff of difficulties) {
    const features = customFeatures(diff.notes || []);
    diff.numberRowEnabled = features.numberRow;
    diff.spacebarEnabled = features.spacebar;
    diff.customKeysEnabled = features.customKeys;
  }
}

function validateNoteKeys(difficulties: KeyFlagged[]): void {
  for (const diff of difficulties) {
    const allowed = new Set<unknown>(CORE_KEY_SET);
    if (diff.customKeysEnabled && diff.numberRowEnabled) {
      for (const k of NUMBER_ROW_KEY_LIST) allowed.add(k);
    }
    if (diff.customKeysEnabled && diff.spacebarEnabled) allowed.add(' ');
    diff.notes = (diff.notes || []).filter(n => {
      if (!isBurst(n)) return !n.key || allowed.has(n.key);
      // A burst loses disallowed keys (read the way the client does), and is dropped if none are left
      const keys = burstKeys(n).filter(k => allowed.has(k));
      if (keys.length === 0) return false;
      n.keys = keys;
      n.key = keys[0];
      return true;
    });
  }
}

function sanitizeMapText<T extends string | null | undefined>(text: T, maxLength?: number): T extends string ? string : T;
function sanitizeMapText(raw: string | null | undefined, maxLength = VALIDATION_LIMITS.MAX_STRING_LENGTH): string | null | undefined {
  if (!raw) return raw;

  // eslint-disable-next-line no-control-regex -- stripping control characters is the whole point
  let text = String(raw).replace(/\0/g, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  text = text.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  text = text.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  text = text.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');

  text = text.replace(/javascript:/gi, '');
  text = text.replace(/on\w+\s*=/gi, '');

  // Only remove real HTML tags, so text like <3 and >> stays
  if (/<[a-zA-Z/][^>]*>/.test(text)) {
    text = text.replace(/<[^>]*>/g, '');
  }

  return text.trim().slice(0, maxLength);
}

// The stored .rtm's allowed fields (the same list as the client's exportUtils.ts)
function pick(obj: unknown, keys: readonly string[]): FileObject {
  const out: FileObject = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = (obj as FileObject)[k];
  }
  return out;
}

const NOTE_KEYS = ['key', 'time', 'startTime', 'endTime', 'type', 'hitsound', 'layer', 'catchStart', 'catchEnd', 'block', 'bridges', 'keys', 'count'];
const TYPING_SECTION_KEYS = ['startTime', 'endTime', 'text', 'layer'];
const LAYER_KEYS = ['id', 'name'];
const BOOKMARK_KEYS = ['id', 'time', 'name'];
const TIMING_POINT_KEYS = ['id', 'time', 'bpm', 'timeSignature', 'offset'];
const META_KEYS = [
  'mapsetId', 'songName', 'artistName', 'mapper', 'description', 'tags',
  'language', 'explicit', 'audioFile', 'backgroundFiles', 'videoFile', 'videoStartTime',
  'timingPoints', 'bpm', 'offset', 'previewTime', 'difficulties', 'hasCustomHitsounds', 'duration',
];
const DIFFICULTY_KEYS = [
  'mapsetId', 'diffId', 'name', 'overallDifficulty',
  'customKeysEnabled', 'numberRowEnabled', 'spacebarEnabled',
  'layersEnabled', 'layers', 'bookmarks', 'bgFile', 'notes', 'typingSections',
  // A difficulty's own song or video brings its own timing, preview point or video offset
  'audioFile', 'timingPoints', 'bpm', 'offset', 'previewTime', 'videoFile', 'videoStartTime',
  // Worked out by the server
  'starRating', 'starRatingNC', 'starRatingHT', 'starRatingVersion',
  'isServerCalculated', 'overallDifficultyNC', 'overallDifficultyHT',
];

function pickWithLists(obj: unknown, keys: readonly string[], lists: Record<string, readonly string[]>): FileObject {
  const out = pick(obj, keys);
  for (const [field, itemKeys] of Object.entries(lists)) {
    const list = out[field];
    if (Array.isArray(list)) out[field] = list.map((item: unknown) => pick(item, itemKeys));
  }
  return out;
}

const sanitizeMetaJson = (meta: unknown): FileObject => pickWithLists(meta, META_KEYS, { timingPoints: TIMING_POINT_KEYS });

function sanitizeDifficultyJson(diff: unknown): FileObject {
  const out = pickWithLists(diff, DIFFICULTY_KEYS, {
    notes: NOTE_KEYS, typingSections: TYPING_SECTION_KEYS, layers: LAYER_KEYS,
    bookmarks: BOOKMARK_KEYS, timingPoints: TIMING_POINT_KEYS,
  });
  if ('previewTime' in out) out.previewTime = normalizePreviewTime(out.previewTime);
  for (const key of ['audioFile', 'bgFile', 'videoFile']) {
    if (key in out && (typeof out[key] !== 'string' || !out[key])) delete out[key];
  }
  if ('videoStartTime' in out) out.videoStartTime = Number(out.videoStartTime) || 0;
  return out;
}

async function rebuildRtmWithSortedDifficulties(
  originalRtmBuffer: ArrayBuffer, sortedDifficulties: SortedDifficulty[], mapperName: string,
  options: { zip?: JSZip } = {},
): Promise<ArrayBuffer> {
  try {
    const originalZip = options.zip || await JSZip.loadAsync(originalRtmBuffer);

    const newZip = new JSZip();
    const filenameOf = (diff: SortedDifficulty) => diff.filename || `${diff.diffId}.rtm.json`;

    const metaFile = originalZip.file('meta.json');
    // The uploaded file's meta.json, read the way the client writes it
    const newMeta = (metaFile ? JSON.parse(await metaFile.async('text')) : {}) as FileObject & {
      difficulties?: { filename?: unknown }[]; mapper?: string;
    };
    const difficultyFilenames = new Set<unknown>();
    if (newMeta.difficulties) newMeta.difficulties.forEach(d => difficultyFilenames.add(d.filename));

    for (const [path, file] of Object.entries(originalZip.files)) {
      if (!file.dir && path !== 'meta.json' && !difficultyFilenames.has(path)) {
        newZip.file(path, await file.async('arraybuffer'));
      }
    }

    newMeta.difficulties = sortedDifficulties.map((diff) => ({
      diffId: diff.diffId,
      name: diff.name,
      filename: filenameOf(diff)
    }));

    // Always the uploader's username, so nobody can spoof it
    newMeta.mapper = mapperName;

    newZip.file('meta.json', JSON.stringify(sanitizeMetaJson(newMeta), null, 2));

    for (const diff of sortedDifficulties) {
      const filename = filenameOf(diff);
      const originalDiffFile = originalZip.file(filename);
      if (originalDiffFile) {
        const diffData = JSON.parse(await originalDiffFile.async('text')) as FileObject;

        // The client submits scores under the name it reads here, so it has to match Postgres
        if (diff.name !== undefined) diffData.name = diff.name;

        diffData.starRating = diff.starRating;
        diffData.starRatingNC = diff.starRatingNC;
        diffData.starRatingHT = diff.starRatingHT;

        // The difficulty the server validated
        if (diff.keptNotes) {
          // Notes are stored under the type validation gave them, so the client judges
          // an old or renamed type the way the server counts it
          const notes = objectsIn(diffData.notes);
          const keptNotes = diff.keptNotes.map(kept => ({
            ...notes[kept.rawIndex!],
            type: kept.type,
            ...(isBurst(kept) && { key: kept.key, keys: kept.keys, count: kept.count }),
          }) as FileObject & RawNote);
          // Only the blocks validation kept, because the client counts judgments by them
          diffData.notes = keptNotes;
          for (const note of strayBlockNotes(keptNotes, 1000)) delete note.block;
          // And only bridges between their members, which are only drawn, never judged
          for (const [note, bridges] of bridgeFixes(keptNotes, 1000)) {
            if (bridges) note.bridges = bridges;
            else delete note.bridges;
          }
        }
        if (diff.typingSections) diffData.typingSections = diff.typingSections;
        if (diff.overallDifficulty !== undefined) diffData.overallDifficulty = diff.overallDifficulty;

        newZip.file(filename, JSON.stringify(sanitizeDifficultyJson(diffData), null, 2));
      }
    }

    return await newZip.generateAsync({
      type: 'arraybuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });
  } catch (error) {
    // Never fall back to the uploaded bytes, which could hold a fake mapper name,
    // unknown fields or notes validation dropped
    throw new Error(`Failed to rebuild map file: ${(error as Error).message}`);
  }
}

// No upper bound, because the server knows the difficulty's length but not the song's
function normalizePreviewTime(value: unknown): number {
  return Math.max(-1, sharedNormalizePreviewTime(value));
}

export {
  VALID_LANGUAGES, VALIDATION_LIMITS,
  validateTypingSections, validateNotes, objectsIn, setRawIndex, normalizeOD,
  autoDetectCustomKeyFlags, validateNoteKeys,
  sanitizeMapText,
  rebuildRtmWithSortedDifficulties,
  normalizePreviewTime,
};
