import { mapLoader } from './mapLoader';
import { hasMap, deleteMapEverywhere } from './mapDB';
import { rebuildRtm, buildRtmArchive } from './rtmRebuild';
import type JSZip from 'jszip';

// The map's storage key, which isn't the mapset id for the bundled default maps
const storageKey = (mapsetId: string): string => mapLoader.getMap(mapsetId)?.key || mapsetId;

// Put together from the map's rows when it's needed
export async function getMapRTMFromStorage(mapsetId: string): Promise<Blob | null> {
  return rebuildRtm(storageKey(mapsetId));
}

// The same archive, left open and not written out, so the editor can parse it directly
export async function getMapArchiveFromStorage(mapsetId: string): Promise<JSZip | null> {
  return buildRtmArchive(storageKey(mapsetId), { indent: 0 });
}

export async function isMapDownloaded(mapsetId: string): Promise<boolean> {
  try {
    return Boolean(mapLoader.getMap(mapsetId)) || await hasMap(mapsetId);
  } catch {
    return false;
  }
}

export async function deleteMapFromStorage(mapsetId: string): Promise<void> {
  try {
    // One transaction across every store, so a crash can't leave orphaned blobs
    await deleteMapEverywhere(storageKey(mapsetId));
    mapLoader.removeMap(mapsetId);
  } catch (error) {
    console.error(error);
    throw error;
  }
}