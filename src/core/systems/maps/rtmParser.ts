import { normalizeTimingPoints, normalizePreviewTime } from './timingUtils';
import { createDefaultLayers } from '../editor/compose/layerHelpers';
import { notesToSeconds, typingSectionsToSeconds } from './rtmTiming';
import { splitBursts } from '../../../../shared/bursts';
import { openRtmArchive, findDifficultyEntry } from './rtmArchive';
import { findAndExtractAudioFile, findAndExtractVideoFile, extractBackgroundFiles, extractHitsounds } from './rtmAssets';
import { validateMetadata, validateDifficultyData } from './rtmValidation';
import { calculateDifficultyStats } from './difficultyStats';
import type JSZip from 'jszip';
import type { Burst } from '../../../../shared/bursts';
import type { Bookmark, MapNote, MapTypingSection, Layer, TimingPoint } from '../../../types/notes';
import type { DifficultyStats } from './difficultyStats';
import type { DifficultyRatings } from './difficultyRatings';
import type { RtmBytes } from './rtmArchive';
import type { ArchiveMedia, HitsoundBuffers } from './rtmAssets';
import type { RtmDifficultyJson, RtmMetaDifficulty, RtmMetaJson } from './rtmValidation';
import type { ArchiveFile } from './zipEntries';

// A difficulty's own song, and that song's timing
interface OwnDifficultyAudio {
  audioFile: string;
  audioData: ArchiveFile;
  timingPoints: TimingPoint[] | null;
  bpm?: number;
  offset?: number;
  // ms, -1 means "not set"
  previewTime: number;
}

interface OwnDifficultyVideo {
  videoFile: string;
  videoData: ArchiveFile;
  // ms
  videoStartTime: number;
}

// One difficulty the way rtmParser reads it: notes and sections in seconds, with bursts kept separate
export interface ParsedDifficulty extends DifficultyRatings, Partial<OwnDifficultyAudio>, Partial<OwnDifficultyVideo> {
  diffId: string;
  name: string;
  customKeysEnabled: boolean;
  numberRowEnabled: boolean;
  spacebarEnabled: boolean;
  layersEnabled: boolean;
  layers: Layer[];
  bookmarks: Bookmark[];
  bgFile?: string | null;
  notes: MapNote[];
  typingSections: MapTypingSection[];
  bursts: Burst<MapNote>[];
  filename: string;
  stats: DifficultyStats;
}

// A whole .rtm the way rtmParser reads it
export interface ParsedMap {
  mapsetId: string;
  songName: string;
  artistName: string;
  mapper: string;
  description: string;
  tags: string;
  language: string;
  explicit: boolean;
  bpm: number | undefined;
  // Seconds, 0 unless meta.json has one (server-packaged maps)
  duration: number;
  // ms, -1 means "not set"
  previewTime: number;
  offset: number | undefined;
  timingPoints: TimingPoint[] | null;
  audioFile: ArchiveFile;
  backgroundFiles: ArchiveMedia[];
  videoFile: ArchiveMedia | null;
  hasVideo: boolean;
  videoStartTime: number;
  difficulties: ParsedDifficulty[];
  // meta.json as we read it
  metadata: RtmMetaJson;
  hitsoundsData: HitsoundBuffers | null;
}

