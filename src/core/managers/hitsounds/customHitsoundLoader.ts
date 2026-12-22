// Loads a map's or skin's hitsound zip into hitsoundManager, keeping the originals for export
import { REQUIRED_HITSOUND_BASENAMES, HITSOUND_FORMATS, isLoadableHitsoundBasename } from '../../../constants/hitsoundConstants';
import { validateZipSafety } from '../../../../shared/zipValidator';
import type { HitsoundManager } from '../hitsoundManager';

// A JSZip, or skinAudio's stand-in over a skin's hitsound URLs
export interface HitsoundZip {
  files: Record<string, unknown>;
  // Only ever asked for 'arraybuffer', which every implementation answers with an ArrayBuffer
  file(name: string): { async(type: 'arraybuffer'): Promise<ArrayBuffer | Blob | undefined> } | null;
  forEach(callback: (relativePath: string, file: unknown) => void): void;
}

// An opened archive, or its bytes
export type HitsoundZipSource = HitsoundZip | Blob | ArrayBuffer;

export const sliderslideSampleSet = (basename: string): string => basename.split('-')[0];

type LoadHitsoundsResult =
  | { success: true; loaded: number; total: number }
  | { success: false; error: string };

export async function loadCustomHitsounds(m: HitsoundManager, zipFile: HitsoundZipSource): Promise<LoadHitsoundsResult> {
  try {
    let zip: HitsoundZip;
    let compressedSize = 0;
    const opened = zipFile as Partial<HitsoundZip> | null;
    if (opened && opened.files && typeof opened.forEach === 'function') {
      zip = zipFile as HitsoundZip;
    } else {
      const { default: JSZip } = await import('jszip');
      zip = await JSZip.loadAsync(zipFile as Blob | ArrayBuffer);
      compressedSize = (zipFile as Partial<Blob>).size || (zipFile as Partial<ArrayBuffer>).byteLength || 0;
    }

    // Check for zip bombs BEFORE extracting, though only a zip opened here has a size
    if (compressedSize > 0) {
      validateZipSafety(zip as Parameters<typeof validateZipSafety>[0]);
    }

    const fileNames = Object.keys(zip.files);

    const foundBasenames = new Map<string, { filename: string; extension: string }>();

    fileNames.forEach(filename => {
      if (filename.endsWith('/')) return;

      const pathParts = filename.split('/');
      const justFilename = pathParts[pathParts.length - 1];

      const lastDotIndex = justFilename.lastIndexOf('.');
      if (lastDotIndex === -1) return;

      const basename = justFilename.substring(0, lastDotIndex);
      const extension = justFilename.substring(lastDotIndex);

      // A standard hitsound, or a numbered one (`normal-hitnormal47`)
      if (isLoadableHitsoundBasename(basename) && HITSOUND_FORMATS.includes(extension)) {
        if (!foundBasenames.has(basename) ||
            HITSOUND_FORMATS.indexOf(extension) < HITSOUND_FORMATS.indexOf(foundBasenames.get(basename)!.extension)) {
          foundBasenames.set(basename, { filename, extension });
        }
      }
    });

    const missingBasenames = REQUIRED_HITSOUND_BASENAMES.filter(
      basename => !foundBasenames.has(basename)
    );

    if (missingBasenames.length > 0) {
      console.warn(`Hitsound pack is missing sounds, falling back to defaults: ${missingBasenames.join(', ')}`);
    }

    if (foundBasenames.size === 0) {
      throw new Error('No valid hitsound files found in the package');
    }

    m.customHitsounds.clear();
    m.customHitsoundFiles.clear();
    m.holdLoopSounds.clear();

    const failedFiles: string[] = [];
    const loadPromises = Array.from(foundBasenames.entries()).map(async ([basename, { filename, extension }]) => {
      let arrayBuffer: ArrayBuffer | undefined;
      try {
        const file = zip.file(filename)!;
        arrayBuffer = (await file.async('arraybuffer')) as ArrayBuffer;
        m.customHitsoundFiles.set(basename, { extension, data: arrayBuffer });

        let audioBuffer: AudioBuffer;

        if (arrayBuffer.byteLength < 100) {
          audioBuffer = m.createSilentBuffer();
        } else {
          try {
            audioBuffer = await m.audioContext!.decodeAudioData(arrayBuffer.slice(0));
          } catch (decodeError) {
            // A tiny file that won't decode is treated as meant to be silent
            if (arrayBuffer.byteLength < 1000 || (extension === '.ogg' && arrayBuffer.byteLength < 10000)) {
              audioBuffer = m.createSilentBuffer();
            } else {
              throw decodeError;
            }
          }
        }

        if (basename.includes('sliderslide')) {
          m.holdLoopSounds.set(sliderslideSampleSet(basename), audioBuffer);
        } else {
          m.customHitsounds.set(basename, audioBuffer);
        }
      } catch (error) {
        // A file under 1 KB that fails is treated as meant to be silent
        if (!arrayBuffer || arrayBuffer.byteLength >= 1000) {
          console.error(error);
          failedFiles.push(filename);
        }
      }
    });

    await Promise.all(loadPromises);

    if (failedFiles.length > 0) {
      throw new Error(`Failed to load some audio files: ${failedFiles.join(', ')}. Please check the file format.`);
    }

    m.updateActiveSounds();

    return { success: true, loaded: foundBasenames.size, total: foundBasenames.size };
  } catch (error) {
    console.error(error);
    return { success: false, error: (error as Error).message };
  }
}
