// What a press or release does to the notes, the one path for live input, replays and autoplay,
// so there's no replay-only branch
// judge* functions only read, and apply* functions write and ask `fx` for feedback
// `t` is the judged time, while `drawAt` is on the visual clock

import { calculateHitWindows, RELEASE_WINDOW_SCALE } from '../../../../shared/scoring/odCalculations';
import { processKeyHit, processHoldRelease, processMissedNotes } from './scoringSystem';
import { processBurst } from './completionScoring';
import { applyCatchJudgment } from './catchJudgment';
import { applyJudgmentHealth, isMissJudgment } from './engineHealth';
import { breaksCombo } from './comboBreak';
import type { Judgment, JudgingOD, NoteType } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';
import type { ScoringState, ScoringHold } from './scoringSystem';
import type { NoteStateManager } from './NoteStateManager';
import type { BurstState } from './burstTracker';
import type { EngineRef } from './engineState';
import type { JudgmentFx } from './judgmentFx';
import type { InstantFailMods } from './engineHealth';

const EARLY_MISS_RANGE_SEC = 0.4;

const sameKey = (note: { key: string }, key: string): boolean => note.key.toLowerCase() === key.toLowerCase();

export type KeyDownJudgment =
  | {
    kind: 'hit'; newState: ScoringState; note: MapNote;
    judgment: Judgment; timeDiff: number; noteType: NoteType; eventType: 'start';
  }
  | { kind: 'catch'; note: MapNote; newState: ScoringState; timeDiff: number }
  | { kind: 'catchHoldStart'; note: MapNote; timeDiff: number; newState: ScoringState }
  | { kind: 'blocked' }
  | { kind: 'recover'; note: MapNote; newState: ScoringState }
  | { kind: 'burstPress'; burst: BurstState }
  | { kind: 'burst'; burst: BurstState; judgment: 'perfect'; newState: ScoringState }
  | { kind: 'mine'; note: MapNote; timeDiff: number; comboBefore: number; newState: ScoringState }
  | { kind: 'earlyMiss'; note: MapNote; noteType: NoteType; timeDiff: number; comboBefore: number; newState: ScoringState }
  | { kind: 'none' };

export type KeyUpJudgment =
  | { kind: 'handOff'; hold: ScoringHold; note: MapNote }
  | {
    kind: 'release'; newState: ScoringState; note: MapNote | undefined;
    judgment: Judgment; timeDiff: number; noteType: 'hold'; eventType: 'end';
    earlyRelease: boolean; comboBefore: number;
  }
  | { kind: 'none' };

type JudgingManager = Pick<NoteStateManager,
  'getAvailableNotes' | 'getReleasedHolds' | 'endedEarlyHolds' | 'getMissedStartHolds' | 'isSpentPress' | 'bursts'>;

interface InputAt {
  key: string;
  t: number;
  drawAt?: number;
}

interface ApplyOptions {
  modsManager: InstantFailMods;
  replay?: boolean;
}

