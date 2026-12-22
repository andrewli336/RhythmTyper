// Builds .rtm archives and difficulty JSON out of the editor's state

import { generateMapsetId, generateDifficultyId, generateDifficultyFilename, generateRTMFilename } from '../../../lib/utils/idGenerator';
import hitsoundManager from '../../managers/hitsoundManager';
import { getPrimaryBPM, getPrimaryOffset, normalizePreviewTime } from './timingUtils';
import { downloadFile } from '../../../lib/utils/downloadFile';
import { getNoteLayer, createDefaultLayers } from '../editor/compose/layerHelpers';
import { burstsToFileNotes } from '../editor/notes/burstEditing';
import { usesOwnAudio, usesOwnBackground, hasOwnFiles, mapsetSongDifficulty } from '../editor/editorFiles';
import type JSZip from 'jszip';
import type { MapNote } from '../../../types/notes';
import type { RtmDifficultyJson, RtmFileNote, RtmMetaJson } from './rtmValidation';
import type { EditorDifficulty, EditorMapData, EditorMetadata, EditorFile } from '../editor/editorDocument';

export interface ExportResult {
  success: boolean;
  filename?: string;
  error?: string;
}

const createMetaJson = (mapData: EditorMapData, mapsetId: string): RtmMetaJson => {
  const { metadata, difficulties, timingPoints } = mapData;

  // A difficulty with its own song writes its timing into its own file instead
  const openDiff = difficulties[mapData.currentDifficulty];
  const effectiveTimingPoints = (!usesOwnAudio(openDiff) && timingPoints)
    || (mapsetSongDifficulty(difficulties) || Object.values(difficulties)[0])?.timingPoints;

  return {
    mapsetId,
    songName: metadata.title || 'Untitled',
    artistName: metadata.artist || 'Unknown Artist',
    mapper: metadata.creator || 'Unknown Mapper',
    description: metadata.description || '',
    tags: metadata.tags || '',
    language: metadata.language || 'instrumental',
    explicit: metadata.explicit || false,
    audioFile: mapsetAudioName(metadata),
    // The mapset's background has to come first, because readers (and the server's cover) take [0]
    backgroundFiles: archiveBackgrounds(mapData).map(entry => entry.name),
    videoFile: metadata.videoFile ? mapsetVideoName(metadata) : null,
    videoStartTime: metadata.videoFile ? (metadata.videoStartTime || 0) : 0,
    // No duration, since the server works it out from the notes for every upload
    timingPoints: effectiveTimingPoints,
    bpm: getPrimaryBPM(effectiveTimingPoints, metadata.duration || 0),
    offset: getPrimaryOffset(effectiveTimingPoints),
    previewTime: normalizePreviewTime(metadata.previewTime),
    difficulties: Object.values(difficulties).map(diffData => ({
      diffId: ensureDifficultyId(diffData),
      name: diffData.name,
      filename: difficultyFilename(metadata, diffData)
    })),
    hasCustomHitsounds: hitsoundManager.hasCustomHitsounds()
  };
};

const toMs = (seconds: number): number => Math.round(seconds * 1000);

// Notes in ms, where `layer` is only for mapping
const fileNote = (note: MapNote): RtmFileNote => {
  const startTime = note.startTime ?? 0;
  const type = note.type || (note.endTime !== undefined && note.endTime > startTime ? 'hold' : 'tap');
  const shared = { key: note.key } as RtmFileNote;
  if (type === 'hold') {
    Object.assign(shared, {
      startTime: toMs(startTime),
      endTime: toMs(note.endTime ?? startTime),
      type,
      hitsound: note.hitsound || null,
      layer: getNoteLayer(note)
    });
    if (note.catchStart) shared.catchStart = true;
    if (note.catchEnd) shared.catchEnd = true;
  } else {
    Object.assign(shared, { time: toMs(startTime), type, hitsound: note.hitsound || null, layer: getNoteLayer(note) });
  }
  if (note.block !== undefined) shared.block = note.block;
  if (note.bridges) shared.bridges = note.bridges;
  return shared;
};

