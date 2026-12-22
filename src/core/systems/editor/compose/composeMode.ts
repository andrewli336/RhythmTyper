// The Compose tab's note modes in button order, used by the buttons and by note placement
// `needs` is the Custom option that has to be on for the mode to exist
import type { NoteType } from '../../../../../shared/types';
import type { CustomFlags } from '../editorDocument';

export type ComposeModeId = 'regular' | 'hold' | 'catch' | 'mine' | 'burst';

export interface ComposeMode {
  mode: ComposeModeId;
  label: string;
  id: string;
  noteType: NoteType;
  needs?: keyof CustomFlags;
}

const COMPOSE_MODES: readonly ComposeMode[] = Object.freeze([
  { mode: 'regular', label: 'Tap', id: 'compose-mode-tap', noteType: 'tap' },
  { mode: 'hold', label: 'Hold', id: 'compose-mode-hold', noteType: 'hold' },
  { mode: 'catch', label: 'Catch', id: 'compose-mode-catch', noteType: 'catch', needs: 'catchNotesEnabled' },
  { mode: 'mine', label: 'Mine', id: 'compose-mode-mine', noteType: 'mine', needs: 'mineNotesEnabled' },
  // Placed like a hold, but a burst is kept apart from the notes (burstEditing.ts)
  { mode: 'burst', label: 'Burst', id: 'compose-mode-burst', noteType: 'burst', needs: 'burstNotesEnabled' },
]);

// The modes the open difficulty offers, in button order
export const availableComposeModes = (difficulty: CustomFlags | null | undefined): ComposeMode[] =>
  COMPOSE_MODES.filter(m => !m.needs || !!difficulty?.[m.needs]);

// A mode can stop being available (option off, another difficulty), so one the difficulty
// doesn't offer counts as 'regular'
export function effectiveComposeMode<M extends string>(composeMode: M, difficulty: CustomFlags | null | undefined): M | 'regular' {
  return availableComposeModes(difficulty).some(m => m.mode === composeMode) ? composeMode : 'regular';
}

// The note type a mode places, or null for a mode we don't know
export const composeNoteType = (composeMode: string): NoteType | null =>
  COMPOSE_MODES.find(m => m.mode === composeMode)?.noteType ?? null;
