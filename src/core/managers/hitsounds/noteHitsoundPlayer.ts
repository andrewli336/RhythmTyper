import hitsoundManager from '../hitsoundManager';
import { playSoundWithSkin } from '../skinAudio';
import { hasTapHitsound } from '../../../../shared/noteKinds';
import type { MapNote } from '../../../types/notes';

// A hold's 'hit' is a catch start, so it sounds like its start
export function playNoteHitsound(
  note: MapNote | null | undefined, eventType: 'hit' | 'start' | 'end' = 'hit', skinContext?: Parameters<typeof playSoundWithSkin>[1]
): void {
  if (!note?.hitsound || !hitsoundManager.initialized) {
    playSoundWithSkin('hitsound', skinContext);
  } else if (hasTapHitsound(note)) {
    hitsoundManager.playTapNote(note.hitsound);
  } else if (note.type === 'hold') {
    if (eventType === 'end') hitsoundManager.playHoldNoteEnd(note.hitsound);
    else hitsoundManager.playHoldNoteStart(note.hitsound);
  }
}