const createDifficultyJson = (diffData: EditorDifficulty, metadata: EditorMetadata, diffId: string, mapsetId: string): RtmDifficultyJson => {
  const bgFile = usesOwnBackground(diffData)
    ? ownBackgroundName(diffData, diffId)
    : (metadata.backgroundFile ? mapsetBackgroundName(metadata) : null);

  const notes = (diffData.composedNotes || [])
    .map(fileNote)
    .filter(note => note.key)
    .concat(burstsToFileNotes(diffData.bursts, getNoteLayer));

  return {
    mapsetId,
    diffId,
    name: diffData.name,
    overallDifficulty: diffData.overallDifficulty, // No default: an unset one must fail validation
    customKeysEnabled: diffData.customKeysEnabled || false,
    numberRowEnabled: diffData.numberRowEnabled || false,
    spacebarEnabled: diffData.spacebarEnabled || false,
    layersEnabled: diffData.layersEnabled || false,
    layers: diffData.layers || createDefaultLayers(),
    bookmarks: diffData.bookmarks || [],
    bgFile,
    ...ownAudioFields(diffData, diffId),
    ...ownVideoFields(diffData, diffId),
    notes,
    typingSections: (diffData.typingSections || []).map(section => ({
      startTime: toMs(section.startTime),
      endTime: toMs(section.endTime),
      text: section.text,
      layer: getNoteLayer(section)
    }))
  };
};

// The mapset's song or video, which has to be a File or Blob by this point
const addMapsetFile = (zip: JSZip, name: string, file: EditorFile, label: string): void => {
  const actualFile = unwrap(file);
  if (!(actualFile instanceof Blob)) {
    throw new Error(`Upload failed: ${label} file is not a valid File/Blob object: ${typeof actualFile}`);
  }
  zip.file(name, actualFile);
};

export const createRTMFile = async (mapData: EditorMapData, mapsetId: string | null = null): Promise<Blob> => {
  mapsetId ||= generateMapsetId();

  const { default: JSZip } = await import('jszip');

  const zip = new JSZip();
  const { metadata, difficulties } = mapData;

  // Ids first, since meta.json and the difficulty files must name their files by the same id
  Object.values(difficulties).forEach(ensureDifficultyId);

  if (metadata.audioFile) addMapsetFile(zip, mapsetAudioName(metadata), metadata.audioFile, 'Audio');
  for (const { name, file } of archiveBackgrounds(mapData)) {
    zip.file(name, file!);
  }
  if (metadata.videoFile) addMapsetFile(zip, mapsetVideoName(metadata), metadata.videoFile, 'Video');

  // Default hitsounds don't get packed in
  const hitsoundsFolder = hitsoundManager.hasCustomHitsounds() && zip.folder('hitsounds');
  if (hitsoundsFolder) {
    const hitsoundsZipContent = await JSZip.loadAsync(await hitsoundManager.exportHitsoundsZip());
    for (const filename of Object.keys(hitsoundsZipContent.files)) {
      hitsoundsFolder.file(filename, await hitsoundsZipContent.file(filename)!.async('arraybuffer'));
    }
  }

  zip.file('meta.json', JSON.stringify(createMetaJson(mapData, mapsetId), null, 2));

  for (const diffData of Object.values(difficulties)) {
    const difficultyJson = createDifficultyJson(diffData, metadata, diffData.id!, mapsetId);
    zip.file(difficultyFilename(metadata, diffData), JSON.stringify(difficultyJson, null, 2));

    if (difficultyJson.audioFile) zip.file(difficultyJson.audioFile, unwrap(diffData.audioFile)!);
    if (difficultyJson.videoFile) zip.file(difficultyJson.videoFile, unwrap(diffData.videoFile)!);
  }

  // Deflate, or big mapsets' note JSON goes over the 50MB upload limit
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
};

export const downloadRTMFile = async (mapData: EditorMapData, mapsetId: string | null = null): Promise<ExportResult> => {
  try {
    const blob = await createRTMFile(mapData, mapsetId);
    const filename = generateRTMFilename(mapData.metadata.title || 'Untitled');

    downloadFile(blob, filename);

    return { success: true, filename };
  } catch (error) {
    console.error(error);
    return { success: false, error: (error as Error).message };
  }
};

