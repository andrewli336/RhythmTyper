// The compose tab's clock for drawing and clicking notes: raw song time minus timing.audioOffset
// It's not gameplay's visual clock, whose visualOffset would draw a paused frame early or late
// Placing notes while mapping live still uses the raw song time

import settingsManager from '../../../managers/settingsManager';
import { applyOffset } from '../../timing/timingOffset';
import { getNoteFadeDuration } from '../../../rendering/noteApproach';
import { noteEnd, notesInRange } from '../notes/noteTimeIndex';
import type { TimedNote } from '../notes/noteTimeIndex';

export const composeVisualOffsetMs = (): number => settingsManager.get('timing.audioOffset');

// For comparing note times directly
// The approach calculators apply composeVisualOffsetMs() themselves
export const composeVisualTime = (rawTime: number): number => applyOffset(rawTime, composeVisualOffsetMs());

// The same bounds as calculateTapNoteApproach's shouldShow, so the renderer and the click
// hit-test both get their notes from here
export const composeWindowNotes = <N extends TimedNote>(
  notes: readonly N[] | null | undefined, visualTime: number, approachTime: number, fadeDuration: number = getNoteFadeDuration()
): N[] =>
  notesInRange(notes, visualTime - fadeDuration, visualTime + approachTime);

// The drawn notes, fading ones included, nearest first so a click takes an incoming note
// over one fading out on the same key
export const selectableComposeNotes = <N extends TimedNote>(notes: readonly N[] | null | undefined, visualTime: number, approachTime: number): N[] => {
  const fadeDuration = getNoteFadeDuration();
  const distance = (note: N): number =>
    (visualTime < note.startTime ? note.startTime - visualTime : Math.max(0, visualTime - noteEnd(note)));
  return composeWindowNotes(notes, visualTime, approachTime, fadeDuration)
    .map(note => ({ note, d: distance(note), upcoming: note.startTime >= visualTime }))
    .sort((a, b) => a.d - b.d || Number(b.upcoming) - Number(a.upcoming))
    .map(({ note }) => note);
};
