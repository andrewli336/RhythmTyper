// Imports an .osz's audio, background, video and uninherited timing points, nothing else
import { validateZipSafety } from '../../../../shared/zipValidator';
import { normalizePreviewTime } from './timingUtils';
import { findFileIgnoreCase, createFileFromZipEntry, isUnsupportedVideo } from './zipEntries';
import type JSZip from 'jszip';
import type { TimingPoint } from '../../../types/notes';
import type { ArchiveFile } from './zipEntries';

// An imported osu! timing point, the way the editor keeps it
type OszTimingPoint = TimingPoint & { id: number; timeSignature: [number, number] };

interface OszVideo {
  filename: string;
  file: ArchiveFile;
  url: string | null;
}

interface ParsedOsz {
  metadata: {
    title: string;
    artist: string;
    tags?: string;
    // ms, -1 means "not set"
    previewTime: number;
    // ms, and it can be negative
    videoStartTime: number;
    audioFile: ArchiveFile;
    backgroundFile: ArchiveFile | null;
    videoFile: OszVideo | null;
  };
  timingPoints: OszTimingPoint[];
}

interface OsuFile {
  title: string;
  artist: string;
  tags?: string;
  audioFilename: string;
  backgroundFilename: string;
  videoFilename: string;
  videoStartTime: number;
  previewTime: number;
  timingPoints: OszTimingPoint[];
}

const AUDIO_EXTENSIONS: readonly string[] = ['.mp3', '.ogg', '.wav', '.m4a', '.aac'];
const METADATA_FIELDS = { Title: 'title', Artist: 'artist', Tags: 'tags' } as const;

const stripQuotes = (value: string): string =>
  (value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))
    ? value.slice(1, -1)
    : value;

// `Key: value` lines, else null
function keyValue(line: string): [string, string] | null {
  const colonIndex = line.indexOf(':');
  if (colonIndex === -1) return null;
  return [line.substring(0, colonIndex).trim(), line.substring(colonIndex + 1).trim()];
}

type SectionParser = (line: string, result: OsuFile) => void;

const SECTION_PARSERS: Record<string, SectionParser> = {
  General(line, result) {
    const [key, value] = keyValue(line) ?? [];
    if (key === 'AudioFilename') result.audioFilename = stripQuotes(value!);
    else if (key === 'PreviewTime') result.previewTime = normalizePreviewTime(parseInt(value!, 10));
  },

  Metadata(line, result) {
    const [key, value] = keyValue(line) ?? [];
    if (Object.hasOwn(METADATA_FIELDS, key!)) result[METADATA_FIELDS[key as keyof typeof METADATA_FIELDS]] = value!;
  },

  // Background: 0,0,"bg.jpg",x,y; Video: Video,startMs,"clip.mp4",x,y (startMs can be negative)
  Events(line, result) {
    const parts = line.split(',');
    if (parts.length < 3) return;
    if (line.startsWith('0,0,')) {
      result.backgroundFilename = parts[2].replace(/"/g, '');
    } else if (line.startsWith('Video,') || line.startsWith('1,')) {
      result.videoStartTime = parseInt(parts[1]) || 0;
      result.videoFilename = parts[2].replace(/"/g, '');
    }
  },

  // time,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects
  TimingPoints(line, result) {
    const parts = line.split(',');
    if (parts.length < 2) return;
    const beatLength = parseFloat(parts[1]);
    const uninherited = parts[6] === undefined ? 1 : parseInt(parts[6]);
    if (uninherited !== 1 || !(beatLength > 0)) return;
    result.timingPoints.push({
      id: Date.now() + Math.random(),
      time: parseFloat(parts[0]) / 1000, // seconds: the canonical grid origin
      // Rounded to 4 places, which keeps 174.545 and fixes 199.9999999999
      bpm: Math.round((60000 / beatLength) * 10000) / 10000,
      timeSignature: [parseInt(parts[2]) || 4, 4]
    });
  }
};

function parseOsuFile(content: string): OsuFile {
  const result: OsuFile = {
    title: '',
    artist: '',
    audioFilename: '',
    backgroundFilename: '',
    videoFilename: '',
    videoStartTime: 0,
    previewTime: -1,
    timingPoints: []
  };

  let parseSection: SectionParser | null | undefined;
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      const section = line.slice(1, -1);
      parseSection = Object.hasOwn(SECTION_PARSERS, section) ? SECTION_PARSERS[section] : null;
      continue;
    }
    parseSection?.(line, result);
  }

  return result;
}

