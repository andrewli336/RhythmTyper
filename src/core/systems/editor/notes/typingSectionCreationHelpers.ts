// Saving the typing section dialog: either a new section from a recorded draft, or new
// text for an existing one (see compose/typingDraft.ts)

import { filterToASCII } from '../../../../../shared/text';
import { validateAndCreateTypingSection, updateTypingSectionText, addTypingSection } from './typingSectionHelpers';
import { DEFAULT_LAYER_ID } from '../compose/layerHelpers';
import { updateOpenDifficulty } from '../editorDocument';
import type { TypingDraft } from '../compose/typingDraft';
import type { EditorMapData, SetMapData } from '../editorDocument';

// True when the dialog is done: saved, or a new section that couldn't be made
// False keeps it open so the text can be fixed
export function processTypingSectionCreation(draft: TypingDraft, mapData: EditorMapData, setMapData: SetMapData, activeLayerId = DEFAULT_LAYER_ID): boolean {
  // Only a draft that's at the dialog has text
  if (!draft || !('text' in draft) || !draft.text) return false;
  const text = filterToASCII(draft.text);
  if (!text) return false;
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
  if (!difficulty) return false;

  if (draft.step === 'editing') {
    const { id } = draft.section;
    setMapData(prev => updateOpenDifficulty(prev, d => updateTypingSectionText(d, id, text)));
    return true;
  }

  const result = validateAndCreateTypingSection(text, draft.start, draft.end, difficulty, activeLayerId);
  if (result.valid) {
    setMapData(prev => updateOpenDifficulty(prev, d => addTypingSection(d, result.section)));
  }
  return true;
}
