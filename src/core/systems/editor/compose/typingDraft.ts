// A typing section that's being made or edited in the compose tab, kept as one value:
//
//   null                                  nothing going on
//   { step: 'recording', start }          start marked, waiting for the end
//   { step: 'naming', start, end, text }  the dialog, for a new section
//   { step: 'editing', section, text }    the dialog, for an existing one
//
// Times are snapped seconds, and closing the dialog throws the draft away
import type { MapTypingSection } from '../../../../types/notes';

export type TypingDraft =
  | { step: 'recording'; start: number }
  | { step: 'naming'; start: number; end: number; text: string }
  | { step: 'editing'; section: MapTypingSection; text: string }
  | null;

export const startRecording = (start: number): TypingDraft => ({ step: 'recording', start });

// The end has to come after the start, or the draft is left as it was
export function finishRecording(draft: TypingDraft, end: number): TypingDraft {
  if (draft?.step !== 'recording' || !(end > draft.start)) return draft;
  return { step: 'naming', start: draft.start, end, text: '' };
}

export const editSection = (section: MapTypingSection): TypingDraft => ({ step: 'editing', section, text: section.text || '' });

export const withText = (draft: TypingDraft, text: string): TypingDraft =>
  (draft?.step === 'naming' || draft?.step === 'editing' ? { ...draft, text } : draft);

// The marked start the compose tab draws, or null
export const recordingStart = (draft: TypingDraft): number | null =>
  (draft?.step === 'recording' || draft?.step === 'naming' ? draft.start : null);

export const isTypingDialogOpen = (draft: TypingDraft): boolean => draft?.step === 'naming' || draft?.step === 'editing';
