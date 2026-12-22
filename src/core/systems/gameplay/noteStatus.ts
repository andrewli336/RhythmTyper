// Where a note is in its lifecycle during a play, and what NoteStateManager keeps for each

import type { NoteType } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';

export const NoteStatus = {
  AVAILABLE: 'available',      // Can be hit
  ACTIVE: 'active',            // Hold note being held
  FADING: 'fading',            // Hit/released, fading out visually
  MISSED_START: 'missed_start', // Hold with missed start (recoverable)
  RELEASED_EARLY: 'released_early', // Hold released too early (unreachable)
  PROCESSED: 'processed',      // Fully processed, removed from game
  LINKED: 'linked'             // A hold whose block is held on another key, drawn but never judged
} as const;

export type NoteStatus = typeof NoteStatus[keyof typeof NoteStatus];

// Kept in sets so the per-frame checks don't go over every note
export const TRACKED_STATUSES: readonly NoteStatus[] = [NoteStatus.ACTIVE, NoteStatus.MISSED_START, NoteStatus.RELEASED_EARLY];

// Times are on the VISUAL clock (only for drawing)
interface NoteTiming {
  hitTime: number | null;
  actualHitTime: number | null;
  releaseTime: number | null;
}

interface NoteVisual {
  releasedWithMiss?: boolean;
}

export interface NoteState {
  note: MapNote;
  status: NoteStatus;
  order: number;
  timing: NoteTiming;
  visual: NoteVisual;
  minePassed?: boolean;
}

export interface NoteWithMetadata extends MapNote {
  hitTime?: number;
  actualHitTime?: number;
  releaseTime?: number;
  releasedWithMiss?: boolean;
}

export const initialTiming = (): NoteTiming => ({
  hitTime: null, actualHitTime: null, releaseTime: null,
});

export const initialVisual = (): NoteVisual => ({});

// `type` might be missing on a note from an old file
interface IdentifiedNote {
  key: string;
  startTime: number;
  endTime?: number;
  type?: NoteType;
}

// Key, time and kind (plus a hold's end), the same way the server dedupes notes
export const noteIdOf = (note: IdentifiedNote): string => {
  if (note.type === 'hold') return `${note.key}_${note.startTime}_${note.endTime}_hold`;
  return `${note.key}_${note.startTime}_${note.type ?? 'unknown'}`;
};

export const isDrawnStatus = (status: NoteStatus): boolean =>
  status === NoteStatus.AVAILABLE ||
  status === NoteStatus.ACTIVE ||
  status === NoteStatus.LINKED ||
  status === NoteStatus.FADING ||
  status === NoteStatus.MISSED_START ||
  status === NoteStatus.RELEASED_EARLY;

// A copy for the renderer that carries its hit and release times
export const noteWithMetadataOf = (state: NoteState): NoteWithMetadata => {
  const noteWithMetadata: NoteWithMetadata = { ...state.note };

  if (state.timing.hitTime !== null) {
    noteWithMetadata.hitTime = state.timing.hitTime;
  }
  if (state.timing.actualHitTime !== null) {
    noteWithMetadata.actualHitTime = state.timing.actualHitTime;
  }
  if (state.timing.releaseTime !== null) {
    noteWithMetadata.releaseTime = state.timing.releaseTime;
  }

  if (state.status === NoteStatus.RELEASED_EARLY || state.visual.releasedWithMiss) {
    noteWithMetadata.releasedWithMiss = true;
  }

  return noteWithMetadata;
};
