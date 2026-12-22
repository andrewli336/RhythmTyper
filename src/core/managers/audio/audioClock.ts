// Turns the audio context's time into a smooth clock
// The raw value only moves once per audio buffer, so we track the largest gap between it and
// performance.now() and add that gap to any performance.now() time
// A stale reading only makes the gap smaller, so the largest one is the freshest
// Output latency isn't added, so the player's offsets keep their meaning

// The gap is tracked in windows of this length, and a read takes the larger of this window's
// and the last window's, so slow drift of about 0.1ms a second never builds up
const WINDOW_MS = 2000;
// Longer than any audio buffer, so an estimate further ahead than this means the audio
// stalled or was suspended, and tracking starts over
const MAX_AHEAD_SEC = 0.05;

interface ClockSource {
  readonly currentTime: number;
  readonly state?: AudioContextState;
}

export class AudioClock {
  private source: ClockSource | null = null;
  private currentMax = -Infinity;
  private previousMax = -Infinity;
  private windowStart = -Infinity;

  reset(): void {
    this.currentMax = -Infinity;
    this.previousMax = -Infinity;
    this.windowStart = -Infinity;
  }

  private sample(raw: number, nowMs: number): void {
    if (nowMs - this.windowStart > WINDOW_MS) {
      // A window that ended a long time ago doesn't tell us anything about now
      this.previousMax = nowMs - this.windowStart > 2 * WINDOW_MS ? -Infinity : this.currentMax;
      this.currentMax = -Infinity;
      this.windowStart = nowMs;
    }
    const offset = raw * 1000 - nowMs;
    if (offset > this.currentMax) this.currentMax = offset;
  }

  // The context time (seconds) at `perfMs`, a performance.now() time at or before `nowMs`
  contextTimeAt(source: ClockSource, perfMs: number, nowMs: number = performance.now()): number {
    if (source !== this.source) {
      this.source = source;
      this.reset();
    }
    const raw = source.currentTime;
    // A suspended or closed context's clock doesn't move, so there's nothing to smooth
    if (source.state !== undefined && source.state !== 'running') {
      this.reset();
      return raw;
    }
    this.sample(raw, nowMs);
    let offset = Math.max(this.currentMax, this.previousMax);
    if ((nowMs + offset) / 1000 - raw > MAX_AHEAD_SEC) {
      this.reset();
      this.sample(raw, nowMs);
      offset = this.currentMax;
    }
    return (Math.min(perfMs, nowMs) + offset) / 1000;
  }
}