// The order matters: a note in its window wins, then a broken hold swallows the press, then a
// burst, then a mine, and only then an early miss
// That way neither a burst nor a mine takes a press a real note wants
export function judgeKeyDown({ scoringState, manager, key, t, od }: {
  scoringState: ScoringState; manager: JudgingManager; key: string; t: number; od: JudgingOD;
}): KeyDownJudgment {
  const okWindowSec = calculateHitWindows(od).ok / 1000;
  const available = manager.getAvailableNotes(t + Math.max(okWindowSec, EARLY_MISS_RANGE_SEC));
  const hit = processKeyHit(scoringState, key, t, available, od);
  if (hit.hitResult) return { kind: 'hit', newState: hit.newState, ...hit.hitResult };

  const notesForKey = available.filter(note => sameKey(note, key));
  const nearestInWindow = (matches: (note: MapNote) => unknown): MapNote | undefined => notesForKey
    .filter(note => matches(note) && Math.abs(note.startTime - t) <= okWindowSec)
    .sort((a, b) => Math.abs(a.startTime - t) - Math.abs(b.startTime - t))[0];

  const catchNote = nearestInWindow(note => note.type === 'catch');
  if (catchNote) {
    const { state } = applyCatchJudgment(scoringState, { isKeyHeld: true, at: catchNote.startTime, key: catchNote.key });
    return { kind: 'catch', note: catchNote, newState: state, timeDiff: catchNote.startTime - t };
  }

  const catchStartHold = nearestInWindow(note => note.type === 'hold' && note.catchStart);
  if (catchStartHold) {
    const { state } = applyCatchJudgment(scoringState, { isKeyHeld: true, at: catchStartHold.startTime, key: catchStartHold.key });
    return {
      kind: 'catchHoldStart',
      note: catchStartHold,
      timeDiff: catchStartHold.startTime - t,
      newState: {
        ...state,
        activeHolds: [...state.activeHolds, { note: catchStartHold, startTime: t }],
      },
    };
  }

  // A released hold can't be picked back up, and a press inside it can't early-miss anything
  const releasedHolds = manager.getReleasedHolds();
  const covers = (note: MapNote) => sameKey(note, key) && t >= note.startTime && t <= note.endTime!;
  if (releasedHolds.some(covers) || manager.endedEarlyHolds(t).some(covers)) {
    return { kind: 'blocked' };
  }

  const recoverableHold = manager.getMissedStartHolds()
    .filter(note => sameKey(note, key) && t >= note.startTime - okWindowSec && t <= note.endTime!)
    .sort((a, b) => a.startTime - b.startTime)[0];
  const wasReleasedEarly = recoverableHold && releasedHolds.some(note =>
    sameKey(note, key) && note.startTime === recoverableHold.startTime && note.endTime === recoverableHold.endTime
  );
  if (recoverableHold && !wasReleasedEarly) {
    return {
      kind: 'recover',
      note: recoverableHold,
      newState: {
        ...scoringState,
        activeHolds: [...scoringState.activeHolds, { note: recoverableHold, startTime: t }],
      },
    };
  }

  if (manager.isSpentPress(key, t, EARLY_MISS_RANGE_SEC, okWindowSec)) {
    return { kind: 'blocked' };
  }

  // After a burst's last press judges it, presses do nothing until its end, so mashing past
  // zero can't early-miss the next note
  const burst = manager.bursts.onKey(key, t);
  if (burst) {
    if (burst.judgment !== null) return { kind: 'blocked' };
    if (burst.remaining > 1) return { kind: 'burstPress', burst };
    return { kind: 'burst', burst, judgment: 'perfect', newState: processBurst(scoringState, burst.burst, 'perfect') };
  }

  // A mine pressed inside the tap windows is a miss
  const mine = nearestInWindow(note => note.type === 'mine');
  if (mine) {
    return {
      kind: 'mine',
      note: mine,
      timeDiff: mine.startTime - t,
      comboBefore: scoringState.combo,
      newState: processMissedNotes(scoringState, [mine], 'mine'),
    };
  }

  // Catches, catch-start holds and mines never get early-missed
  const upcomingNote = notesForKey
    .filter(note => {
      if (note.type === 'catch' || note.type === 'mine' || (note.type === 'hold' && note.catchStart)) return false;
      const timeDiff = note.startTime - t;
      return timeDiff > okWindowSec && timeDiff <= EARLY_MISS_RANGE_SEC;
    })
    .sort((a, b) => a.startTime - b.startTime)[0];
  if (upcomingNote) {
    const noteType = upcomingNote.type || 'tap';
    return {
      kind: 'earlyMiss',
      note: upcomingNote,
      noteType,
      timeDiff: upcomingNote.startTime - t,
      comboBefore: scoringState.combo,
      newState: processMissedNotes(scoringState, [upcomingNote], noteType),
    };
  }

  return { kind: 'none' };
}

// By the time `isHeld` is asked, the released key is already up
export function judgeKeyUp({ scoringState, manager = null, key, t, od, isHeld = null }: {
  scoringState: ScoringState; manager?: Pick<NoteStateManager, 'blockMembers'> | null; key: string; t: number;
  od: JudgingOD; isHeld?: ((note: MapNote) => boolean) | null;
}): KeyUpJudgment {
  const hold = scoringState.activeHolds.find(h => sameKey(h.note, key));
  // A block hold stays held while any of its keys is down, so letting go of one hands it on
  const heir = hold && isHeld && handOffMember(hold.note, manager, isHeld);
  if (heir) return { kind: 'handOff', hold, note: heir };
  // The release clock can stamp a short press's release before the press itself, so clamp it
  const releaseAt = hold && hold.startTime > t ? hold.startTime : t;
  const release = processHoldRelease(scoringState, key, releaseAt, od);
  if (!release.hitResult) return { kind: 'none' };
  const { judgment, timeDiff, noteType, eventType, earlyRelease } = release.hitResult;
  return {
    kind: 'release',
    newState: release.newState,
    note: release.endedHold?.note,
    judgment, timeDiff, noteType, eventType,
    earlyRelease: !!earlyRelease,
    comboBefore: scoringState.combo,
  };
}

