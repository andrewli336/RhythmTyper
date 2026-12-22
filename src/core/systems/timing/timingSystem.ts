// The metronome, with a stressed downbeat, and looking up timing points

import type { TimingPoint } from '../../../types/notes';
import { bisect } from '../../../lib/utils/bisect';

export interface BeatInfo {
  timingPoint: TimingPoint;
  beatNumber: number;
  beatProgress: number;
  beatInBar: number;
  isDownbeat: boolean;
  nextBeatTime: number;
  playbackRate: number;
}

class TimingSystem {
  audioContext: AudioContext | null = null;
  metronomeEnabled = false;
  downbeatEnabled = true;
  tickVolume = 0.9;
  lastBeatNumber = -1;
  isPlaying = false;
  onBeatCallback: ((beatInfo: BeatInfo) => void) | null = null;
  _cachedSortedPoints: TimingPoint[] | null = null;
  _cachedPointsSource: readonly TimingPoint[] | null = null;

  async init(audioContext: AudioContext): Promise<void> {
    this.audioContext = audioContext;
  }

  // A 0.1s sine blip, higher and louder on a stressed downbeat
  playTick(isDownbeat = false): void {
    const ctx = this.audioContext;
    if (!ctx || !this.metronomeEnabled) return;
    const stressed = isDownbeat && this.downbeatEnabled;
    const volume = stressed ? this.tickVolume * 1.2 : this.tickVolume;
    const duration = 0.1;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.setValueAtTime(stressed ? 1000 : 800, ctx.currentTime);
    oscillator.type = 'sine';

    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + duration);
  }

  setDownbeatEnabled(enabled: boolean): void {
    this.downbeatEnabled = enabled;
  }

  getCurrentTimingPoint(timingPoints: readonly TimingPoint[] | null | undefined, currentTime: number): TimingPoint {
    if (!timingPoints || timingPoints.length === 0) {
      return { bpm: 120, time: 0, timeSignature: [4, 4] };
    }

    // Only re-sort when the source array changes, since this runs every frame
    if (this._cachedPointsSource !== timingPoints) {
      this._cachedSortedPoints = [...timingPoints].sort((a, b) => a.time - b.time);
      this._cachedPointsSource = timingPoints;
    }

    const sortedPoints = this._cachedSortedPoints!;

    // The last point at or before currentTime, or the first one if they're all after it
    return sortedPoints[Math.max(0, bisect(sortedPoints, point => point.time <= currentTime) - 1)];
  }

  calculateBeatInfo(timingPoints: readonly TimingPoint[] | null | undefined, currentTime: number, playbackRate = 1.0): BeatInfo {
    const timingPoint = this.getCurrentTimingPoint(timingPoints, currentTime);

    const offsetSeconds = timingPoint.time;
    const adjustedTime = currentTime - offsetSeconds;

    // (60 / BPM) * (4 / denominator), so 4/4 counts quarter notes and 3/8 counts eighth notes
    const [beatsPerBar, denominator] = timingPoint.timeSignature || [4, 4];
    const beatDuration = (60 / timingPoint.bpm) * (4 / denominator);

    const beatNumber = Math.floor(adjustedTime / beatDuration);

    const beatProgress = (adjustedTime % beatDuration) / beatDuration;

    const beatInBar = beatNumber % beatsPerBar;

    return {
      timingPoint,
      beatNumber,
      beatProgress,
      beatInBar,
      isDownbeat: beatInBar === 0,
      nextBeatTime: offsetSeconds + (beatNumber + 1) * beatDuration,
      playbackRate: playbackRate
    };
  }

  // Start and stop leave metronomeEnabled alone, since that's the user's setting
  startMetronome(): void {
    this.isPlaying = true;
    this.lastBeatNumber = -1;
  }

  stopMetronome(): void {
    this.isPlaying = false;
    this.lastBeatNumber = -1;
  }

  // `beatInfo` is this frame's, already worked out (GameLoop)
  update(beatInfo: BeatInfo | null | undefined): void {
    if (!this.isPlaying || !this.metronomeEnabled) return;
    if (!beatInfo) return;

    if (beatInfo.beatNumber !== this.lastBeatNumber && beatInfo.beatNumber >= 0) {
      this.playTick(beatInfo.isDownbeat);
      this.lastBeatNumber = beatInfo.beatNumber;

      if (this.onBeatCallback) {
        this.onBeatCallback(beatInfo);
      }
    }
  }

  setMetronomeEnabled(enabled: boolean): void {
    this.metronomeEnabled = enabled;
  }

  setTickVolume(volume: number): void {
    this.tickVolume = Math.max(0, Math.min(1, volume));
  }

  setBeatCallback(callback: ((beatInfo: BeatInfo) => void) | null): void {
    this.onBeatCallback = callback;
  }
}

export const timingSystem = new TimingSystem();