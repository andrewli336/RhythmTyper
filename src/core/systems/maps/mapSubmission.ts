import { createRTMFile } from './exportUtils';
import api from "../../services/api";
import { ZIP_LIMITS } from "../../../../shared/zipValidator";
import type { EditorMapData } from '../editor/editorDocument';
import { DISCORD_INVITE_URL } from '../../../config';

// The part of the upload routes' reply we read
interface MapUploadResponse {
  mapsetId: string;
  rtmUrl: string;
}

interface SubmitMapResult {
  success: true;
  mapsetId: string;
  rtmUrl: string;
}

// The server's own limit (shared/zipValidator.ts)
const MAX_UPLOAD_BYTES = ZIP_LIMITS.maxCompressedSize;

// The server gets the uploader's identity from the auth token
export async function submitMap(
  mapData: EditorMapData, onProgress: ((percent: number, message: string) => void) | null | undefined, updateMapsetId: string | null = null
): Promise<SubmitMapResult> {
  try {
    onProgress?.(0, 'Creating map package...');

    // The server gives out the final mapsetId
    const rtmBlob = await createRTMFile(mapData, null);

    onProgress?.(20, 'Preparing upload...');

    try {
      const JSZip = (await import('jszip')).default;
      const testZip = new JSZip();
      await testZip.loadAsync(rtmBlob);
    } catch (e) {
      console.error(e);
      throw new Error('RTM file is corrupted before upload');
    }

    const headerBytes = new Uint8Array(await rtmBlob.slice(0, 2).arrayBuffer());
    if (headerBytes[0] !== 0x50 || headerBytes[1] !== 0x4b) {
      throw new Error('RTM file is not a valid ZIP archive');
    }

    // Fail early with a helpful message instead of a confusing 413 from the server
    if (rtmBlob.size > MAX_UPLOAD_BYTES) {
      const sizeMb = (rtmBlob.size / (1024 * 1024)).toFixed(1);
      const limitMb = Math.round(MAX_UPLOAD_BYTES / (1024 * 1024));
      throw new Error(
        `Map is ${sizeMb} MB, which is over the ${limitMb} MB upload limit.`
      );
    }

    onProgress?.(40, 'Uploading map...');

    // The raw .rtm bytes, with the small params in the query string
    const query = new URLSearchParams();
    if (updateMapsetId) {
      query.set('updateMapsetId', updateMapsetId);
      query.set('patchNotes', mapData.metadata.patchNotes || '');
    }
    const queryString = query.toString();
    const endpoint = `/submitMapV4${queryString ? `?${queryString}` : ''}`;

    // No retries, since the server may still handle an abandoned request and duplicate the map
    const result = await api.request<MapUploadResponse>(endpoint, {
      method: 'POST',
      body: rtmBlob,
      headers: { 'Content-Type': 'application/octet-stream' },
      retries: 0,
      timeout: 300000,
    });
    // A failed cache clear isn't a failed upload, since a re-upload would duplicate the map
    try {
      api.afterMapUpload(result.mapsetId ?? updateMapsetId);
    } catch (cacheError) {
      console.error(cacheError);
    }

    onProgress?.(100, `Map submitted successfully! Join the Discord to get your map ranked: ${DISCORD_INVITE_URL} :)`);

    return { success: true, mapsetId: result.mapsetId, rtmUrl: result.rtmUrl };
  } catch (error) {
    console.error(error);
    throw error;
  }
}