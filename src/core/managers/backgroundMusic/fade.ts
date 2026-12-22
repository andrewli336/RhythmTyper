// Volume fades on backgroundMusicManager's current element, in 20ms steps
import type { BackgroundMusicManager } from '../backgroundMusicManager';

export function fadeToVolume(m: BackgroundMusicManager, targetVolume: number, duration = 1000,
  onComplete: (() => void) | null = null) {
  clearFade(m);

  if (!m.currentAudio) {
    if (onComplete) onComplete();
    return;
  }

  const startVolume = m.currentAudio.volume;
  const volumeDiff = targetVolume - startVolume;
  const steps = Math.max(1, Math.floor(duration / 20));
  const volumeStep = volumeDiff / steps;
  let currentStep = 0;

  m.fadeInterval = setInterval(() => {
    currentStep++;

    if (!m.currentAudio || currentStep >= steps) {
      if (m.currentAudio) {
        m.currentAudio.volume = targetVolume;
      }
      clearFade(m);
      if (onComplete) onComplete();
      return;
    }

    try {
      m.currentAudio.volume = Math.max(0, Math.min(1, startVolume + (volumeStep * currentStep)));
    } catch {
      clearFade(m);
      if (onComplete) onComplete();
    }
  }, 20);
}

export function clearFade(m: BackgroundMusicManager) {
  if (m.fadeInterval) {
    clearInterval(m.fadeInterval);
    m.fadeInterval = null;
  }
}
