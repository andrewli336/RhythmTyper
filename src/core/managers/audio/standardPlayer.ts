// AudioBufferSourceNode playback for audioManager (doesn't keep the pitch)

import { timingSystem } from '../../systems/timing/timingSystem';
import type { AudioManager } from '../audioManager';

// preservesPitch is an HTMLMediaElement property, checked here in case a browser has it anyway
type PitchPreservingSource = AudioBufferSourceNode & { preservesPitch: boolean };

export class StandardPlayer {
  manager: AudioManager;

  constructor(audioManagerRef: AudioManager) {
    this.manager = audioManagerRef;
  }

  playStandard(startOffset = 0): boolean {
    this.manager.source = this.manager.audioContext!.createBufferSource();
    this.manager.source.buffer = this.manager.audioBuffer;
    this.manager.source.playbackRate.setValueAtTime(this.manager.playbackRate, this.manager.audioContext!.currentTime);

    if ('preservesPitch' in this.manager.source) {
      (this.manager.source as PitchPreservingSource).preservesPitch = this.manager.preservePitch;
    }

    this.manager.source.connect(this.manager.gainNode!);
    this.manager.gainNode!.connect(this.manager.audioContext!.destination);

    let offset = this.manager.isPaused ? this.manager.pauseTime : startOffset;

    if (offset >= this.manager.audioBuffer!.duration) {
      offset = 0;
    }

    const startDelay = 0.01;
    const actualStartTime = this.manager.audioContext!.currentTime + startDelay;

    try {
      this.manager.source.start(actualStartTime, offset);
      // startTime is in real time, so divide the audio offset by the rate
      this.manager.startTime = actualStartTime - (offset / this.manager.playbackRate);
      this.manager.currentOffset = 0; // Already built into startTime
      this.manager.isPlaying = true;
      this.manager.isPaused = false;
      this.manager.audioEndedNaturally = false;
    } catch (error) {
      console.error(error);
      this.manager.isPlaying = false;
      this.manager.isPaused = false;
      return false;
    }

    if (this.manager.metronomeEnabled) {
      this.manager.startMetronome();
    }

    this.manager.source!.onended = () => {
      if (this.manager.isPlaying) {
        // Keep isPlaying so time keeps moving for notes after the audio; the map end check ends the game
        timingSystem.stopMetronome();

        this.manager.audioEndedNaturally = true;
      }
    };

    this.manager.startTimeTracking();

    setTimeout(() => {
      if (this.manager.isPlaying && this.manager.onTimeUpdate) {
        const state = this.manager.getPlaybackState();
        this.manager.onTimeUpdate(state);
      }
    }, 100);

    return true;
  }
}