export class RtmParser {
  // Only used when a map comes in, since nothing that just reads opens a zip
  async parseRtmFile(data: RtmBytes | JSZip): Promise<ParsedMap> {
    try {
      // An archive built in memory (rtmRebuild.buildRtmArchive) is already open and we trust it
      const { default: JSZip } = await import('jszip');
      const zip = data instanceof JSZip ? data : await openRtmArchive(data);

      const zipFiles = Object.keys(zip.files);

      // Look for meta.json at the root first, then in a subfolder
      let metaEntry = zip.file('meta.json');
      let basePath = '';

      if (!metaEntry) {
        const metaFile = zipFiles.find(file => file.endsWith('meta.json') && !file.includes('__MACOSX'));
        if (metaFile) {
          metaEntry = zip.file(metaFile);
          basePath = metaFile.replace('meta.json', '');
        }
      }

      if (!metaEntry) {
        throw new Error(`meta.json not found in .rtm file. Found files: ${zipFiles.join(', ')}`);
      }

      const metadata: unknown = JSON.parse(await metaEntry.async('text'));
      validateMetadata(metadata);

      const audioFile = await findAndExtractAudioFile(zip, metadata.audioFile, basePath);

      const backgroundFiles = await extractBackgroundFiles(zip, metadata.backgroundFiles, basePath);

      // null for unsupported formats like .avi, and a missing one loads the map without it
      let videoFile: ArchiveMedia | null = null;
      if (metadata.videoFile) {
        try {
          videoFile = await findAndExtractVideoFile(zip, metadata.videoFile, basePath);
        } catch {
          // Same as above
        }
      }

      const difficulties = await this.parseDifficultyFiles(zip, metadata.difficulties, basePath, metadata);

      const hitsoundsData = metadata.hasCustomHitsounds ? await extractHitsounds(zip, basePath) : null;

      // Recovers old maps' grid origin from `offset` here, where every map gets parsed
      const timingPoints = Array.isArray(metadata.timingPoints) ? normalizeTimingPoints(metadata.timingPoints) : null;

      return {
        mapsetId: metadata.mapsetId,
        songName: metadata.songName,
        artistName: metadata.artistName,
        mapper: metadata.mapper || metadata.creatorName || 'Unknown Mapper',
        description: metadata.description || '',
        tags: metadata.tags || '',
        language: metadata.language || 'instrumental',
        explicit: metadata.explicit || false,
        bpm: metadata.bpm,
        duration: metadata.duration || 0,
        previewTime: normalizePreviewTime(metadata.previewTime),
        offset: metadata.offset,
        timingPoints,
        audioFile,
        backgroundFiles,
        videoFile,
        // Kept apart from videoFile, which is null when the video couldn't be taken out
        hasVideo: !!metadata.videoFile,
        videoStartTime: metadata.videoStartTime || 0,
        difficulties,
        metadata,
        hitsoundsData
      };
    } catch (error) {
      console.error(error);
      throw new Error(`Failed to parse .rtm file: ${(error as Error).message}`);
    }
  }

