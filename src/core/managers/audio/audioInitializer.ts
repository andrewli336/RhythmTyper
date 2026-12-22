// audioManager's setup and audio loading

import { timingSystem } from '../../systems/timing/timingSystem';
import { soundManager } from '../soundManager';
import { decodeSongAudio } from '../../systems/audio/audioUtils';
import { generateWaveform } from '../../../lib/utils/audio/waveformGenerator';
// The worklet's source as a string, which the Vite build minifies and strips of console calls
import workletCode from '../../../../vendor/soundtouch/scheduled-soundtouch-worklet.js?raw';
import type { AudioManager } from '../audioManager';

// Safari before 14.1 only has the prefixed constructor
type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

interface LoadedAudioInfo {
  duration: number;
  sampleRate: number;
  channels: number;
}

export class AudioInitializer {
  manager: AudioManager;

  constructor(audioManagerRef: AudioManager) {
    this.manager = audioManagerRef;
  }

  async init(): Promise<boolean> {
    try {
      if (!this.manager.audioContext || this.manager.audioContext.state === 'closed') {
        this.manager.audioContext = new (window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext!)({
          latencyHint: 'interactive',
          sampleRate: 48000  // Use 48kHz to get around a browser bug with playbackRate < 1.0 and resampling
        });
      }

      if (this.manager.audioContext.state === 'suspended') {
        await this.manager.audioContext.resume();
      }

      await this.initAudioProcessing();

      // The SoundTouch worklet, for playback that keeps its pitch
      await this.initSoundTouchWorklet();

      await timingSystem.init(this.manager.audioContext!);

      await soundManager.init(this.manager.audioContext);

      const { default: hitsoundManager } = await import('../hitsoundManager');
      const { default: settingsManager } = await import('../settingsManager');
      await hitsoundManager.initialize(this.manager.audioContext!);

      hitsoundManager.setGlobalVolume(settingsManager.getEffectiveHitsoundVolume());

      const { holdLoopManager } = await import('../holdLoopManager');
      holdLoopManager.initialize(this.manager.audioContext!);

      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  // init() runs on every menu or editor mount, so keep this context's gain node or a
  // playing song ends up out of the volume controls' reach
  async initAudioProcessing() {
    try {
      const m = this.manager;
      const volume = m.getPlaybackMusicGain();
      if (m.gainNode && m.gainNode.context === m.audioContext) {
        m.gainNode.gain.setValueAtTime(volume, m.audioContext!.currentTime);
        return;
      }
      m.gainNode = m.audioContext!.createGain();
      m.gainNode.gain.value = volume;
    } catch (error) {
      console.error(error);
    }
  }

  async initSoundTouchWorklet() {
    if (this.manager.workletReady && this.manager.workletContext === this.manager.audioContext) {
      return;
    }
    this.manager.workletContext = this.manager.audioContext;
    try {
      const blob = new Blob([workletCode], { type: 'application/javascript' });
      const workletUrl = URL.createObjectURL(blob);
      await this.manager.audioContext!.audioWorklet.addModule(workletUrl);
      URL.revokeObjectURL(workletUrl);
      this.manager.workletReady = true;
    } catch (err) {
      if ((err as Error).name === 'NotSupportedError' && (err as Error).message.includes('already registered')) {
        this.manager.workletReady = true;
        return;
      }
      console.error(err);
      this.manager.workletReady = false;
    }
  }

  async loadAudioFile(file: Blob): Promise<LoadedAudioInfo> {
    // The token stops an earlier load, or its waveform, from overwriting a later one
    const loadToken = (this.manager._waveformToken || 0) + 1;
    this.manager._waveformToken = loadToken;
    if (!this.manager.audioContext) {
      const initialized = await this.init();
      if (!initialized) throw new Error('Failed to initialize audio context');
    }

    try {
      // Gameplay gives audioManager the song's blob URL to own and revoke
      if (this.manager.audioUrl) {
        URL.revokeObjectURL(this.manager.audioUrl);
        this.manager.audioUrl = null;
      }
      this.manager.audioBuffer = null;
      this.manager.loadedFile = null;
      this.manager.waveformPeaks = null;
      this.manager.waveformBucketSize = 0;
      this.manager.waveformSampleRate = 0;
      this.manager.waveformDuration = 0;
      this.manager.waveformPending = false;

      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer: AudioBuffer = await decodeSongAudio(this.manager.audioContext!, arrayBuffer);
      if (this.manager._waveformToken !== loadToken) {
        return { duration: audioBuffer.duration, sampleRate: audioBuffer.sampleRate, channels: audioBuffer.numberOfChannels };
      }

      this.manager.audioBuffer = audioBuffer;
      this.manager.duration = this.manager.audioBuffer!.duration;
      // So the editor can tell whether switching difficulty needs a different song
      this.manager.loadedFile = file;

      // The waveform builds in the background
      this.manager.waveformPending = true;
      this.manager.waveformDuration = audioBuffer.duration;
      generateWaveform(audioBuffer).then(({ peaks, bucketSize, sampleRate }) => {
        if (this.manager._waveformToken !== loadToken) return;
        this.manager.waveformPeaks = peaks;
        this.manager.waveformBucketSize = bucketSize;
        this.manager.waveformSampleRate = sampleRate;
        this.manager.waveformPending = false;
      }).catch(err => {
        if (this.manager._waveformToken !== loadToken) return;
        console.error(err);
        this.manager.waveformPending = false;
      });

      this.manager.reset();

      return {
        duration: this.manager.duration, sampleRate: this.manager.audioBuffer!.sampleRate,
        channels: this.manager.audioBuffer!.numberOfChannels
      };
    } catch (error) {
      console.error(error);
      throw new Error('Failed to decode audio file. Please ensure it\'s a valid audio format.');
    }
  }
}
