// The domain types both sides share: notes, judgments, mods and grades
// One difficulty shape for both units: uploads are in ms, and the client and formulas use seconds
// notesToSeconds (scoring/modTransforms.ts) is the one conversion between them

export type NoteType = 'tap' | 'catch' | 'mine' | 'hold' | 'burst';
export type BlockId = string | number;

export interface Note {
  type: NoteType;
  key: string;
  startTime: number;
  // Holds and bursts
  endTime?: number;
  // A hold whose start or end is caught instead of pressed or released
  catchStart?: boolean;
  catchEnd?: boolean;
  // Block notes, see blocks.ts: members share an id, and bridges are the keys drawn joined
  block?: BlockId;
  bridges?: string[];
  // Bursts, see bursts.ts: every key in it, and how many presses it needs
  keys?: string[];
  count?: number;
}

// A note the way an .rtm file stores it: a point note can use `time` for its start
export type FileNote = Omit<Note, 'startTime'> & { startTime?: number; time?: number };

export interface TypingSection {
  startTime: number;
  endTime: number;
  text?: string;
}

export type Judgment = 'perfect' | 'good' | 'ok' | 'miss' | 'caught' | 'catch_miss';

// A play's counts, with catch counts null, not 0, if the play didn't record any
export interface Judgments {
  perfect: number;
  good: number;
  ok: number;
  miss: number;
  caught?: number | null;
  catch_miss?: number | null;
}

// A mod as it's stored or sent: a short name, any spelling resolveMod knows, or a mod object
export type ModRef = string | { id?: string; shortName?: string };

// The values a play's unranked mods ran at, recorded with the score and replay
// The server checks each one against the mods the play uses
export interface ModSettings {
  rate?: number;
  preservePitch?: boolean;
  od?: number;
  seed?: number;
}

// The OD a play judges at: a number, or the Custom OD mod's windows under a rate
// See odCalculations.realTimeOD
export type JudgingOD = number | { od: number; rate: number };

// Hit windows in song-time ms, each one plus or minus
export interface HitWindows {
  great: number;
  good: number;
  ok: number;
}

export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
