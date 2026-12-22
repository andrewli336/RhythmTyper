// Opens a .rtm's bytes as a zip, and finds named entries in it

import type JSZip from 'jszip';
import { validateZipSafety } from '../../../../shared/zipValidator';
import { findFileIgnoreCase } from './zipEntries';

export type RtmBytes = ArrayBuffer | File | Blob;

// Unpacks a .rtm's bytes after checking that they're a zip and not a zip bomb
export async function openRtmArchive(data: RtmBytes): Promise<JSZip> {
  let arrayBuffer: ArrayBuffer;
  let size: number;
  if (data instanceof ArrayBuffer) {
    arrayBuffer = data;
    size = data.byteLength;
  } else if ((data as Partial<Blob>).arrayBuffer) {
    arrayBuffer = await data.arrayBuffer();
    size = data.size;
  } else {
    throw new Error('Invalid input data type for parseRtmFile');
  }

  if (size === 0) throw new Error('File is empty (0 bytes)');
  if (size < 100) throw new Error(`File is too small (${size} bytes) to be a valid ZIP archive`);

  const magic = new Uint8Array(arrayBuffer.slice(0, 2));
  if (magic[0] !== 0x50 || magic[1] !== 0x4B) {
    throw new Error('File does not appear to be a ZIP archive (missing PK signature)');
  }

  const { default: JSZip } = await import('jszip');

  let zip: JSZip;
  let loadError: unknown;

  try {
    zip = await JSZip.loadAsync(arrayBuffer, {
      checkCRC32: false,
      optimizedBinaryString: false,
      createFolders: false,
      decodeFileName: function(bytes) {
        return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes as ArrayLike<number>));
      }
    });
  } catch (error) {
    loadError = error;

    try {
      zip = await JSZip.loadAsync(arrayBuffer, {
        checkCRC32: false
      });
    } catch {
      try {
        const uint8Array = new Uint8Array(arrayBuffer);
        zip = await JSZip.loadAsync(uint8Array, {
          checkCRC32: false
        });
      } catch {
        throw new Error(`Failed to load ZIP file: ${(loadError as Error).message}`);
      }
    }
  }

  // SECURITY: check for zip bombs BEFORE taking anything out
  validateZipSafety(zip);

  return zip;
}

// A named file's entry: under basePath, then at the root (old files), then both ignoring case
export function findEntry(zip: JSZip, filename: string, basePath = ''): JSZip.JSZipObject | null {
  return zip.file(basePath + filename)
    || zip.file(filename)
    || findFileIgnoreCase(zip, basePath + filename)
    || findFileIgnoreCase(zip, filename);
}

// A difficulty file's entry: under basePath, then at the root (old files), then by prefix
export function findDifficultyEntry(zip: JSZip, filename: string, basePath = ''): JSZip.JSZipObject | null {
  const expectedPath = basePath + filename;
  const direct = zip.file(expectedPath) || zip.file(filename);
  if (direct) return direct;

  // A file that starts with the name we expect (handles .json.json)
  const foundFile = Object.keys(zip.files).find(path =>
    path.startsWith(expectedPath) && !path.includes('__MACOSX') && path.endsWith('.json'));
  return foundFile ? zip.file(foundFile) : null;
}
