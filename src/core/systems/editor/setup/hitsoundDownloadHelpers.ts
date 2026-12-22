import { downloadFile } from '../../../../lib/utils/downloadFile';
import type JSZipType from 'jszip';
import type { StateSetter } from '../editorDocument';

// The editor's text-input values, keyed by field
export type InputValues = Record<string, string>;

const REQUIRED_HITSOUND_FILES = [
  'normal-hitnormal.wav', 'normal-hitclap.wav', 'normal-hitwhistle.wav', 'normal-hitfinish.wav',
  'soft-hitnormal.wav', 'soft-hitclap.wav', 'soft-hitwhistle.wav', 'soft-hitfinish.wav',
  'drum-hitnormal.wav', 'drum-hitclap.wav', 'drum-hitwhistle.wav', 'drum-hitfinish.wav',
  'normal-sliderslide.wav', 'soft-sliderslide.wav', 'drum-sliderslide.wav'
];

async function createHitsoundsZip(hitsoundManager: { exportDefaultHitsoundsZip: () => Promise<Blob> }, JSZip: typeof JSZipType): Promise<Blob> {
  const zip = new JSZip();
  const hitsoundsZip = await JSZip.loadAsync(await hitsoundManager.exportDefaultHitsoundsZip());
  for (const filename of REQUIRED_HITSOUND_FILES) {
    const file = hitsoundsZip.file(filename);
    if (file) zip.file(filename, await file.async('uint8array'));
  }

  return zip.generateAsync({ type: 'blob' });
}

function setTemporaryMessage(setInputValues: StateSetter<InputValues>, message: string): void {
  setInputValues(prev => ({ ...prev, customHitsoundsMessage: message }));
  setTimeout(() => {
    setInputValues(prev => ({ ...prev, customHitsoundsMessage: '' }));
  }, 3000);
}

export async function downloadDefaultHitsounds(setInputValues: StateSetter<InputValues>): Promise<void> {
  try {
    const { default: hitsoundManager } = await import('../../../managers/hitsoundManager');
    const { default: JSZip } = await import('jszip');

    const blob = await createHitsoundsZip(hitsoundManager, JSZip);
    downloadFile(blob, 'default-hitsounds.zip');
    setTemporaryMessage(setInputValues, 'Default hitsounds downloaded!');
  } catch (error) {
    console.error(error);
    setTemporaryMessage(setInputValues, 'Error downloading default hitsounds');
  }
}
