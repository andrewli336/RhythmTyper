// Timers that move a hit note from FADING to PROCESSED once its fade has been drawn
// They can be paused, keeping each timer's remaining time

export class NoteFadeCleanups {
  onFire: (noteId: string) => void;
  cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Absolute ms, so a pause can work out the time left
  cleanupFireAt = new Map<string, number>();
  _pausedCleanups = new Map<string, number>();

  constructor(onFire: (noteId: string) => void) {
    this.onFire = onFire;
  }

  schedule(noteId: string, durationMs: number): void {
    const existingTimer = this.cleanupTimers.get(noteId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timerId = setTimeout(() => {
      this.onFire(noteId);
      this.cleanupTimers.delete(noteId);
      this.cleanupFireAt.delete(noteId);
    }, durationMs);

    this.cleanupTimers.set(noteId, timerId);
    this.cleanupFireAt.set(noteId, Date.now() + durationMs);
  }

  // Paused timers included
  clear(): void {
    this.cleanupTimers.forEach(timerId => clearTimeout(timerId));
    this.cleanupTimers.clear();
    this.cleanupFireAt.clear();
    this._pausedCleanups.clear();
  }

  // Keeps hit notes FADING while paused (the frozen circle stays on screen)
  pause(): void {
    const now = Date.now();
    this.cleanupTimers.forEach((timerId, noteId) => {
      clearTimeout(timerId);
      const remaining = Math.max(0, (this.cleanupFireAt.get(noteId) || now) - now);
      this._pausedCleanups.set(noteId, remaining);
    });
    this.cleanupTimers.clear();
    this.cleanupFireAt.clear();
  }

  resume(): void {
    this._pausedCleanups.forEach((remaining, noteId) => {
      this.schedule(noteId, remaining);
    });
    this._pausedCleanups.clear();
  }
}
