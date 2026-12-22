// Judges one run in the game's order, for live play, replays, autoplay and the headless judge
// alike, so the order can't drift between them
// An input first settles the misses and typing due at its time
// A frame settles misses, then typing
// The caller owns the clocks
//
// Live keyboard handlers (useNoteInput, useTypingInput) settle through `settleAt`/`typeAt`

import { resolveOD } from './gameplayConfig';
import { detectMisses } from './missDetection';
import { advanceTypingSections, typingTimeBefore, typingTimeAtFrame } from './typingSectionLifecycle';
import { applyJudgmentHealth } from './engineHealth';
import { pressedPhysicalKeys } from './inputKeys';
import { handleReplayKeyDown, handleReplayKeyUp } from './replayHandlers';
import { simulateInput } from './inputHandlers';
import { clocksAtInput } from '../timing/timingOffset';
import { SILENT_FX, type JudgmentFx } from './judgmentFx';
import type { MapNote, MapTypingSection } from '../../../types/notes';
import type { EngineRef } from './engineState';
import type { InstantFailMods } from './engineHealth';
import type { ODSource } from './gameplayConfig';
import type { TypingTimers } from './typingSectionLifecycle';
import type { InputType } from './inputHandlers';
import type { ReplayHandlerDeps, SettleInput } from './replayHandlers';

const always = () => true;

export interface JudgeOptions {
  engineRef: EngineRef;
  difficulty: ODSource | null | undefined;
  typingSections?: readonly MapTypingSection[];
  modsManager: InstantFailMods;
  fx?: JudgmentFx;
  replay?: boolean;
  nativeRate: () => number;
  drawTime: () => number;
  releaseLagMs: () => number;
  layoutId?: () => string;
  isRunning?: () => boolean;
  canSettle?: (input?: SettleInput) => boolean;
  canType?: () => boolean;
  isAutoplay?: () => boolean;
  isTouchscreen?: () => boolean;
  timers?: TypingTimers;
  inputOptions?: () => { keyPressAnimation?: boolean; playTypeSound?: (() => void) | null };
}

// One stored input, with `timestamp` in seconds
interface JudgeInput {
  key: string;
  type: InputType;
  timestamp: number;
  actualChar?: string | null;
}

export interface Judge {
  settleMisses(clocks: { now: number; releaseNow: number; alsoHeld?: string | null }): void;
  advanceTyping(currentTime: number): void;
  settleAt(input: SettleInput): void;
  typeAt(input: { judgedAt: number }): void;
  keyDown(key: string, t: number, actualChar: string | null | undefined): void;
  keyUp(key: string, t: number, wasHeld?: boolean): void;
  playInput(input: JudgeInput): void;
  frame(clocks: { now: number; releaseNow: number }): void;
}

// difficulty: its notes in seconds (the run's config can override its OD)
// modsManager: the run's mods (a replay's, not the viewer's)
// replay: a replay or the headless judge, so fails get recorded but there's no menu
// nativeRate: the play's own rate, for typing WPM
// releaseLagMs: how many whole ms the release clock trails the judgment clock
// isRunning: inputs only judge notes while the song plays
// timers: schedules the typing clear (song-time timers when headless)
export function createJudge({
  engineRef, difficulty, typingSections = [], modsManager, fx = SILENT_FX, replay = false,
  nativeRate, drawTime, releaseLagMs,
  layoutId = () => 'qwerty', isRunning = always, canSettle = always, canType = always,
  isAutoplay = () => false, isTouchscreen = () => false, timers, inputOptions = () => ({}),
}: JudgeOptions): Judge {
  const state = () => engineRef.current.state;

  // Held keys are read once per call
  // `alsoHeld` counts as down even though it has left pressedKeys
  const heldTest = (alsoHeld: string | null = null) => {
    let heldKeys: Set<string> | null = null;
    return (note: MapNote): boolean => {
      if (!heldKeys) heldKeys = pressedPhysicalKeys(state().pressedKeys, layoutId());
      const key = note.key.toLowerCase();
      return heldKeys.has(key) || key === alsoHeld;
    };
  };

  // `now` is on the judgment clock and `releaseNow` on the release clock, in seconds
  const settleMisses = ({ now, releaseNow, alsoHeld = null }: { now: number; releaseNow: number; alsoHeld?: string | null }) => {
    const s = state();
    detectMisses(engineRef, {
      now,
      releaseNow,
      od: resolveOD(difficulty, s.gameplayConfig),
      isHeld: heldTest(alsoHeld),
      applyHealth: (judgment) => applyJudgmentHealth(engineRef, modsManager, judgment, { replay }),
      isAutoplay: isAutoplay(),
      fx,
    });
  };

  // `currentTime` is on the judgment clock, in seconds
  const advanceTyping = (currentTime: number) => {
    if (typingSections.length === 0) return;
    advanceTypingSections(engineRef, {
      typingSections,
      currentTime,
      isTouchscreen: isTouchscreen(),
      modsManager,
      addJudgmentPopup: fx.addJudgmentPopup,
      replay,
      ...(timers ? { timers } : {}),
    });
  };

  // A release's key counts as held for notes that arrived since the last frame, the way the
  // headless judge sees it
  // Otherwise a catch let go before the next frame would miss, and results would depend on frame rate
  const settleAt = (input: SettleInput) => {
    if (canSettle(input)) {
      settleMisses({ ...clocksAtInput(input, releaseLagMs()), alsoHeld: input.releasedKey ?? null });
    }
  };

  // Typing as it stood just before the keystroke
  const typeAt = ({ judgedAt }: { judgedAt: number }) => {
    if (canType()) advanceTyping(typingTimeBefore(judgedAt));
  };

  const handlerDeps: ReplayHandlerDeps = {
    engineRef,
    modsManager,
    isRunning,
    difficulty,
    fx,
    drawTime,
    nativeRate,
    settleMisses: settleAt,
    advanceTyping: typeAt,
    // Read on each release, after its own key has come up
    get isHeld() { return heldTest(); },
  };

  // `t` is in seconds on the judgment clock
  const keyDown = (key: string, t: number, actualChar: string | null | undefined) => handleReplayKeyDown(key, t, actualChar, handlerDeps);
  // `t` is in seconds on the release clock
  // `wasHeld` means a judged press held the key
  const keyUp = (key: string, t: number, wasHeld = false) => handleReplayKeyUp(key, t, handlerDeps, wasHeld);

  const playInput = ({ key, type, timestamp, actualChar = null }: JudgeInput) => simulateInput({
    key, type, timestamp, actualChar, engineRef,
    handleReplayKeyDown: keyDown,
    handleReplayKeyUp: keyUp,
    layoutId: layoutId(),
    ...inputOptions(),
  });

  // Misses come before typing, since both rewrite the scoring state and the frame should draw
  // what typing leaves
  const frame = ({ now, releaseNow }: { now: number; releaseNow: number }) => {
    if (canSettle()) settleMisses({ now, releaseNow });
    if (canType()) advanceTyping(typingTimeAtFrame(now));
  };

  return { settleMisses, advanceTyping, settleAt, typeAt, keyDown, keyUp, playInput, frame };
}
