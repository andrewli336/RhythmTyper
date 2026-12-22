// Misses and catches that happen because time passed, shared with replays and the headless
// re-judge so a re-judged replay misses exactly what the game did
// Hold ends use the release clock, or a late release would be missed before its keyup is judged

import { breaksCombo } from './comboBreak';
import { applyCatchJudgment } from './catchJudgment';
import { isCatchAtStart, isCatchAtEnd, judgesBlockCatch, judgesBlockMiss } from '../notes/blocks';
import { calculateHitWindows } from '../../../../shared/scoring/odCalculations';
import { findMissedNotes, processMissedNotes } from './scoringSystem';
import { processBurst, completionJudgment } from './completionScoring';
import { MISS_DETECTION_WINDOW } from '../../../constants/gameplayConstants';
import { getHoldNoteKey } from '../notes/noteUtils';
import type { Judgment, JudgingOD } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';
import type { EngineRef } from './engineState';
import type { JudgmentFx, FxEventType, FxNoteType } from './judgmentFx';
import type { MissType, ScoringHold, ScoringState } from './scoringSystem';

// An unheld key waits out the OK window, so a late keydown can still catch it
const isCatchDue = (isKeyHeld: boolean, now: number, at: number, maxWindow: number): boolean => isKeyHeld || (now - at) > maxWindow;

const holdKeys = (notes: readonly MapNote[]): Set<string> => new Set(notes.map(getHoldNoteKey));

interface DetectMissesOptions {
  now: number;
  releaseNow: number;
  od: JudgingOD;
  isHeld: (note: MapNote) => boolean;
  applyHealth: (judgment: Judgment) => void;
  isAutoplay?: boolean;
  fx: JudgmentFx;
}

type CatchKind = 'catch' | 'holdStart' | 'holdEnd' | 'missedStartEnd';

