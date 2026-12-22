// The one place that knows where every note is in its lifecycle during a play

import { BurstTracker } from './burstTracker';
import { NoteFadeCleanups } from './noteFadeCleanups';
import {
  NoteStatus, TRACKED_STATUSES, initialTiming, initialVisual, noteIdOf, isDrawnStatus, noteWithMetadataOf,
  type NoteState, type NoteWithMetadata,
} from './noteStatus';
import type { GameplayBurst } from './burstTracker';
import type { BlockId, Judgment } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';

const EMPTY_NOTES: readonly MapNote[] = Object.freeze([]);

type ReleasedHold = MapNote & { releaseTime: number | null };

interface NoteStateManagerOptions {
  fadeDuration?: () => number;
}

export class NoteStateManager {
  fadeDuration: () => number;
  notes: Map<string, NoteState>;
  fadeCleanups: NoteFadeCleanups;
  _byStatus: Map<NoteStatus, Set<NoteState>>;
  _endedEarly: Set<NoteState>;
  _blocks: Map<BlockId, NoteState[]>;
  _spent: Set<NoteState>;
  bursts: BurstTracker;
  _cachedAllNotes: MapNote[];
  _statesByTime: NoteState[];
  _renderHead: number;
  _availableHead: number;
  _initialNotes?: readonly MapNote[];

  // How long in seconds a hit note stays FADING before PROCESSED
  // It's only for display, and judging never waits on it
  constructor({ fadeDuration = () => 0 }: NoteStateManagerOptions = {}) {
    this.fadeDuration = fadeDuration;
    this.notes = new Map();

    this.fadeCleanups = new NoteFadeCleanups(noteId => {
      const state = this.notes.get(noteId);
      if (state && state.status === NoteStatus.FADING) {
        this._setStatus(state, NoteStatus.PROCESSED);
      }
    });

    // Only _setStatus changes a status, and it keeps this up to date
    this._byStatus = new Map(TRACKED_STATUSES.map((status): [NoteStatus, Set<NoteState>] => [status, new Set()]));

    // Holds whose key came up before their end, however they were judged
    this._endedEarly = new Set();

    // Block id -> the states of its notes (see notes/blocks.ts)
    this._blocks = new Map();
    // Notes cleared by another key in their block, so a press on one is used up, not early
    this._spent = new Set();

    // The run's burst notes, which don't count as notes here (burstTracker.ts)
    this.bursts = new BurstTracker();

    // The same reference every time, for caches further down
    this._cachedAllNotes = [];

    // Sorted by start time with heads, so per-frame queries only scan notes near now
    this._statesByTime = [];
    this._renderHead = 0;
    this._availableHead = 0;
  }

  initialize(notes: readonly MapNote[], bursts: readonly GameplayBurst[] = []): void {
    this.bursts.initialize(bursts);
    this.notes.clear();
    this.fadeCleanups.clear();
    this._byStatus.forEach(set => set.clear());
    this._endedEarly.clear();
    this._blocks.clear();
    this._spent.clear();

    notes.forEach(note => {
      const noteId = noteIdOf(note);
      this.notes.set(noteId, {
        note: { ...note },
        status: NoteStatus.AVAILABLE,
        order: this.notes.size,
        timing: initialTiming(),
        visual: initialVisual()
      });
    });

    this.notes.forEach(state => {
      const { block } = state.note;
      if (block === undefined) return;
      const states = this._blocks.get(block);
      if (states) states.push(state);
      else this._blocks.set(block, [state]);
    });

    // As passed in, for whole-difficulty work like the renderer's simultaneous colouring
    this._initialNotes = notes;

    this._cachedAllNotes = Array.from(this.notes.values(), state => state.note);

    this._statesByTime = Array.from(this.notes.values())
      .sort((a, b) => a.note.startTime - b.note.startTime);
    this._renderHead = 0;
    this._availableHead = 0;
  }

  _setStatus(state: NoteState, status: NoteStatus): void {
    this._byStatus.get(state.status)?.delete(state);
    state.status = status;
    this._byStatus.get(status)?.add(state);
  }