export function applyKeyDown(
  engineRef: EngineRef, result: KeyDownJudgment, { key, t, drawAt = t }: InputAt, fx: JudgmentFx,
  { modsManager, replay = false }: ApplyOptions
): boolean {
  const state = engineRef.current.state;
  const manager = state.noteManager;

  switch (result.kind) {
    case 'hit': {
      const { note, judgment, timeDiff, noteType, eventType, newState } = result;
      state.scoringState = newState;

      if (note.type === 'tap') manager.hitTapNote(note, drawAt);
      else if (note.type === 'hold') manager.startHold(note, drawAt);

      fx.addJudgmentPopup(judgment, timeDiff, noteType, eventType);
      fx.addHitEffect(key, judgment, note.startTime, noteType);
      fx.addGlowHitEffect(key, judgment, note.startTime, noteType, eventType, noteType === 'hold' ? note.endTime : null);

      if (!isMissJudgment(judgment)) {
        fx.playNoteHitsound(note, eventType);
        if (noteType === 'hold') fx.startHoldLoop(note);
      }

      fx.setLastHitTiming({ value: timeDiff });
      applyJudgmentHealth(engineRef, modsManager, judgment, { replay });
      return true;
    }

    case 'catch':
    case 'catchHoldStart': {
      const { note } = result;
      const isHold = result.kind === 'catchHoldStart';
      state.scoringState = result.newState;
      if (isHold) manager.startHold(note, drawAt);
      else manager.catchNote(note, drawAt);

      fx.addJudgmentPopup('caught', 0, isHold ? 'hold' : 'catch', isHold ? 'start' : 'hit');
      fx.playNoteHitsound(note, 'hit');
      fx.addHitEffect(key, 'caught', note.startTime, isHold ? 'hold' : 'catch');
      fx.addGlowHitEffect(key, 'caught', note.startTime, isHold ? 'hold' : 'catch', isHold ? 'start' : 'hit', isHold ? note.endTime : null);
      fx.setLastHitTiming({ value: result.timeDiff });
      applyJudgmentHealth(engineRef, modsManager, 'caught', { replay });
      if (isHold) fx.startHoldLoop(note);
      return true;
    }

    case 'earlyMiss': {
      const { note } = result;
      state.scoringState = result.newState;
      fx.addJudgmentPopup('miss', result.timeDiff, result.noteType, 'hit');
      applyJudgmentHealth(engineRef, modsManager, 'miss', { replay });
      if (breaksCombo(result.comboBefore)) fx.comboBreak();

      if (note.type === 'hold') manager.missHoldStart(note);
      else manager.processNote(note);
      return true;
    }

    case 'burstPress':
    case 'burst': {
      manager.bursts.press(result.burst);
      fx.burstSound();
      if (result.kind === 'burstPress') return true;
      state.scoringState = result.newState;
      manager.bursts.end(result.burst, result.judgment);
      fx.addJudgmentPopup(result.judgment, 0, 'burst', 'complete');
      applyJudgmentHealth(engineRef, modsManager, result.judgment, { replay });
      return true;
    }

    case 'mine': {
      const { note } = result;
      state.scoringState = result.newState;
      manager.processNote(note);
      fx.addJudgmentPopup('miss', result.timeDiff, 'mine', 'hit');
      fx.setLastHitTiming({ value: result.timeDiff });
      applyJudgmentHealth(engineRef, modsManager, 'miss', { replay });
      if (breaksCombo(result.comboBefore)) fx.comboBreak();
      return true;
    }

    case 'recover': {
      const { note } = result;
      state.scoringState = result.newState;
      manager.startHold(note, drawAt);
      fx.startHoldLoop(note);
      const noteTime = note.startTime;
      fx.addHitEffect(note.key, 'perfect', noteTime, 'hold');
      fx.addGlowHitEffect(note.key, 'perfect', noteTime, 'hold', 'start', note.endTime);
      return true;
    }

    default:
      return false;
  }
}

function handOffMember(
  note: MapNote, manager: Pick<NoteStateManager, 'blockMembers'> | null, isHeld: (note: MapNote) => boolean
): MapNote | null {
  if (note?.block === undefined || !manager) return null;
  return manager.blockMembers(note)?.find(member => !sameKey(member, note.key) && isHeld(member)) ?? null;
}

export function applyKeyUp(
  engineRef: EngineRef, result: KeyUpJudgment, { key, t, drawAt = t }: InputAt, fx: JudgmentFx,
  { modsManager, replay = false }: ApplyOptions
): boolean {
  if (result.kind === 'handOff') {
    const state = engineRef.current.state;
    const { hold, note } = result;
    state.scoringState = {
      ...state.scoringState,
      activeHolds: state.scoringState.activeHolds.map(h => (h === hold ? { ...h, note } : h)),
    };
    state.noteManager.handOffHold(hold.note, note);
    fx.moveHoldLoop?.(hold.note, note);
    return true;
  }
  if (result.kind !== 'release') return false;
  const { note, judgment, timeDiff, noteType, eventType } = result;

  engineRef.current.state.scoringState = result.newState;

  fx.addJudgmentPopup(judgment, timeDiff, noteType, eventType);
  // Release windows are wider, so scale the UR tick into its judgment's band
  fx.setLastHitTiming({ value: timeDiff / RELEASE_WINDOW_SCALE });
  if (note) fx.stopHoldLoop(note);

  if (!isMissJudgment(judgment)) {
    if (note) fx.playNoteHitsound(note, 'end');
    // End time for the snap colour, start time for simultaneity (so a hold keeps its gold)
    const holdEndTime = note?.endTime ?? t;
    fx.addHitEffect(key, judgment, holdEndTime, 'hold');
    fx.addGlowHitEffect(key, judgment, note?.startTime ?? t, 'hold', 'end', holdEndTime);
  }

  if (result.earlyRelease && breaksCombo(result.comboBefore)) {
    fx.comboBreak();
  }
  applyJudgmentHealth(engineRef, modsManager, judgment, { replay });

  if (note) engineRef.current.state.noteManager.releaseHold(note, drawAt, judgment, t);
  return true;
}
