// Loads the built-in hitsound set (public/hitsounds/) into hitsoundManager
import { REQUIRED_HITSOUND_BASENAMES, HITSOUND_FORMATS, HOLD_LOOP_SOUNDS } from '../../../constants/hitsoundConstants';
import type { HitsoundManager } from '../hitsoundManager';

const HITSOUND_FOLDER = '/hitsounds';

// Tries each HITSOUND_FORMATS extension for `basename`, or null if none load
async function loadFirstAvailable(m: HitsoundManager, folderPath: string, basename: string): Promise<AudioBuffer | null> {
  for (const format of HITSOUND_FORMATS) {
    try {
      const response = await fetch(`${folderPath}/${basename}${format}`);
      if (response.ok) {
        return await m.audioContext!.decodeAudioData(await response.arrayBuffer());
      }
    } catch {
      // Try the next format
    }
  }
  return null;
}

export async function loadDefaultHitsounds(m: HitsoundManager) {
  const folderPath = HITSOUND_FOLDER;

  await Promise.all(REQUIRED_HITSOUND_BASENAMES.map(async (basename) => {
    const audioBuffer = await loadFirstAvailable(m, folderPath, basename);
    if (audioBuffer) m.defaultHitsounds.set(basename, audioBuffer);
  }));
}

export async function loadHoldLoopSounds(m: HitsoundManager) {
  const loopSounds = [
    { key: HOLD_LOOP_SOUNDS.NORMAL, basename: 'normal-sliderslide' },
    { key: HOLD_LOOP_SOUNDS.SOFT, basename: 'soft-sliderslide' },
    { key: HOLD_LOOP_SOUNDS.DRUM, basename: 'drum-sliderslide' }
  ];
  const folderPath = HITSOUND_FOLDER;

  await Promise.all(loopSounds.map(async ({ key, basename }) => {
    const audioBuffer = await loadFirstAvailable(m, folderPath, basename);
    if (audioBuffer) m.defaultHoldLoops.set(key, audioBuffer);
  }));
}
