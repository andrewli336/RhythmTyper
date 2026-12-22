// What a key event means to gameplay: its map key, whether it's recorded, and its animation

import { mapLayoutToPhysicalKey, normalizeShiftedChar } from '../keyboard/keyboardLayouts';
import type { RunPhase } from './engineState';

// startTime is in wall-clock ms
export interface KeyPressAnimation {
  startTime: number;
  phase: 'press' | 'release';
  scale: number;
}

// A held key let go in the pause menu, judged on resume
export interface PausedRelease {
  timestampMilliseconds: number;
  inputTimestamp: number;
  actualChar: string | null;
  drawAt: number;
}

interface JudgingContext {
  phase: RunPhase;
  flags: { preparationComplete?: boolean };
}

// A judged release: `t` is on the release clock and `drawAt` on the visual clock
export type JudgeRelease = (
  key: string, t: number, drawAt: number, options: { heldBack: boolean; wasHeld: boolean }
) => boolean;

export interface ReleaseHandlers {
  handleNoteKeyUp: (key: string, t: number, drawAt: number, wasHeld?: boolean) => boolean;
  judgeHeldBackRelease: (key: string, t: number, drawAt: number) => boolean;
}

// Notes are judged on `key`, the physical QWERTY position; `layoutKey` is only for visuals
export function resolveKeys(eventKey: string, layoutId: string): { key: string; layoutKey: string } {
  const layoutKey = normalizeShiftedChar(eventKey, layoutId).toLowerCase();
  return { key: mapLayoutToPhysicalKey(layoutKey, layoutId), layoutKey };
}

// Also true in the pause menu, whose held-back releases get judged on resume
export function isJudging({ phase, flags }: JudgingContext): boolean {
  return phase !== 'retrying' && flags.preparationComplete === true;
}

// The one check for both judging and recording, so the replay holds exactly what live play judged
export function judgesInput({ phase, flags }: JudgingContext): boolean {
  return phase === 'playing' && isJudging({ phase, flags });
}

// Before the audio is scheduled the clock is frozen near 0, and a press there would be judged
// by the replay but not live
// Releases skip this check since a hold can end after the song stops
export function judgesPress(ctx: JudgingContext & { audioPlaying?: boolean }): boolean {
  return ctx.audioPlaying === true && judgesInput(ctx);
}

// Without judgesInput a key released during a retry's reload would land in the new replay
export function shouldRecordInput({
  eventKey, escapeKey, retryKey,
  testMode, isReplayMode, isAutoplayActive,
  phase, flags,
}: JudgingContext & {
  eventKey: string;
  escapeKey: string;
  retryKey: string;
  testMode: boolean;
  isReplayMode: boolean;
  isAutoplayActive: boolean;
}): boolean {
  return eventKey !== escapeKey && eventKey !== retryKey &&
    !testMode && !isReplayMode && !isAutoplayActive &&
    judgesInput({ phase, flags });
}

export function markKeyPressed(animations: Record<string, KeyPressAnimation>, layoutKey: string, now: number = Date.now()): void {
  animations[layoutKey] = { startTime: now, phase: 'press', scale: 1.0 };
}

// startTime has to be reset here, or a key held for a long time snaps back instead of bouncing
export function markKeyReleased(animations: Record<string, KeyPressAnimation>, layoutKey: string, now: number = Date.now()): void {
  if (!animations[layoutKey]) return;
  animations[layoutKey] = { startTime: now, phase: 'release', scale: 0.9 };
}

// elapsedMs is already scaled by view speed, and the caller deletes a `done` animation
export function keyPressScale(animation: Pick<KeyPressAnimation, 'phase'> | null | undefined, elapsedMs: number): { scale: number; done: boolean } {
  if (animation?.phase === 'press') {
    return { scale: 1.0 - 0.1 * Math.min(1, elapsedMs / 50), done: false };
  }
  if (animation?.phase === 'release') {
    const progress = Math.min(1, elapsedMs / 100);
    return { scale: 0.9 + 0.1 * progress, done: progress >= 1 };
  }
  return { scale: 1.0, done: false };
}

export function pressedPhysicalKeys(pressedKeys: Iterable<string>, layoutId: string): Set<string> {
  const keys = new Set<string>();
  for (const layoutKey of pressedKeys) keys.add(mapLayoutToPhysicalKey(layoutKey, layoutId));
  return keys;
}

// `judgeHeldBackRelease` deliberately skips the menu check
// Resume flushes before hiding the menu, so the checked handler would drop a release the replay
// still judges
export function releaseHandlers(
  { showPauseMenu, showFailMenu, showScoreScreen }: { showPauseMenu: boolean; showFailMenu: boolean; showScoreScreen: boolean },
  judgeRelease: JudgeRelease
): ReleaseHandlers {
  return {
    handleNoteKeyUp: (key, t, drawAt, wasHeld = false) => (showPauseMenu || showFailMenu || showScoreScreen
      ? false
      : judgeRelease(key, t, drawAt, { heldBack: false, wasHeld })),
    // Only a key held by a judged press gets held back
    judgeHeldBackRelease: (key, t, drawAt) => judgeRelease(key, t, drawAt, { heldBack: true, wasHeld: true }),
  };
}

// Runs before the song restarts and the menu hides, hence judgeHeldBackRelease
export function flushPausedReleases(pausedReleases: Map<string, PausedRelease>, { canJudge, record, releases }: {
  canJudge: boolean;
  record?: ((key: string, timestampMilliseconds: number, actualChar: string | null) => void) | null;
  releases: Pick<ReleaseHandlers, 'judgeHeldBackRelease'>;
}): void {
  if (canJudge) {
    for (const [key, release] of pausedReleases) {
      record?.(key, release.timestampMilliseconds, release.actualChar);
      releases.judgeHeldBackRelease(key, release.inputTimestamp, release.drawAt);
    }
  }
  pausedReleases.clear();
}
