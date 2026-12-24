// Game sound effects, separate from the main audio track

import settingsManager from './settingsManager';

type GameSoundName =
  | 'hitsound' | 'typesound' | 'correctsound' | 'burstsound'
  | 'combobreak' | 'applause' | 'failsound' | 'buttonsound';

// A playing sound, so the caller can stop or fade it
interface PlayingSound {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
}

// Each sound's file under /sounds/
const SOUND_FILES: Record<GameSoundName, string> = {
  hitsound: 'hitsound.wav',
  typesound: 'typesound.wav', // A correct letter in a typing section
  correctsound: 'correctsound.mp3', // A typing section finished
  burstsound: 'burstsound.ogg',
  combobreak: 'combobreak.mp3',
  applause: 'applause.mp3', // A map finished
  failsound: 'failsound.mp3',
  buttonsound: 'buttonsound.ogg',
};

// The effect sounds (fail, applause, combo break, typing, buttons) are on the button volume,
// as they always were, so a player who mutes hitsounds still hears them
// Only a skin's hitsound is on the hitsound volume, like the hitsounds hitsoundManager plays
export function effectSoundVolume(soundName: string): number {
  return soundName === 'hitsound'
    ? settingsManager.getEffectiveHitsoundVolume() : settingsManager.getEffectiveButtonVolume();
}

class SoundManager {
  audioContext: BaseAudioContext | null = null;
  sounds: Partial<Record<GameSoundName, AudioBuffer>> = {};
  isInitialized = false;

  async init(audioContext: BaseAudioContext): Promise<boolean> {
    if (this.isInitialized) return true;

    try {
      this.audioContext = audioContext;
      await this.loadAllSounds();
      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  async loadAllSounds(): Promise<void> {
    await Promise.all(Object.entries(SOUND_FILES).map(async ([name, file]) => {
      if (this.sounds[name as GameSoundName]) return;
      // A sound that fails to load gets left out, and gameplay carries on without it
      try {
        const response = await fetch(`/sounds/${file}`);
        if (response.ok) this.sounds[name as GameSoundName] = await this.audioContext!.decodeAudioData(await response.arrayBuffer());
      } catch {
        // Same as above
      }
    }));
  }

  playSound(soundName: GameSoundName, volume = 1.0): PlayingSound | null {
    if (!this.isInitialized || !this.audioContext || !this.sounds[soundName]) {
      return null;
    }

    try {
      const source = this.audioContext.createBufferSource();
      const gainNode = this.audioContext.createGain();

      source.buffer = this.sounds[soundName];

      const finalVolume = (effectSoundVolume(soundName) / 100) * volume;
      gainNode.gain.setValueAtTime(finalVolume, this.audioContext.currentTime);

      source.connect(gainNode);
      gainNode.connect(this.audioContext.destination);

      source.start();

      return { source, gainNode };
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  playCorrectsound(): PlayingSound | null {
    return this.playSound('correctsound', 0.9);
  }

  playButtonsound(): PlayingSound | null {
    return this.playSound('buttonsound', 0.7);
  }

  // Keeps the decoded sounds, which play on the next context too, even offline
  dispose(): void {
    this.audioContext = null;
    this.isInitialized = false;
  }
}

export const soundManager = new SoundManager();
