// Gets a map's assets on demand
// Each is its own IndexedDB Blob row, so the bytes stay out of page memory

import {
  getMapAudio, getMapImages, getMapVideo, getMapHitsounds, getMapDifficulty
} from './mapDB';
import { ownAudioFile, backgroundFilenameFor, videoFor } from './difficultyFiles';
import type { DifficultyFilesSource, MapFilesSource } from './difficultyFiles';
import type { StoredFile } from './mapDB';
import type { DifficultyData } from './mapParts';
import type { HitsoundBuffers } from './rtmAssets';

// A map the way the asset loaders take it: a library map or a copy, found by its storage key
export type MapAssetsSource = MapFilesSource & { key?: string; mapsetId?: string };
type MapArg = MapAssetsSource | null | undefined;
type DifficultyArg = DifficultyFilesSource | null | undefined;

// The storage key for a map, which isn't always its mapsetId
const keyOf = (map: MapArg): string | undefined => map?.key || map?.mapsetId;

// The caller must revoke the URL, or the track stays stuck in the blob store every tab shares
export async function loadAudioUrl(map: MapArg, difficulty: DifficultyArg = null): Promise<{ url: string; filename: string } | null> {
  const audio = await loadAudio(map, difficulty);
  if (!audio) return null;

  return { url: URL.createObjectURL(audio.blob), filename: audio.filename };
}

export async function loadAudioBlob(map: MapArg, difficulty: DifficultyArg = null): Promise<Blob | null> {
  return (await loadAudio(map, difficulty))?.blob ?? null;
}

// A difficulty's own song if it's stored, otherwise the mapset's
async function loadAudio(map: MapArg, difficulty: DifficultyArg): Promise<StoredFile | null> {
  const key = keyOf(map);
  if (!key) return null;

  const row = await getMapAudio(key);
  if (!row?.blob) return null;

  const own = ownAudioFile(map, difficulty);
  const match = own ? row.extra?.find(entry => entry.filename === own) : null;
  return match || { filename: row.filename, blob: row.blob };
}

// Revoked as soon as the image decodes, so callers don't have to look after the URL
export async function loadBackgroundImage(map: MapArg, difficulty: DifficultyArg = null): Promise<HTMLImageElement | null> {
  const key = keyOf(map);
  if (!key) return null;

  const row = await getMapImages(key);
  const name = backgroundFilenameFor(map, difficulty);
  const blob = (row?.backgrounds?.find(bg => bg.filename === name) ?? row?.backgrounds?.[0])?.blob;
  if (!blob) return null;

  const url = URL.createObjectURL(blob);
  try {
    return await decodeImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function decodeImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function loadDifficulty<D extends { diffId?: string }>(map: MapArg, difficulty: D | null | undefined): Promise<(D & DifficultyData) | null> {
  const key = keyOf(map);
  if (!key || !difficulty?.diffId) return null;

  const row = await getMapDifficulty(key, difficulty.diffId);
  if (!row?.json) return null;

  return { ...difficulty, ...row.json };
}

// The caller owns the returned URL, which is null when the difficulty shows no video
export async function loadVideoUrl(map: MapArg, difficulty: DifficultyArg = null): Promise<{ url: string; filename: string | null | undefined; videoStartTime: number } | null> {
  const key = keyOf(map);
  if (!key) return null;

  const shown = videoFor(map, difficulty);
  if (!shown) return null;

  const row = await getMapVideo(key);
  const own = row?.extra?.find(entry => entry.filename === shown.filename);
  const video = own
    ? { filename: own.filename, blob: own.blob, videoStartTime: shown.startTime }
    : { filename: row?.filename, blob: row?.blob, videoStartTime: row?.videoStartTime };
  if (!video.blob) return null;

  return {
    url: URL.createObjectURL(video.blob),
    filename: video.filename,
    videoStartTime: video.videoStartTime || 0
  };
}

// As a `Map<filename, ArrayBuffer>`, which is the shape the hitsound system takes
export async function loadHitsounds(map: MapArg): Promise<HitsoundBuffers | null> {
  const key = keyOf(map);
  if (!key) return null;

  const row = await getMapHitsounds(key);
  if (!row?.files?.length) return null;

  const sounds: HitsoundBuffers = new Map();
  for (const { filename, blob } of row.files) {
    sounds.set(filename, await blob.arrayBuffer());
  }
  return sounds;
}
