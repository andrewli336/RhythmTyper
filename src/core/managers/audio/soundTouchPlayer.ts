// SoundTouch playback that keeps the pitch, for audioManager

import { timingSystem } from '../../systems/timing/timingSystem';
import { createScheduledSoundTouchNode } from '../../../../vendor/soundtouch/scheduled-soundtouch-audio-node';
import type { AudioManager } from '../audioManager';

export class SoundTouchPlayer {
  manager: AudioManager;

  constructor(audioManagerRef: AudioManager) {
    this.manager = audioManagerRef;
  }

  // Used by both playSoundTouch and the scheduled start in schedulePlay
  connectSoundTouchNode() {
    this.manager.soundTouchNode = createScheduledSoundTouchNode(
      this.manager.audioContext!,
      this.manager.audioBuffer!
    );

    this.manager.soundTouchNode.tempo = this.manager.playbackRate;
    this.manager.soundTouchNode.pitch = 1.0;

    this.manager.soundTouchNode.connect(this.manager.gainNode!);
    this.manager.gainNode!.connect(this.manager.audioContext!.destination);
  }

  async playSoundTouch(startOffset = 0): Promise<boolean> {
    if (!this.manager.audioBuffer || !this.manager.audioContext || !this.manager.workletReady) {
      throw new Error('SoundTouch not ready: audioBuffer, audioContext, or worklet not available');
    }

    try {
      this.connectSoundTouchNode();

      let offset = this.manager.isPaused ? this.manager.pauseTime : startOffset;

      if (offset >= this.manager.audioBuffer.duration) {
        offset = 0;
      }

      // Until the node starts, getCurrentTime() reads currentTime, so hold it at the start position
      this.manager.currentTime = offset;

      const node = this.manager.soundTouchNode!;
      const startPlayback = () => {
        // Give up if this node got replaced while we waited, or this poll starts the newer one twice
        if (this.manager.soundTouchNode !== node) {
          return;
        }
        if (!node.ready) {
          setTimeout(startPlayback, 50);
          return;
        }

        // Read the rate again, since a setPlaybackRate during the wait only updated playbackRate
        node.tempo = this.manager.playbackRate;

        const actualStartTime = this.manager.audioContext!.currentTime + 0.01;
        // The duration in output time, so it's divided by the tempo
        const adjustedDuration = (this.manager.duration - offset) / this.manager.playbackRate;
        this.manager.soundTouchNode!.start(
          actualStartTime, offset, adjustedDuration
        );

        this.manager.startTime = actualStartTime - (offset / this.manager.playbackRate);
        this.manager.currentOffset = 0;
        this.manager.isPlaying = true;
        this.manager.isPaused = false;
        this.manager.audioEndedNaturally = false;

        this.manager.soundTouchNode!.onended = () => {
          if (this.manager.isPlaying) {
            timingSystem.stopMetronome();
            this.manager.audioEndedNaturally = true;
          }
        };

        if (this.manager.metronomeEnabled) {
          this.manager.startMetronome();
        }

        this.manager.startTimeTracking();

        setTimeout(() => {
          if (this.manager.isPlaying && this.manager.onTimeUpdate) {
            const state = this.manager.getPlaybackState();
            this.manager.onTimeUpdate(state);
          }
        }, 100);
      };

      startPlayback();
      return true;
    } catch (error) {
      console.error(error);
      if (this.manager.soundTouchNode) {
        try {
          this.manager.soundTouchNode.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        this.manager.soundTouchNode = null;
      }
      throw error;
    }
  }
}
