// Converts a difficulty from the file's ms to gameplay's seconds, via the server's shared conversion

import * as shared from '../../../../shared/scoring/modTransforms';
import type { MapNote, MapTypingSection } from '../../../types/notes';
import type { RtmFileNote, RtmFileTypingSection } from './rtmValidation';

export function notesToSeconds(notes: readonly RtmFileNote[] | null | undefined): MapNote[] {
  // A file's hitsound can be null, which a MapNote leaves out
  // Gameplay treats both the same
  return shared.notesToSeconds(notes) as MapNote[];
}

export function typingSectionsToSeconds(sections: readonly RtmFileTypingSection[] | null | undefined): MapTypingSection[] {
  return shared.typingSectionsToSeconds(sections);
}
