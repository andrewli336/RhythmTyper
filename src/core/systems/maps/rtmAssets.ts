// Takes a .rtm's media (song, video, backgrounds, hitsounds) out of its zip

import type JSZip from 'jszip';
import { createFileFromZipEntry, isUnsupportedVideo } from './zipEntries';
import type { ArchiveFile } from './zipEntries';
import { findEntry } from './rtmArchive';

// A video or background from the archive, with no object URL since nobody would revoke it
export interface ArchiveMedia {
  filename: string;
  file: ArchiveFile;
}

// Custom hitsounds by file name (under hitsounds/)
export type HitsoundBuffers = Map<string, ArrayBuffer>;

export async function findAndExtractAudioFile(zip: JSZip, audioFilename: string | null | undefined, basePath = ''): Promise<ArchiveFile> {
  if (!audioFilename) throw new Error('No audio filename specified in meta.json');

  const audioEntry = findEntry(zip, audioFilename, basePath);
  if (!audioEntry) {
    throw new Error(`Audio file "${audioFilename}" not found in .rtm archive (tried paths: "${basePath + audioFilename}", "${audioFilename}")`);
  }

  return await createFileFromZipEntry(audioEntry, audioFilename);
}

export async function findAndExtractVideoFile(zip: JSZip, videoFilename: string | null | undefined, basePath = ''): Promise<ArchiveMedia | null> {
  if (!videoFilename) throw new Error('No video filename specified in meta.json');

  // A format we don't support loads with just the image background
  if (isUnsupportedVideo(videoFilename)) return null;

  const videoEntry = findEntry(zip, videoFilename, basePath);
  if (!videoEntry) {
    throw new Error(`Video file "${videoFilename}" not found in .rtm archive`);
  }

  return { filename: videoFilename, file: await createFileFromZipEntry(videoEntry, videoFilename) };
}

export async function extractBackgroundFiles(zip: JSZip, backgroundFilenames: readonly string[] | null | undefined, basePath = ''): Promise<ArchiveMedia[]> {
  const backgroundFiles: ArchiveMedia[] = [];
  for (const filename of backgroundFilenames || []) {
    try {
      const bgEntry = findEntry(zip, filename, basePath);
      if (!bgEntry) continue;

      backgroundFiles.push({ filename, file: await createFileFromZipEntry(bgEntry, filename) });
    } catch (error) {
      // A file missing from the zip is handled above, so this is a real decompression or blob failure
      console.error(error);
    }
  }

  return backgroundFiles;
}

// null if there aren't any, so the defaults play
export async function extractHitsounds(zip: JSZip, basePath = ''): Promise<HitsoundBuffers | null> {
  try {
    const hitsoundsPath = basePath + 'hitsounds/';
    const hitsoundFiles: { filename: string; entry: JSZip.JSZipObject }[] = [];
    zip.forEach((relativePath, zipEntry) => {
      if (relativePath.startsWith(hitsoundsPath) && !zipEntry.dir) {
        const filename = relativePath.replace(hitsoundsPath, '');
        if (filename.endsWith('.wav') || filename.endsWith('.ogg') || filename.endsWith('.mp3')) {
          hitsoundFiles.push({ filename, entry: zipEntry });
        }
      }
    });
    if (hitsoundFiles.length === 0) return null;

    const hitsoundsMap: HitsoundBuffers = new Map();
    for (const { filename, entry } of hitsoundFiles) {
      hitsoundsMap.set(filename, await entry.async('arraybuffer'));
    }
    return hitsoundsMap;
  } catch (error) {
    console.error(error);
    return null;
  }
}