// `now` is on the judgment clock and `releaseNow` on the release clock, in seconds
// Feedback goes only through `fx`
export function detectMisses(
  engineRef: EngineRef, { now, releaseNow, od, isHeld, applyHealth, isAutoplay = false, fx }: DetectMissesOptions
): void {
  const state = engineRef.current.state;
  const manager = state.noteManager;
  const maxWindow = calculateHitWindows(od).ok / 1000;
  const { addJudgmentPopup, playNoteHitsound, addHitEffect, addGlowHitEffect, setLastHitTiming } = fx;

  // A judgment this late, from a stalled or hidden frame, still counts
  // It just shows no popup and costs no health
  const isStale = (clockNow: number, judgedAt: number): boolean => (clockNow - judgedAt) > MISS_DETECTION_WINDOW;

  const availableNotes = manager.getAvailableNotes(now + MISS_DETECTION_WINDOW);

  const judgesCatch = (note: MapNote, isCatch: (note: MapNote) => boolean) =>
    judgesBlockCatch(note, manager.blockMembers(note), isCatch, isHeld);
  const judgesMiss = (note: MapNote, isCatch: (note: MapNote) => boolean) =>
    judgesBlockMiss(note, manager.blockMembers(note), isCatch);

  // 'missedStartEnd' is a catch end after a missed start
  const judgeCatch = (scoringState: ScoringState, note: MapNote, kind: CatchKind, hold: ScoringHold | null = null): ScoringState => {
    const isEnd = kind === 'holdEnd' || kind === 'missedStartEnd';
    const at = isEnd ? note.endTime! : note.startTime;
    const isKeyHeld = isHeld(note);
    if (!isCatchDue(isKeyHeld, now, at, maxWindow)) return scoringState;

    const applied = applyCatchJudgment(scoringState, { isKeyHeld, at, key: note.key });
    const { judgment, comboBefore } = applied;
    let next = applied.state;
    const noteType: FxNoteType = kind === 'catch' ? 'catch' : 'hold';
    const eventType: FxEventType = kind === 'catch' ? 'hit' : (isEnd ? 'end' : 'start');

    if (kind === 'catch' && isKeyHeld) {
      manager.catchNote(note, now);
    } else if (kind === 'catch' || kind === 'missedStartEnd') {
      manager.processNote(note);
    } else if (kind === 'holdStart') {
      if (isKeyHeld) {
        next = { ...next, activeHolds: [...next.activeHolds, { note, startTime: now }] };
        manager.startHold(note, now);
        fx.startHoldLoop(note);
      } else {
        // Still recoverable by pressing the key while the hold lasts
        manager.missHoldStart(note);
      }
    } else {
      // Leaving the active list is lifecycle, not scoring
      next = { ...next, activeHolds: next.activeHolds.filter(h => h !== hold) };
      manager.releaseHold(note, now, judgment);
      fx.stopHoldLoop(note);
    }

    addJudgmentPopup(judgment, 0, noteType, eventType);
    if (isKeyHeld) {
      playNoteHitsound?.(note, isEnd ? 'end' : 'hit');
      addHitEffect?.(note.key, 'caught', at, noteType);
      addGlowHitEffect?.(note.key, 'caught', note.startTime, noteType, eventType, kind === 'catch' ? null : note.endTime);
      setLastHitTiming?.({ value: isAutoplay ? 0 : at - now });
    } else if (breaksCombo(comboBefore)) {
      fx.comboBreak();
    }
    applyHealth(judgment);
    return next;
  };

  let scoringState = state.scoringState;

  // An unfinished burst is judged on how far it got, like a typing section
  for (const burst of manager.bursts.due(now)) {
    const judgment = completionJudgment(manager.bursts.progress(burst));
    const comboBefore = scoringState.combo;
    scoringState = processBurst(scoringState, burst.burst, judgment);
    manager.bursts.end(burst, judgment);
    if (isStale(now, burst.burst.endTime)) continue;
    addJudgmentPopup(judgment, 0, 'burst', 'complete');
    applyHealth(judgment);
    if (judgment === 'miss' && breaksCombo(comboBefore)) fx.comboBreak();
  }

  // A mine goes off, as one miss, if its key is held when it arrives, and it's only checked once
  // Misses settle before each press is judged, so a key pressed after the mine isn't held yet
  // A key held for a hold on that key doesn't count, since the player couldn't avoid it
  const holdingKeys = new Set(scoringState.activeHolds.map(h => h.note.key));
  for (const note of availableNotes) {
    if (note.type !== 'mine') continue;
    const arriving = now >= note.startTime && !manager.isMinePassed(note);
    if (arriving) manager.passMine(note);
    if (arriving && isHeld(note) && !holdingKeys.has(note.key)) {
      const comboBefore = scoringState.combo;
      scoringState = processMissedNotes(scoringState, [note], 'mine');
      manager.processNote(note);
      if (isStale(now, note.startTime)) continue;
      addJudgmentPopup('miss', 0, 'mine', 'hit');
      applyHealth('miss');
      if (breaksCombo(comboBefore)) fx.comboBreak();
    } else if ((now - note.startTime) > maxWindow) {
      manager.processNote(note);
    }
  }

  for (const note of availableNotes) {
    if (note.type === 'catch' && now >= note.startTime && judgesCatch(note, isCatchAtStart)) {
      scoringState = judgeCatch(scoringState, note, 'catch');
    }
  }

  const startedKeys = holdKeys(scoringState.activeHolds.map(h => h.note));
  const startMissedKeys = holdKeys(manager.getMissedStartHolds());
  for (const note of availableNotes) {
    if (note.type === 'hold' && note.catchStart && now >= note.startTime) {
      const key = getHoldNoteKey(note);
      if (startedKeys.has(key) || startMissedKeys.has(key) || !judgesCatch(note, isCatchAtStart)) continue;
      scoringState = judgeCatch(scoringState, note, 'holdStart');
    }
  }

  for (const hold of scoringState.activeHolds) {
    if (hold.note.catchEnd && now >= hold.note.endTime!) {
      scoringState = judgeCatch(scoringState, hold.note, 'holdEnd', hold);
    }
  }
  const stillActiveKeys = holdKeys(scoringState.activeHolds.map(h => h.note));
  for (const note of manager.getMissedStartHolds()) {
    if (note.catchEnd && now >= note.endTime! && !stillActiveKeys.has(getHoldNoteKey(note)) && judgesCatch(note, isCatchAtEnd)) {
      scoringState = judgeCatch(scoringState, note, 'missedStartEnd');
    }
  }

  // Deliberately no limit on the past side, so a frame the loop never ran is caught up, not dropped
  const notesInWindow = availableNotes.filter(note =>
    note.type !== 'catch' && note.type !== 'mine' && note.startTime <= now + MISS_DETECTION_WINDOW &&
    // A block gets missed once, and not at all if a catch above just took it
    (note.block === undefined || (manager.isAvailable(note) && judgesMiss(note, isCatchAtStart)))
  );

  // Holds released early were judged then and can't miss again
  const releasedKeys = holdKeys(manager.getReleasedHolds());
  const missedStartHolds = manager.getMissedStartHolds();
  const { missedTapNotes, missedHoldStarts, missedHoldEnds } = findMissedNotes({
    judgmentTime: now,
    releaseTime: releaseNow,
    notes: notesInWindow,
    activeHolds: scoringState.activeHolds,
    missedStartHolds: missedStartHolds.filter(note =>
      !releasedKeys.has(getHoldNoteKey(note)) && judgesMiss(note, isCatchAtEnd)),
    od,
  });

  // Only holds that are still waiting for their start can miss it
  const managerActiveKeys = holdKeys(manager.getActiveHolds());
  const missedStartKeys = holdKeys(missedStartHolds);
  const newHoldStartMisses = missedHoldStarts.filter(note => {
    const key = getHoldNoteKey(note);
    return !managerActiveKeys.has(key) && !releasedKeys.has(key) && !missedStartKeys.has(key);
  });

  const applyMisses = (notes: MapNote[], missType: MissType, { clock, at, noteType, eventType, onEach }: {
    clock: number; at: (note: MapNote) => number; noteType: FxNoteType; eventType: FxEventType;
    onEach: (note: MapNote) => void;
  }): boolean => {
    if (notes.length === 0) return false;
    scoringState = processMissedNotes(scoringState, notes, missType);
    let anyFresh = false;
    for (const note of notes) {
      // The bookkeeping runs for late misses too, since it isn't just cosmetic
      onEach(note);
      if (isStale(clock, at(note))) continue;
      addJudgmentPopup('miss', clock - at(note), noteType, eventType);
      applyHealth('miss');
      anyFresh = true;
    }
    return anyFresh;
  };

  const comboBeforeTaps = scoringState.combo;
  const tapsBroke = applyMisses(missedTapNotes, 'tap', {
    clock: now, at: n => n.startTime, noteType: 'tap', eventType: 'hit',
    onEach: note => manager.processNote(note),
  });
  // One sound per broken combo, however many notes were missed this frame
  if (tapsBroke && breaksCombo(comboBeforeTaps)) {
    fx.comboBreak();
  }

  applyMisses(newHoldStartMisses, 'hold_start', {
    clock: now, at: n => n.startTime, noteType: 'hold', eventType: 'start',
    // Recoverable, since the hold can still be picked up while it lasts
    onEach: note => manager.missHoldStart(note),
  });

  const endedKeys = new Set<string>();
  applyMisses(missedHoldEnds.filter(h => !h.missedStart).map(h => h.note), 'hold_end', {
    clock: releaseNow, at: n => n.endTime!, noteType: 'hold', eventType: 'end',
    onEach: note => {
      fx.stopHoldLoop(note);
      endedKeys.add(getHoldNoteKey(note));
      // So it isn't found missed again next frame
      manager.releaseHold(note, releaseNow, 'miss');
    },
  });
  if (endedKeys.size > 0) {
    // So the keyup path can't judge it a second time
    scoringState = { ...scoringState, activeHolds: scoringState.activeHolds.filter(h => !endedKeys.has(getHoldNoteKey(h.note))) };
  }

  // A missed-start hold's end is a miss too, as the server counts it
  applyMisses(missedHoldEnds.filter(h => h.missedStart).map(h => h.note), 'hold_end', {
    clock: releaseNow, at: n => n.endTime!, noteType: 'hold', eventType: 'end',
    onEach: note => manager.processNote(note),
  });

  state.scoringState = scoringState;

  // No hold left held means no hold sound should still play
  const anyMiss = missedTapNotes.length > 0 || newHoldStartMisses.length > 0 || missedHoldEnds.length > 0;
  if (anyMiss && scoringState.activeHolds.length === 0) fx.stopAllHoldLoops();
}
