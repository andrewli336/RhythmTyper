// Zips the hitsound pack in use (originals where kept, WAV otherwise) or the built-in set
import { REQUIRED_HITSOUND_BASENAMES } from '../../../constants/hitsoundConstants';
import { audioBufferToWav } from '../../../lib/utils/audio/audioBufferToWav';
import { sliderslideSampleSet } from './customHitsoundLoader';
import type { HitsoundManager } from '../hitsoundManager';
import type JSZip from 'jszip';

export async function exportHitsoundsZip(m: HitsoundManager): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  for (const [basename, { extension, data }] of m.customHitsoundFiles) {
    zip.file(`${basename}${extension}`, data);
  }

  addWavFiles(zip,
    REQUIRED_HITSOUND_BASENAMES.filter(basename => !m.customHitsoundFiles.has(basename)),
    basename => basename.includes('sliderslide')
      ? m.holdLoopSounds.get(sliderslideSampleSet(basename))
      : m.customHitsounds.get(basename) || m.defaultHitsounds.get(basename));

  return zip.generateAsync({ type: 'blob' });
}

export async function exportDefaultHitsoundsZip(m: HitsoundManager): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  addWavFiles(zip, REQUIRED_HITSOUND_BASENAMES,
    basename => basename.includes('sliderslide')
      ? m.defaultHoldLoops.get(sliderslideSampleSet(basename))
      : m.defaultHitsounds.get(basename));

  return zip.generateAsync({ type: 'blob' });
}

function addWavFiles(zip: JSZip, basenames: readonly string[], bufferFor: (basename: string) => AudioBuffer | undefined) {
  for (const basename of basenames) {
    const audioBuffer = bufferFor(basename);
    if (audioBuffer) {
      zip.file(`${basename}.wav`, audioBufferToWav(audioBuffer));
    }
  }
}