  async parseDifficultyFiles(zip: JSZip, difficulties: readonly RtmMetaDifficulty[] | null | undefined, basePath = '', metaJson: Partial<RtmMetaJson> = {}): Promise<ParsedDifficulty[]> {
    const parsedDifficulties: ParsedDifficulty[] = [];

    if (!difficulties || difficulties.length === 0) {
      throw new Error('No difficulties specified in meta.json');
    }

    // Difficulties that share a song (or video) of their own share one extracted File
    const ownAudioByName = new Map<string, ArchiveFile | null>();
    const ownVideoByName = new Map<string, ArchiveFile | null>();

    for (const diff of difficulties) {
      try {
        const diffEntry = findDifficultyEntry(zip, diff.filename, basePath);
        if (!diffEntry) continue;

        const diffData: unknown = JSON.parse(await diffEntry.async('text'));
        validateDifficultyData(diffData);

        // ms -> seconds, with bursts read separately so tap and hold code never sees one
        const { notes: convertedNotes, bursts } = splitBursts(notesToSeconds(diffData.notes));
        const convertedTypingSections = typingSectionsToSeconds(diffData.typingSections);

        const stats = calculateDifficultyStats(convertedNotes, convertedTypingSections);

        const ownAudio = await this.extractDifficultyAudio(zip, diffData, basePath, metaJson, ownAudioByName);
        const ownVideo = await this.extractDifficultyVideo(zip, diffData, basePath, metaJson, ownVideoByName);

        parsedDifficulties.push({
          diffId: diffData.diffId,
          name: diffData.name,
          overallDifficulty: diffData.overallDifficulty,
          overallDifficultyNC: diffData.overallDifficultyNC,
          overallDifficultyHT: diffData.overallDifficultyHT,
          starRating: diffData.starRating,
          starRatingNC: diffData.starRatingNC,
          starRatingHT: diffData.starRatingHT,
          isServerCalculated: diffData.isServerCalculated,
          starRatingVersion: diffData.starRatingVersion,
          // Custom keys for each difficulty, falling back to meta.json for old files
          customKeysEnabled: diffData.customKeysEnabled ?? metaJson.customKeysEnabled ?? false,
          numberRowEnabled: diffData.numberRowEnabled ?? metaJson.numberRowEnabled ?? false,
          spacebarEnabled: diffData.spacebarEnabled ?? metaJson.spacebarEnabled ?? false,
          layersEnabled: diffData.layersEnabled ?? false,
          layers: (Array.isArray(diffData.layers) && diffData.layers.length)
            ? diffData.layers
            : createDefaultLayers(),
          bookmarks: Array.isArray(diffData.bookmarks) ? diffData.bookmarks : [],
          bgFile: diffData.bgFile,
          ...ownAudio,
          ...ownVideo,
          notes: convertedNotes,
          typingSections: convertedTypingSections,
          bursts,
          filename: diff.filename,
          stats
        });
      } catch (error) {
        // Skip any difficulty that fails to parse, and the rest of the map still loads
        console.error(error);
      }
    }

    if (parsedDifficulties.length === 0) {
      throw new Error('No valid difficulty files found');
    }

    return parsedDifficulties;
  }

  // A difficulty's own song and timing, or {}
  // It's also {} when the file is missing, since the upload validator is the strict one
  async extractDifficultyAudio(
    zip: JSZip, diffData: RtmDifficultyJson, basePath: string, metaJson: Partial<RtmMetaJson>, cache: Map<string, ArchiveFile | null>
  ): Promise<Partial<OwnDifficultyAudio>> {
    const name = diffData.audioFile;
    if (typeof name !== 'string' || !name || name === metaJson.audioFile) return {};

    if (!cache.has(name)) {
      try {
        cache.set(name, await findAndExtractAudioFile(zip, name, basePath));
      } catch {
        console.warn(`Difficulty "${diffData.name}" audio "${name}" not found; using the mapset's`);
        cache.set(name, null);
      }
    }
    const audioData = cache.get(name);
    if (!audioData) return {};

    return {
      audioFile: name,
      audioData,
      timingPoints: Array.isArray(diffData.timingPoints) ? normalizeTimingPoints(diffData.timingPoints) : null,
      bpm: diffData.bpm,
      offset: diffData.offset,
      previewTime: normalizePreviewTime(diffData.previewTime)
    };
  }

  // A difficulty's own video or {}, skipping a missing or unplayable file rather than failing the map
  async extractDifficultyVideo(
    zip: JSZip, diffData: RtmDifficultyJson, basePath: string, metaJson: Partial<RtmMetaJson>, cache: Map<string, ArchiveFile | null>
  ): Promise<Partial<OwnDifficultyVideo>> {
    const name = diffData.videoFile;
    if (typeof name !== 'string' || !name || name === metaJson.videoFile) return {};

    if (!cache.has(name)) {
      try {
        cache.set(name, (await findAndExtractVideoFile(zip, name, basePath))?.file ?? null);
      } catch {
        console.warn(`Difficulty "${diffData.name}" video "${name}" not found`);
        cache.set(name, null);
      }
    }
    const videoData = cache.get(name);
    if (!videoData) return {};

    return { videoFile: name, videoData, videoStartTime: Number(diffData.videoStartTime) || 0 };
  }
}

export const rtmParser = new RtmParser();