  reset(): void {
    this.fadeCleanups.clear();

    this._byStatus.forEach(set => set.clear());
    this._endedEarly.clear();
    this._spent.clear();
    this.bursts.reset();
    this.notes.forEach((state) => {
      state.status = NoteStatus.AVAILABLE;
      state.timing = initialTiming();
      state.visual = initialVisual();
      delete state.minePassed;
    });
    this._renderHead = 0;
    this._availableHead = 0;
  }

  // A judgment settles the note's whole block, or just the note when it has none
  _statesOf(note: MapNote): NoteState[] {
    const state = this.notes.get(noteIdOf(note));
    if (!state) return [];
    return this._blocks.get(state.note.block!) ?? [state];
  }

  blockMembers(note: MapNote): MapNote[] | null {
    return this._blocks.get(note.block!)?.map(state => state.note) ?? null;
  }

  isAvailable(note: MapNote): boolean {
    return this.notes.get(noteIdOf(note))?.status === NoteStatus.AVAILABLE;
  }

  _spendOthers(note: MapNote): void {
    const noteId = noteIdOf(note);
    for (const state of this._statesOf(note)) {
      if (noteIdOf(state.note) !== noteId) this._spent.add(state);
    }
  }

  // A press on a block another key already cleared, from `before` seconds ahead until it's over
  isSpentPress(key: string, t: number, before: number, after: number): boolean {
    for (const state of this._spent) {
      const { note } = state;
      const until = note.type === 'hold' ? note.endTime! : note.startTime + after;
      if (t > until) this._spent.delete(state);
      else if (note.key.toLowerCase() === key.toLowerCase() && t >= note.startTime - before) return true;
    }
    return false;
  }

  // hitTime is on the VISUAL clock (only for drawing)
  hitTapNote(note: MapNote, hitTime: number): void {
    for (const state of this._statesOf(note)) {
      this._setStatus(state, NoteStatus.FADING);
      state.timing.hitTime = hitTime;
      this.fadeCleanups.schedule(noteIdOf(state.note), this.fadeDuration() * 1000);
    }
    this._spendOthers(note);
  }

  // A lone catch just goes, but a block fades out together whatever cleared it
  catchNote(note: MapNote, hitTime: number): void {
    if (note.block === undefined) this.processNote(note);
    else this.hitTapNote(note, hitTime);
  }

  // actualHitTime is on the VISUAL clock (only for drawing)
  startHold(note: MapNote, actualHitTime: number): void {
    const noteId = noteIdOf(note);
    for (const state of this._statesOf(note)) {
      const held = noteIdOf(state.note) === noteId;
      this._setStatus(state, held ? NoteStatus.ACTIVE : NoteStatus.LINKED);
      state.timing.actualHitTime = actualHitTime;
    }
    this._spendOthers(note);
  }

  // A block hold let go while another member's key is down passes to that member
  handOffHold(from: MapNote, to: MapNote): void {
    const fromState = this.notes.get(noteIdOf(from));
    const toState = this.notes.get(noteIdOf(to));
    if (!fromState || !toState) return;
    toState.timing = { ...toState.timing, ...fromState.timing };
    this._setStatus(toState, NoteStatus.ACTIVE);
    this._setStatus(fromState, NoteStatus.LINKED);
    // Its key is now used up like the block's other keys, so pressing it does nothing
    this._spent.add(fromState);
  }

  // releaseTime is on the visual clock and only used for drawing
  // judgedAt, on the release clock, decides whether the hold ended early
  releaseHold(note: MapNote, releaseTime: number, judgment: Judgment, judgedAt: number = releaseTime): void {
    for (const state of this._statesOf(note)) this._releaseState(state, releaseTime, judgment, judgedAt);
  }

  _releaseState(state: NoteState, releaseTime: number, judgment: Judgment, judgedAt: number): void {
    state.timing.releaseTime = releaseTime;
    if (judgedAt < state.note.endTime!) this._endedEarly.add(state);

    if (judgment === 'miss') {
      this._setStatus(state, NoteStatus.RELEASED_EARLY);
    } else if (judgment === 'catch_miss') {
      // Drawn as released early but kept FADING, since judging reads RELEASED_EARLY
      // and drawing must never move a judgment
      this._setStatus(state, NoteStatus.FADING);
      state.visual.releasedWithMiss = true;
    } else {
      this._setStatus(state, NoteStatus.FADING);
      this.fadeCleanups.schedule(noteIdOf(state.note), this.fadeDuration() * 1000);
    }
  }

