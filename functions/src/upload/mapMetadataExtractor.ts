// Reads basic .rtm metadata
// Star ratings and modded OD come later, in submitMap, after the notes are validated
import JSZip from 'jszip';
import { validateZipSafety } from "../../../shared/zipValidator";
import { assertTrueSizes } from "./zipTrueSizes";
import { ownFile, backgroundFor } from "../../../shared/difficultyFiles";
import { normalizePreviewTime, objectsIn, setRawIndex, type FileObject, type RawNote } from "./rtmShared";
import { isPointNote } from '../../../shared/noteKinds';
import { getMimeType } from "../../../shared/mimeTypes";

const LEGACY_TAP_TYPES = new Set<unknown>(['click', 'circle']);

// meta.json as the client writes it, though an upload's fields could hold anything
interface RawMeta {
  songName?: string;
  artistName?: string;
  description?: string;
  tags?: string;
  language?: string;
  explicit?: boolean;
  bpm?: number;
  offset?: number;
  previewTime?: unknown;
  audioFile?: string;
  videoFile?: string;
  backgroundFiles?: string[];
  hasCustomHitsounds?: boolean;
  difficulties?: { filename: string }[];
}

// A difficulty file (<diffId>.rtm.json) the way the client writes it
interface RawDifficultyFile {
  diffId?: unknown;
  name?: string;
  overallDifficulty?: number;
  notes?: unknown;
  typingSections?: unknown;
  audioFile?: unknown;
  videoFile?: unknown;
  bgFile?: string;
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

// The fields the server's validation needs from a note
export type MinimalNote = RawNote & { type: string };

export interface ExtractedDifficulty {
  diffId: unknown;
  name: string | undefined;
  overallDifficulty: number;
  notes: MinimalNote[];
  typingSections: FileObject[];
  customKeysEnabled: boolean;
  numberRowEnabled: boolean;
  spacebarEnabled: boolean;
  filename: string;
  backgroundFile: string | null;
}

export interface BackgroundBlob {
  filename: string;
  blob: Blob;
}

export interface ExtractedMetadata {
  songName: string | undefined;
  artistName: string | undefined;
  description: string;
  tags: string;
  language: string;
  explicit: boolean;
  bpm: number | undefined;
  offset: number | undefined;
  previewTime: number;
  difficulties: ExtractedDifficulty[];
  hasVideo: boolean;
  hasCustomHitsounds: boolean;
  multipleMedia: boolean;
  missingAudio: { difficulty: string | undefined; audioFile: string }[];
}

async function extractMapMetadata(rtmArrayBuffer: ArrayBuffer, options: { zip?: JSZip } = {}) {
  // The upload passes in the zip it already loaded
  const zip = options.zip || await JSZip.loadAsync(rtmArrayBuffer, {
    checkCRC32: false
  });

  // Check for zip bombs before extracting anything
  validateZipSafety(zip);
  assertTrueSizes(zip);

  // The editor writes every file at the top of the zip, and the stored file is rebuilt that way
  const metaEntry = zip.file('meta.json');
  if (!metaEntry) {
    throw new Error('meta.json not found at the top of the .rtm file');
  }

  const metaContent = await metaEntry.async('text');
  const metadata = JSON.parse(metaContent) as RawMeta;

  // Count audio by zip entry, so a difficulty naming the mapset's file again counts once
  const audioEntries = new Set<string>();
  const missingAudio: { difficulty: string | undefined; audioFile: string }[] = [];
  // The client skips a named video missing from the archive, so we don't count it
  const videoEntries = new Set<string>();
  const addVideo = (name: string | null) => {
    if (!name) return;
    const entry = zip.file(name);
    if (entry) videoEntries.add(entry.name);
  };
  addVideo(ownFile(metadata.videoFile, undefined));

  let audioBlob: Blob | null = null;
  if (metadata.audioFile) {
    const audioEntry = zip.file(metadata.audioFile);
    audioEntries.add(audioEntry ? audioEntry.name : metadata.audioFile);
    if (audioEntry) {
      const audioBuffer = await audioEntry.async('arraybuffer');
      audioBlob = new Blob([audioBuffer], { type: getMimeType(metadata.audioFile) });
    }
  }

  const backgroundBlobs: BackgroundBlob[] = [];
  if (metadata.backgroundFiles && metadata.backgroundFiles.length > 0) {
    for (const filename of metadata.backgroundFiles) {
      const bgEntry = zip.file(filename);
      if (bgEntry) {
        const bgBuffer = await bgEntry.async('arraybuffer');
        const bgBlob = new Blob([bgBuffer], { type: getMimeType(filename) });
        backgroundBlobs.push({
          filename,
          blob: bgBlob
        });
      }
    }
  }

  const processedDifficulties: ExtractedDifficulty[] = [];
  for (const diff of metadata.difficulties || []) {
    const diffEntry = zip.file(diff.filename);

    if (diffEntry) {
      const diffContent = await diffEntry.async('text');
      const diffData = JSON.parse(diffContent) as RawDifficultyFile;

      // A difficulty's own song missing from the archive is an error, not a fallback
      const ownAudio = ownFile(diffData.audioFile, metadata.audioFile);
      if (ownAudio) {
        const ownAudioEntry = zip.file(ownAudio);
        if (ownAudioEntry) audioEntries.add(ownAudioEntry.name);
        else missingAudio.push({ difficulty: diffData.name, audioFile: ownAudio });
      }
      addVideo(ownFile(diffData.videoFile, metadata.videoFile));
      const backgroundFile = backgroundFor(diffData.bgFile, backgroundBlobs.map((bg) => bg.filename));

      // Non-objects are dropped here and in the stored-file rebuild alike, so note indices match
      const actualNotes = objectsIn(diffData.notes) as RawNote[];
      const typingSections = objectsIn(diffData.typingSections);

      const baseOD = diffData.overallDifficulty ?? 5;

      const minimalNotes = actualNotes.map((note, i) => setRawIndex(minimalNote(note), i));

      processedDifficulties.push({
        diffId: diffData.diffId,
        name: diffData.name,
        overallDifficulty: baseOD,
        notes: minimalNotes,
        typingSections,
        // For the status
        customKeysEnabled: diffData.customKeysEnabled || false,
        numberRowEnabled: diffData.numberRowEnabled || false,
        spacebarEnabled: diffData.spacebarEnabled || false,
        filename: diff.filename,
        backgroundFile
      });
    }
  }

  const lightweightMetadata: ExtractedMetadata = {
    songName: metadata.songName,
    artistName: metadata.artistName,
    description: metadata.description || '',
    tags: metadata.tags || '',
    language: metadata.language || 'instrumental',
    explicit: metadata.explicit || false,
    bpm: metadata.bpm,
    offset: metadata.offset,
    previewTime: normalizePreviewTime(metadata.previewTime),
    difficulties: processedDifficulties,
    hasVideo: !!metadata.videoFile || videoEntries.size > 0,
    hasCustomHitsounds: !!metadata.hasCustomHitsounds,
    // More than one distinct song or video keeps the mapset out of ranked
    multipleMedia: audioEntries.size > 1 || videoEntries.size > 1,
    missingAudio,
  };

  return {
    metadata: lightweightMetadata, audioBlob, backgroundBlobs,
    rtmSize: rtmArrayBuffer.byteLength
  };
}

// The fields the server's validation needs from a note
function minimalNote(note: RawNote): MinimalNote {
  const minimal = minimalNoteFields(note);
  if (note.block !== undefined) minimal.block = note.block;
  return minimal;
}

function minimalNoteFields(note: RawNote): MinimalNote {
  // Bursts come first, before anything with an end gets read as a hold
  if (note.type === 'burst') {
    const { key, keys, startTime, endTime, count } = note;
    return { key, keys, startTime, endTime, count, type: 'burst' };
  }
  if (note.type === 'hold' || note.type === 'slider' || note.endTime) {
    const minimal: MinimalNote = {
      key: note.key,
      startTime: note.startTime || note.time || 0,
      endTime: note.endTime || note.startTime || note.time || 0,
      type: 'hold'
    };
    if (note.catchStart) minimal.catchStart = true;
    if (note.catchEnd) minimal.catchEnd = true;
    return minimal;
  }
  const time = note.time || note.startTime || 0;
  if (isPointNote(note)) return { key: note.key, time, type: note.type! };
  // In an old file, a note with no type or the old name for a point note is a tap
  if (note.type === undefined || LEGACY_TAP_TYPES.has(note.type)) return { key: note.key, time, type: 'tap' };
  // Any other type is kept so validateNotes drops it, because a new kind must never read as a tap
  return { key: note.key, time, type: String(note.type) };
}

export { extractMapMetadata };