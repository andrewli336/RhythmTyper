// The per-difficulty options under Setup's "Custom (Unranked)" switch, in draw order
// Adding an option is one entry here
// `strips` picks the notes removed when the option is turned off
// Options without it, like catch, block and mine, only hide their editor controls

import { customFeatures } from '../../../../../shared/noteKinds';
import { NUMBER_ROW_KEY_SET } from '../../../../../shared/keys';
import type { CustomFeatures } from '../../../../../shared/noteKinds';
import type { CustomFlags } from '../editorDocument';

// The per-difficulty flag for an option under Custom (not the switch itself)
export type CustomOptionFlag = Exclude<keyof CustomFlags, 'customKeysEnabled'>;

// What an option reads from a note
type KeyedNote = { key?: string };

interface CustomOption {
  flag: CustomOptionFlag;
  feature: keyof CustomFeatures;
  label: string;
  id: string;
  strips?: (note: KeyedNote) => boolean;
}

export const CUSTOM_OPTIONS: readonly CustomOption[] = Object.freeze([
  { flag: 'numberRowEnabled', feature: 'numberRow', label: 'Number row (1-0)', id: 'number-row-checkbox', strips: (n: KeyedNote) => NUMBER_ROW_KEY_SET.has(n.key!) },
  { flag: 'spacebarEnabled', feature: 'spacebar', label: 'Spacebar', id: 'spacebar-checkbox', strips: (n: KeyedNote) => n.key === ' ' },
  { flag: 'catchNotesEnabled', feature: 'catchNotes', label: 'Catch notes', id: 'catch-notes-checkbox' },
  { flag: 'blockNotesEnabled', feature: 'blockNotes', label: 'Block notes', id: 'block-notes-checkbox' },
  { flag: 'mineNotesEnabled', feature: 'mineNotes', label: 'Mine notes', id: 'mine-notes-checkbox' },
  { flag: 'burstNotesEnabled', feature: 'burstNotes', label: 'Burst notes', id: 'burst-notes-checkbox' },
]);

// The keys the Custom switch adds, whose notes go when it's turned off
export const isCustomKeyNote = (note: KeyedNote): boolean => NUMBER_ROW_KEY_SET.has(note.key!) || note.key === ' ';

// Works out a loaded difficulty's Custom flags from its notes and its file
// The number row, spacebar and the switch itself stay on if the file says so
// The note-kind options only follow which notes are there
export function editorFeatureFlags(notes: unknown, stored: CustomFlags = {}): Required<CustomFlags> {
  const features = customFeatures(notes);
  const flags = { customKeysEnabled: !!stored.customKeysEnabled || features.customKeys } as Required<CustomFlags>;
  for (const option of CUSTOM_OPTIONS) {
    flags[option.flag] = features[option.feature] || (!!option.strips && !!stored[option.flag]);
  }
  return flags;
}
