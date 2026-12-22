// Keeps track of every hold loop sound that's playing, so they can all be stopped

import type { HoldLoopSound } from './hitsoundManager';

// A playing loop, or any part of one (stopLoop stops whichever nodes it has)
type TrackedLoopSource = Partial<HoldLoopSound> | null | undefined;

// Hold notes are tracked by their id
type LoopId = string | number;

interface ActiveLoop {
  source: TrackedLoopSource;
}

class HoldLoopManager {
  activeLoops = new Map<LoopId, ActiveLoop>();
  audioContext: AudioContext | null = null;

  initialize(audioContext: AudioContext) {
    this.audioContext = audioContext;
  }

  startLoop(noteId: LoopId, loopSource: TrackedLoopSource): boolean {
    // Tracked even before initialize(), or an untracked loop plays until its source ends
    this.stopLoop(noteId);

    this.activeLoops.set(noteId, { source: loopSource });

    return true;
  }

  // Gives a playing loop a new key without restarting it
  moveLoop(fromId: LoopId, toId: LoopId): boolean {
    const loop = this.activeLoops.get(fromId);
    if (!loop || fromId === toId) return false;
    this.activeLoops.delete(fromId);
    this.stopLoop(toId);
    this.activeLoops.set(toId, loop);
    return true;
  }

  stopLoop(noteId: LoopId): boolean {
    const loop = this.activeLoops.get(noteId);
    if (!loop) {
      return false;
    }

    // Remove it FIRST so this can't run again for it
    this.activeLoops.delete(noteId);

    // Stops at once, the same as stop(0)
    const now = this.audioContext ? this.audioContext.currentTime : 0;
    const { source, gainNode } = loop.source || {};
    if (source) {
      try { source.stop(now); } catch { /* already stopped */ }
      try { source.disconnect(); } catch { /* already disconnected */ }
    }
    if (gainNode) {
      try {
        if (this.audioContext) gainNode.gain.setValueAtTime(0, now);
        gainNode.disconnect();
      } catch {
        // Already disconnected
      }
    }

    return true;
  }

  stopAllLoops() {
    for (const noteId of Array.from(this.activeLoops.keys())) {
      this.stopLoop(noteId);
    }
  }
}

export const holdLoopManager = new HoldLoopManager();