export const downloadDifficultyJSON = (
  diffData: EditorDifficulty, metadata: EditorMetadata, diffId: string | null | undefined = null, mapsetId: string | null | undefined = null
): ExportResult => {
  try {
    const difficultyJson = createDifficultyJson(diffData, metadata, diffId || generateDifficultyId(), mapsetId || generateMapsetId());
    const filename = difficultyFilename(metadata, diffData);
    downloadFile(new Blob([JSON.stringify(difficultyJson, null, 2)], { type: 'application/json' }), filename);
    return { success: true, filename };
  } catch (error) {
    console.error(error);
    return { success: false, error: (error as Error).message };
  }
};

export const downloadAllDifficultiesJSON = (mapData: EditorMapData): ExportResult & { results?: (ExportResult & { difficulty: string })[]; message?: string } => {
  try {
    const { difficulties, metadata, mapsetId } = mapData;
    const results = Object.values(difficulties).map(diffData =>
      ({ difficulty: diffData.name, ...downloadDifficultyJSON(diffData, metadata, diffData.id, mapsetId) }));

    const successCount = results.filter(r => r.success).length;
    return {
      success: successCount > 0,
      results,
      message: `Exported ${successCount}/${results.length} difficulties`
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: (error as Error).message };
  }
};

// The .rtm fields for a difficulty's own song, named by difficulty id since name slugs aren't unique
const ownAudioFields = (diffData: EditorDifficulty, diffId: string): Partial<RtmDifficultyJson> => {
  if (!usesOwnAudio(diffData) || !diffData.audioFile) return {};
  const timingPoints = diffData.timingPoints || [];
  return {
    audioFile: `audio_${diffId}${extOf(unwrap(diffData.audioFile), '.mp3')}`,
    timingPoints,
    bpm: getPrimaryBPM(timingPoints, diffData.duration || 0),
    offset: getPrimaryOffset(timingPoints),
    previewTime: normalizePreviewTime(diffData.previewTime)
  };
};

// A difficulty with its own song but no video of its own writes nothing, so readers show no video
const ownVideoFields = (diffData: EditorDifficulty, diffId: string): Partial<RtmDifficultyJson> => {
  if (!hasOwnFiles(diffData) || !diffData.videoFile) return {};
  return {
    videoFile: `video_${diffId}${extOf(unwrap(diffData.videoFile), '.mp4')}`,
    videoStartTime: diffData.videoStartTime || 0
  };
};

const ensureDifficultyId = (diffData: EditorDifficulty): string => {
  if (!diffData.id) diffData.id = generateDifficultyId();
  return diffData.id;
};

const unwrap = (file: EditorFile | null | undefined): File | Blob | null | undefined =>
  (file as { file?: File | Blob } | null | undefined)?.file || (file as File | Blob | null | undefined);

const difficultyFilename = (metadata: EditorMetadata, diffData: EditorDifficulty): string => generateDifficultyFilename(metadata.title || 'Untitled', diffData.name);

// The archive names of the mapset's files, which meta.json and the zip must share
const mapsetAudioName = (metadata: EditorMetadata): string => `audio${extOf(unwrap(metadata.audioFile), '.mp3')}`;
const mapsetVideoName = (metadata: EditorMetadata): string => `video${extOf(unwrap(metadata.videoFile), '.mp4')}`;
const mapsetBackgroundName = (metadata: EditorMetadata): string => `bg1${extOf(unwrap(metadata.backgroundFile), '.jpg')}`;
const ownBackgroundName = (diffData: EditorDifficulty, diffId: string): string => `bg_${diffId}${extOf(unwrap(diffData.backgroundFile), '.jpg')}`;

// The archive's backgrounds, the mapset's first, then each difficulty's own by difficulty id
const archiveBackgrounds = ({ metadata, difficulties }: EditorMapData): { name: string; file: File | Blob | null | undefined }[] => {
  const backgrounds: { name: string; file: File | Blob | null | undefined }[] = [];
  if (metadata.backgroundFile) {
    backgrounds.push({ name: mapsetBackgroundName(metadata), file: unwrap(metadata.backgroundFile) });
  }
  for (const diffData of Object.values(difficulties)) {
    if (usesOwnBackground(diffData)) {
      backgrounds.push({ name: ownBackgroundName(diffData, ensureDifficultyId(diffData)), file: unwrap(diffData.backgroundFile) });
    }
  }
  return backgrounds;
};

const extOf = (file: File | Blob | null | undefined, fallback: string): string => (file as File | null | undefined)?.name
  ? `.${(file as File).name.split('.').pop()!.toLowerCase()}`
  : fallback;