  missHoldStart(note: MapNote): void {
    for (const state of this._statesOf(note)) this._setStatus(state, NoteStatus.MISSED_START);
    this._spendOthers(note);
  }

  // Its arrival is checked once, so only a key held then sets it off, not one pressed later
  passMine(note: MapNote): void {
    const state = this.notes.get(noteIdOf(note));
    if (state) state.minePassed = true;
  }

  isMinePassed(note: MapNote): boolean {
    return !!this.notes.get(noteIdOf(note))?.minePassed;
  }

  processNote(note: MapNote): void {
    for (const state of this._statesOf(note)) this._setStatus(state, NoteStatus.PROCESSED);
    this._spendOthers(note);
  }

  _statesIn(status: NoteStatus): NoteState[] {
    const tracked = this._byStatus.get(status);
    if (tracked) return [...tracked].sort((a, b) => a.order - b.order);
    const result: NoteState[] = [];
    this.notes.forEach(state => {
      if (state.status === status) result.push(state);
    });
    return result;
  }

  // The head skips PROCESSED notes, and early-released holds that end before `tail`
  // Those holds never get processed and would otherwise hold the head back for the rest of the song
  // The head only moves forward until reset()
  getNotesWithMetadata(horizon = Infinity, tail = -Infinity): NoteWithMetadata[] {
    const result: NoteWithMetadata[] = [];
    const states = this._statesByTime;

    while (this._renderHead < states.length) {
      const { status, note, visual } = states[this._renderHead];
      const gone = status === NoteStatus.PROCESSED ||
        ((status === NoteStatus.RELEASED_EARLY || visual.releasedWithMiss) && note.endTime! < tail);
      if (!gone) break;
      this._renderHead++;
    }

    for (let i = this._renderHead; i < states.length; i++) {
      const state = states[i];
      if (state.note.startTime > horizon) break;
      if (isDrawnStatus(state.status)) {
        result.push(noteWithMetadataOf(state));
      }
    }

    return result;
  }

  // Every note whatever its status, so the simultaneous colours don't change when you hit them
  getAllNotes(): MapNote[] {
    return this._cachedAllNotes;
  }

  getInitialNotes(): readonly MapNote[] {
    return this._initialNotes || EMPTY_NOTES;
  }

  getActiveHolds(): MapNote[] {
    return this._statesIn(NoteStatus.ACTIVE).map(state => state.note);
  }

  getReleasedHolds(): ReleasedHold[] {
    return this._statesIn(NoteStatus.RELEASED_EARLY).map(state => ({
      ...state.note,
      releaseTime: state.timing.releaseTime
    }));
  }

  // Pressing inside a hold that was let go early is the key coming back down, not a press for
  // the next note
  // An early release judged OK stays FADING, so the status alone can't tell this
  endedEarlyHolds(t: number): MapNote[] {
    const result: MapNote[] = [];
    for (const state of this._endedEarly) {
      if (state.note.endTime! < t) this._endedEarly.delete(state);
      else result.push(state.note);
    }
    return result;
  }

  getMissedStartHolds(): MapNote[] {
    return this._statesIn(NoteStatus.MISSED_START).map(state => state.note);
  }

  // There's deliberately no limit on the past side
  // A note left AVAILABLE behind the clock, after a stalled frame, still has to be found and missed
  getAvailableNotes(until = Infinity): MapNote[] {
    const states = this._statesByTime;
    while (this._availableHead < states.length &&
           states[this._availableHead].status !== NoteStatus.AVAILABLE) {
      this._availableHead++;
    }
    const result: MapNote[] = [];
    for (let i = this._availableHead; i < states.length; i++) {
      const state = states[i];
      if (state.note.startTime > until) break;
      if (state.status === NoteStatus.AVAILABLE) result.push(state.note);
    }
    return result;
  }

  cleanup(): void {
    this.fadeCleanups.clear();
  }

  // Keeps hit notes FADING while paused (the frozen circle stays on screen)
  pause(): void {
    this.fadeCleanups.pause();
  }

  resume(): void {
    this.fadeCleanups.resume();
  }
}
