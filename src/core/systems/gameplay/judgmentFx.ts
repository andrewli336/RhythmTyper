// Judging only asks `fx` for feedback, never the audio or screen, so the same code runs live,
// in a replay viewer, and headless on the server where all of these do nothing
//
//   addJudgmentPopup(judgment, timeDiff, noteType, eventType, extraData?)
//   addHitEffect(key, judgment, noteTime, noteType)
//   addGlowHitEffect(key, judgment, noteTime, noteType, eventType, noteEndTime)
//   playNoteHitsound(note, eventType)
//   setLastHitTiming({ value })       the UR bar tick (whoever receives it stamps the time)
//   startHoldLoop(note) / stopHoldLoop(note) / stopAllHoldLoops()
//   moveHoldLoop(from, to)            a block hold handed to another of its keys
//   comboBreak()
//   typingSound(name)                 'typesound' | 'correctsound'
//   burstSound()                      a press that a burst note counted

import type { Judgment, NoteType } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';

export type FxNoteType = NoteType | 'typing';

// 'complete' is a typing section or burst finishing, 'timeout' a typing section running out
export type FxEventType = 'hit' | 'start' | 'end' | 'complete' | 'timeout';

export type TypingSoundName = 'typesound' | 'correctsound';

export interface JudgmentPopupExtra {
  completionProgress: string;
  partialProgress?: string;
  wpm?: number;
  words?: number;
  timeElapsed?: number;
  scoreGained?: number;
  combo?: number;
}

export interface LastHitTiming {
  value: number;
}

export interface AudioFx {
  startHoldLoop(note: MapNote): void;
  stopHoldLoop(note: MapNote): void;
  moveHoldLoop?(from: MapNote, to: MapNote): void;
  stopAllHoldLoops(): void;
  comboBreak(): void;
  typingSound(name: TypingSoundName): void;
  burstSound(): void;
}

export interface JudgmentFx extends AudioFx {
  addJudgmentPopup(
    judgment: Judgment, timeDiff: number, noteType: FxNoteType, eventType: FxEventType, extraData?: JudgmentPopupExtra,
  ): void;
  // noteTime is the note's start (a hold's end for its end), for its snap colour
  addHitEffect(key: string, judgment: Judgment, noteTime: number, noteType: FxNoteType): void;
  addGlowHitEffect(
    key: string, judgment: Judgment, noteTime: number, noteType: FxNoteType, eventType: FxEventType,
    noteEndTime: number | null | undefined,
  ): void;
  playNoteHitsound(note: MapNote, eventType: FxEventType): void;
  setLastHitTiming(timing: LastHitTiming): void;
}

const noop = () => {};

export const SILENT_FX: Readonly<Required<JudgmentFx>> = Object.freeze({
  startHoldLoop: noop, stopHoldLoop: noop, moveHoldLoop: noop, stopAllHoldLoops: noop, comboBreak: noop,
  typingSound: noop, burstSound: noop, addJudgmentPopup: noop, addHitEffect: noop, addGlowHitEffect: noop,
  playNoteHitsound: noop, setLastHitTiming: noop
});
