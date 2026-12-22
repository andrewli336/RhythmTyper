// Making and validating typing sections in the editor

import { spanOverlapsNote } from '../../notes/noteValidationHelpers';
import { DEFAULT_LAYER_ID } from '../compose/layerHelpers';
import { generateUniqueId } from '../../../../lib/utils/idGenerator';
// Filtered like the upload validator (shared/text.ts), so the server accepts editor text
import { filterToASCII } from '../../../../../shared/text';
import type { MapTypingSection } from '../../../../types/notes';
import type { EditorDifficulty, ObjectId } from '../editorDocument';

type TypingSectionResult =
  | { valid: false; reason: string }
  | { valid: true; section: MapTypingSection & { id: string; text: string; layer: string } };

// Sections can touch at a boundary, only overlapping time counts
const overlapsOtherSection = (startTime: number, endTime: number, existingSections: readonly MapTypingSection[]): boolean =>
  existingSections.some(section => startTime < section.endTime && endTime > section.startTime);

export function updateTypingSectionText<D extends Pick<EditorDifficulty, 'typingSections'>>(difficulty: D, editingSectionId: ObjectId, newText: string): D {
  const typingSections = difficulty.typingSections || [];
  if (!typingSections.some(section => section.id === editingSectionId)) return difficulty;
  return {
    ...difficulty,
    typingSections: typingSections.map(section => (section.id === editingSectionId ? { ...section, text: newText } : section)),
  };
}

export function addTypingSection<D extends Pick<EditorDifficulty, 'typingSections'>>(difficulty: D, newSection: MapTypingSection): D {
  const typingSections = [...(difficulty.typingSections || []), newSection].sort((a, b) => a.startTime - b.startTime);
  return { ...difficulty, typingSections };
}

export function validateAndCreateTypingSection(
  rawText: string, startTime: number | null | undefined, endTime: number, difficulty: Pick<EditorDifficulty, 'composedNotes' | 'typingSections'>, layer = DEFAULT_LAYER_ID
): TypingSectionResult {
  const filteredText = filterToASCII(rawText);

  if (!filteredText) {
    return { valid: false, reason: 'No valid ASCII text for typing section' };
  }

  if (startTime === null || startTime === undefined) {
    return { valid: false, reason: 'Missing start time for typing section' };
  }

  if ((difficulty.composedNotes || []).some(note => spanOverlapsNote(startTime, endTime, note))
    || overlapsOtherSection(startTime, endTime, difficulty.typingSections || [])) {
    return { valid: false, reason: 'Typing section overlaps with existing notes or sections' };
  }

  return { valid: true, section: { id: generateUniqueId(), startTime, endTime, text: filteredText, layer } };
}
