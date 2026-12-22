// The skin's sounds, kept out of skinUtils so canvas drawing still imports in node tests

import { soundManager, effectSoundVolume } from './soundManager';
import hitsoundManager from './hitsoundManager';
import type { HitsoundZip } from './hitsounds/customHitsoundLoader';

// The sounds a skin can have, with each one's default volume
type SkinSoundName =
  | 'hitsound' | 'typesound' | 'correctsound' | 'burstsound' | 'combobreak' | 'applause' | 'failsound' | 'buttonsound';

const DEFAULT_VOLUMES: Record<SkinSoundName, number> = {
  hitsound: 1, typesound: 0.8, correctsound: 0.9, burstsound: 0.8,
  combobreak: 1, applause: 1, failsound: 1, buttonsound: 0.7,
};
const isSkinSound = (name: string): name is SkinSoundName => Object.hasOwn(DEFAULT_VOLUMES, name);

// What this reads from SkinProvider's skin context
export interface SkinAudioSource {
  getSoundUrl?: (soundName: string) => string | null | undefined;
  activeSkin?: { type?: string; parser?: { hitsounds?: Record<string, string> } | null } | null;
}

// An <audio> element, or the Web Audio source soundManager started
let currentApplauseAudio: HTMLAudioElement | AudioBufferSourceNode | null = null;

export const playSoundWithSkin = (soundName: SkinSoundName | (string & {}), skinData: SkinAudioSource | null = null) => {
  const customSoundUrl = skinData?.getSoundUrl?.(soundName);

  if (customSoundUrl) {
    const audio = new Audio(customSoundUrl);
    audio.volume = effectSoundVolume(soundName) / 100;
    audio.play().catch(err => console.error(err));

    if (soundName === 'applause') currentApplauseAudio = audio;
    return;
  }

  if (!isSkinSound(soundName)) return;
  const playing = soundManager.playSound(soundName, DEFAULT_VOLUMES[soundName]);
  if (soundName === 'applause' && playing) currentApplauseAudio = playing.source;
};

export const loadSkinHitsounds = async (skinData: SkinAudioSource | null | undefined) => {
  if (!skinData || skinData.activeSkin?.type !== 'rts' || !skinData.activeSkin?.parser) {
    hitsoundManager.clearCustomHitsounds();
    return;
  }

  const parser = skinData.activeSkin.parser;
  if (!parser.hitsounds || Object.keys(parser.hitsounds).length === 0) {
    hitsoundManager.clearCustomHitsounds();
    return;
  }

  const mockZip: HitsoundZip & { files: Record<string, object> } = {
    files: {},
    file: (filename) => {
      const hitsoundUrl = parser.hitsounds![filename.replace(/\.(wav|ogg|mp3|m4a)$/, '')];
      if (!hitsoundUrl) return null;

      return {
        async: async (type: string) => {
          if (type === 'arraybuffer') {
            const response = await fetch(hitsoundUrl);
            return await response.arrayBuffer();
          }
        }
      };
    },
    forEach: () => {
    }
  };

  Object.keys(parser.hitsounds).forEach(hitsoundName => {
    mockZip.files[`${hitsoundName}.wav`] = {};
  });

  await hitsoundManager.loadCustomHitsounds(mockZip);
};

export const stopApplauseSound = () => {
  if (currentApplauseAudio) {
    try {
      if ('pause' in currentApplauseAudio) {
        currentApplauseAudio.pause();
        currentApplauseAudio.currentTime = 0;
      } else {
        currentApplauseAudio.stop();
      }
    } catch {
      // Already stopped, so ignore it
    }
    currentApplauseAudio = null;
  }
};
