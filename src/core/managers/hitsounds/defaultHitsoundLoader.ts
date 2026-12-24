// Loads the built-in hitsound set (public/hitsounds/) into hitsoundManager, skipping what's already there
import { sliderslideSampleSet } from './customHitsoundLoader';
import type { HitsoundManager } from '../hitsoundManager';

const BUILT_IN_FILES = [
  'normal-hitnormal.ogg', 'normal-hitclap.wav', 'normal-hitwhistle.ogg', 'normal-hitfinish.ogg',
  'soft-hitnormal.ogg', 'soft-hitclap.ogg', 'soft-hitwhistle.ogg', 'soft-hitfinish.ogg',
  'drum-hitnormal.ogg', 'drum-hitclap.ogg', 'drum-hitwhistle.wav', 'drum-hitfinish.ogg',
  'normal-sliderslide.wav', 'soft-sliderslide.wav', 'drum-sliderslide.wav',
];

export async function loadDefaultHitsounds(m: HitsoundManager) {
  await Promise.all(BUILT_IN_FILES.map(async (file) => {
    const basename = file.split('.')[0];
    const [sounds, key] = basename.includes('sliderslide')
      ? [m.defaultHoldLoops, sliderslideSampleSet(basename)]
      : [m.defaultHitsounds, basename];
    if (sounds.has(key)) return;

    // A sound that fails to load gets left out, and gameplay carries on without it
    try {
      const response = await fetch(`/hitsounds/${file}`);
      if (response.ok) sounds.set(key, await m.audioContext!.decodeAudioData(await response.arrayBuffer()));
    } catch {
      // Same as above
    }
  }));
}
