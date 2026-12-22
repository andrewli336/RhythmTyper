// Archive lookups and File creation that the .rtm and .osz parsers share

import type JSZip from 'jszip';
import { getMimeType } from '../../../../shared/mimeTypes';

// A file taken out of an archive: a File, or a Blob with the name on it where the File constructor fails
export type ArchiveFile = File | (Blob & { name: string });

// Video containers browsers can't play, so such a map loads with just its image
const UNSUPPORTED_VIDEO_EXTENSIONS: readonly string[] = ['avi', 'wmv', 'flv', 'mkv', 'mov', 'rm', 'rmvb', '3gp'];

export function isUnsupportedVideo(filename: string): boolean {
  return UNSUPPORTED_VIDEO_EXTENSIONS.includes(filename.toLowerCase().split('.').pop()!);
}

// The last entry that isn't a folder and whose path matches `filename`, ignoring case
export function findFileIgnoreCase(zip: JSZip, filename: string): JSZip.JSZipObject | null {
  const lowerFilename = filename.toLowerCase();
  let foundEntry: JSZip.JSZipObject | null = null;

  zip.forEach((relativePath, zipEntry) => {
    if (relativePath.toLowerCase() === lowerFilename && !zipEntry.dir) {
      foundEntry = zipEntry;
    }
  });

  return foundEntry;
}

export async function createFileFromZipEntry(zipEntry: JSZip.JSZipObject, filename: string): Promise<ArchiveFile> {
  const arrayBuffer = await zipEntry.async('arraybuffer');
  const mimeType = getMimeType(filename);

  // Fall back to a named Blob if the File constructor fails
  try {
    return new File([arrayBuffer], filename, { type: mimeType });
  } catch {
    const blob = new Blob([arrayBuffer], { type: mimeType }) as Blob & { name: string };
    blob.name = filename;
    return blob;
  }
}
