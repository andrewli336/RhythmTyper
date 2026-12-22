// A countdown's time left, checked against server time once when it arrives
// After that it runs on performance.now(), since Firebase only measures the clock offset once
// and a drifting device clock would delay the start

export const COUNTDOWN_MS = 5000;

// A cancel has to reach the other players before their countdown ends
const CANCEL_CUTOFF_MS = 500;

// `gameStartAt` and `serverNow` are in server time, and `localNow` is performance.now()
export function countdownDeadline(gameStartAt: number, serverNow: number, localNow: number): number {
  const remaining = Math.min(COUNTDOWN_MS, Math.max(0, gameStartAt - serverNow));
  return localNow + (Number.isFinite(remaining) ? remaining : 0);
}

export function secondsLeft(deadline: number, localNow: number): number {
  return Math.max(0, Math.ceil((deadline - localNow) / 1000));
}

export function canCancelCountdown(deadline: number, localNow: number): boolean {
  return deadline - localNow > CANCEL_CUTOFF_MS;
}

// What a player does at zero, where a ready player without the map watches instead of loading
type RoundEntry = 'play' | 'missingMap' | 'watch';

export function roundEntry(ready: boolean, hasMap: boolean): RoundEntry {
  if (!ready) return 'watch';
  return hasMap ? 'play' : 'missingMap';
}
