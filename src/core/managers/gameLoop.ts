// The one requestAnimationFrame loop, running subscribers lowest priority first with one shared beatInfo

import { audioManager } from './audioManager';
import { timingSystem } from '../systems/timing/timingSystem';
import settingsManager from './settingsManager';
import type { BeatInfo } from '../systems/timing/timingSystem';

// What a frame reads, the same object every frame, so read it but don't keep it
interface FrameData {
  timestamp: number;
  currentTime: number;
  beatInfo: BeatInfo | null;
  playbackRate: number;
}

type FrameCallback = (frameData: FrameData) => void;

interface Subscriber {
  callback: FrameCallback;
  priority: number;
}

class GameLoop {
  isRunning: boolean;
  rafId: number | null;
  lastFrameTime: number;
  subscribers: Map<string, Subscriber>;
  _sortedSubscribers: [string, Subscriber][];
  _subscribersDirty: boolean;
  _frameData: FrameData;
  _boundUpdate: FrameRequestCallback;

  constructor() {
    this.isRunning = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    this.subscribers = new Map();

    this._sortedSubscribers = [];
    this._subscribersDirty = true;

    this._frameData = {
      timestamp: 0,
      currentTime: 0,
      beatInfo: null,
      playbackRate: 1
    };

    this._boundUpdate = this.update.bind(this);
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this._boundUpdate);
  }

  stop() {
    this.isRunning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  subscribe(id: string, callback: FrameCallback, priority = 0) {
    this.subscribers.set(id, { callback, priority });
    this._subscribersDirty = true;
    this.start();
  }

  unsubscribe(id: string) {
    this.subscribers.delete(id);
    this._subscribersDirty = true;

    // subscribe() starts it again
    if (this.subscribers.size === 0) {
      this.stop();
    }
  }

  hasSubscriber(id: string): boolean {
    return this.subscribers.has(id);
  }

  update(timestamp: number) {
    if (!this.isRunning) return;

    this.rafId = requestAnimationFrame(this._boundUpdate);

    // 0 is unlimited
    const frameRateCap = settingsManager.get('performance.frameRateCap') || 0;

    if (frameRateCap > 0) {
      const elapsed = timestamp - this.lastFrameTime;
      const targetFrameTime = 1000 / frameRateCap;
      if (elapsed < targetFrameTime) {
        return;
      }
      // Take off the remainder so the cap doesn't drift against RAF timing
      this.lastFrameTime = timestamp - (elapsed % targetFrameTime);
    } else {
      this.lastFrameTime = timestamp;
    }

    const currentTime = audioManager.getCurrentTime();
    const playbackRate = audioManager.getPlaybackRate();

    let beatInfo = null;
    const timingPoints = audioManager.currentTimingPoints;
    if (timingPoints && timingPoints.length > 0) {
      beatInfo = timingSystem.calculateBeatInfo(timingPoints, currentTime, playbackRate);
    }

    this._frameData.timestamp = timestamp;
    this._frameData.currentTime = currentTime;
    this._frameData.beatInfo = beatInfo;
    this._frameData.playbackRate = playbackRate;

    if (this.subscribers.size > 0) {
      if (this._subscribersDirty) {
        this._sortedSubscribers = [...this.subscribers.entries()]
          .sort((a, b) => a[1].priority - b[1].priority);
        this._subscribersDirty = false;
      }

      for (const [, { callback }] of this._sortedSubscribers) {
        try {
          callback(this._frameData);
        } catch (error) {
          // One broken subscriber shouldn't stop the rest from running
          console.error(error);
        }
      }
    }
  }
}

export const gameLoop = new GameLoop();