// The last file entry with this name anywhere in the archive, ignoring case
function findFileInSubdirs(zip: JSZip, filename: string): JSZip.JSZipObject | null {
  const lowerFilename = filename.toLowerCase();
  let foundEntry: JSZip.JSZipObject | null = null;
  zip.forEach((relativePath, zipEntry) => {
    if (!zipEntry.dir && relativePath.split('/').pop()!.toLowerCase() === lowerFilename) foundEntry = zipEntry;
  });
  return foundEntry;
}

function findAnyAudioFile(zip: JSZip): JSZip.JSZipObject | null {
  let foundEntry: JSZip.JSZipObject | null = null;
  zip.forEach((relativePath, zipEntry) => {
    if (!zipEntry.dir && !foundEntry && AUDIO_EXTENSIONS.some(ext => relativePath.toLowerCase().endsWith(ext))) {
      foundEntry = zipEntry;
    }
  });
  return foundEntry;
}

async function extractAudioFile(zip: JSZip, audioFilename: string): Promise<ArchiveFile> {
  if (!audioFilename) throw new Error('No audio filename specified in .osu file');
  let filename = stripQuotes(audioFilename.trim());

  // The named file in a subfolder, ignoring case, or else any audio file at all
  let audioEntry = zip.file(filename) || findFileIgnoreCase(zip, filename) || findFileInSubdirs(zip, filename);
  if (!audioEntry) {
    audioEntry = findAnyAudioFile(zip);
    if (audioEntry) filename = audioEntry.name.split('/').pop()!;
  }

  if (!audioEntry) {
    const allFiles: string[] = [];
    zip.forEach((path, entry) => {
      if (!entry.dir) allFiles.push(path);
    });
    throw new Error(`Audio file "${filename}" not found in .osz archive. Files in archive: ${allFiles.join(', ')}`);
  }

  return createFileFromZipEntry(audioEntry, filename);
}

async function extractOptionalFile(zip: JSZip, filename: string): Promise<ArchiveFile | null> {
  const entry = zip.file(filename) || findFileIgnoreCase(zip, filename);
  return entry ? createFileFromZipEntry(entry, filename) : null;
}

async function extractVideoFile(zip: JSZip, filename: string): Promise<OszVideo | null> {
  if (!filename || isUnsupportedVideo(filename)) return null;
  const file = await extractOptionalFile(zip, filename);
  if (!file) return null;

  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
  } catch (error) {
    console.error(error);
  }
  return { filename, file, url };
}

// The first .osu difficulty's song, background, video, metadata and sorted timing points
export async function parseOszFile(file: File | ArrayBuffer): Promise<ParsedOsz> {
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(file);

    // Before taking anything out, so a zip bomb fails here
    validateZipSafety(zip);

    let primaryOsu: JSZip.JSZipObject | null = null;
    zip.forEach((relativePath, zipEntry) => {
      if (!primaryOsu && relativePath.endsWith('.osu') && !zipEntry.dir) primaryOsu = zipEntry;
    });
    if (!primaryOsu) throw new Error('No .osu files found in the .osz archive');

    const map = parseOsuFile(await (primaryOsu as JSZip.JSZipObject).async('text'));
    const audioFile = await extractAudioFile(zip, map.audioFilename);
    // GIF backgrounds aren't supported, so the map loads without one
    const backgroundFile = !map.backgroundFilename || map.backgroundFilename.toLowerCase().endsWith('.gif')
      ? null
      : await extractOptionalFile(zip, map.backgroundFilename);
    const videoFile = await extractVideoFile(zip, map.videoFilename);

    return {
      metadata: {
        title: map.title,
        artist: map.artist,
        tags: map.tags,
        previewTime: map.previewTime,
        videoStartTime: map.videoStartTime,
        audioFile,
        backgroundFile,
        videoFile
      },
      timingPoints: map.timingPoints.sort((a, b) => a.time - b.time)
    };
  } catch (error) {
    console.error(error);
    throw new Error(`Failed to parse .osz file: ${(error as Error).message}`);
  }
}
