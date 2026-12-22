// Replay and autoplay input, judged by the live path, so don't add a replay-only branch
// Recorded times already include the player's offsets
// Each input first settles the misses due at its time

import { resolveOD } from './gameplayConfig';
import { judgeKeyDown, judgeKeyUp, applyKeyDown, applyKeyUp } from './noteJudgment';
import { typeIntoSection } from './typingInput';
import type { MapNote } from '../../../types/notes';
import type { EngineRef } from './engineState';
import type { InstantFailMods } from './engineHealth';
import type { JudgmentFx } from './judgmentFx';
import type { ODSource } from './gameplayConfig';
import type { InputStamp } from '../timing/timingOffset';

export interface SettleInput extends InputStamp {
  // Set when a judged press held the released key down until this moment
  releasedKey?: string | null;
  // A release Resume judges after the pause menu
  heldBack?: boolean;
}

export interface ReplayHandlerDeps {
  engineRef: EngineRef;
  modsManager: InstantFailMods;
  // Inputs only judge notes while the song plays
  isRunning: () => boolean;
  difficulty: ODSource | null | undefined;
  fx: JudgmentFx;
  drawTime: () => number;
  nativeRate: () => number;
  settleMisses: (input: SettleInput) => void;
  advanceTyping: (input: { judgedAt: number }) => void;
  isHeld: (note: MapNote) => boolean;
}

// `key` is the physical QWERTY key, `actualChar` the typed character, `timestamp` in seconds
export function handleReplayKeyDown(key: string, timestamp: number, actualChar: string | null | undefined, {
  engineRef, modsManager, isRunning, difficulty, fx, drawTime, nativeRate, settleMisses,
  advanceTyping
}: ReplayHandlerDeps): void {
  if (key === 'escape') return;

  // Read once, so the press and its frame agree
  const running = isRunning();
  // A frame at the keystroke's time, as live input does
  if (running) {
    settleMisses({ judgedAt: timestamp });
    advanceTyping({ judgedAt: timestamp });
  }

  const typed = typeIntoSection(engineRef, actualChar || key, {
    now: timestamp,
    // The play's own rate, not the speed the viewer watches at
    rate: nativeRate(),
    // A touchscreen play dropped its wrong characters, so its replay has to as well
    ignoreIncorrect: !!engineRef.current.state.gameplayConfig?.touchscreenInput,
    fx,
    modsManager,
    replay: true,
  });
  if (typed || !running) return;

  settleMisses({ judgedAt: timestamp });
  const state = engineRef.current.state;
  const result = judgeKeyDown({
    scoringState: state.scoringState,
    manager: state.noteManager,
    key,
    t: timestamp,
    od: resolveOD(difficulty, state.gameplayConfig),
  });
  applyKeyDown(engineRef, result, { key, t: timestamp, drawAt: drawTime() }, fx, { modsManager, replay: true });
}

// `timestamp` is on the release clock, in seconds
export function handleReplayKeyUp(key: string, timestamp: number, {
  engineRef, modsManager, isRunning, difficulty, fx, drawTime, settleMisses, isHeld
}: ReplayHandlerDeps, wasHeld = false): void {
  if (!isRunning()) return;

  // Notes that came up on the released key since the last frame see it held
  settleMisses({ releasedAt: timestamp, releasedKey: wasHeld ? key : null });
  const result = judgeKeyUp({
    scoringState: engineRef.current.state.scoringState,
    manager: engineRef.current.state.noteManager,
    isHeld,
    key,
    t: timestamp,
    od: resolveOD(difficulty, engineRef.current.state.gameplayConfig),
  });
  applyKeyUp(engineRef, result, { key, t: timestamp, drawAt: drawTime() }, fx, { modsManager, replay: true });
}
