// A Ctrl/Cmd press on a timeline badge selects its note, or the whole block on a block's fill
// A plain press always seeks, since badges cover most of a busy song and would leave nowhere to seek

import { audioManager } from '../../../managers/audioManager';
import settingsManager from '../../../managers/settingsManager';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import { visibleDifficultyObjects } from '../compose/layerHelpers';
import { timelineWindowAt, CHORD_LABEL } from './timelineLayout';
import { cachedChordLabels, chordLabelFills, chordLabelAt } from './timelineChordLabels';
import type { Point } from '../../../../constants/ui/editorElements';
import type { MapNote } from '../../../../types/notes';
import type { EditorAudioState, EditorMapData, EditorMouseEvent, SetSelection } from '../editorDocument';

export interface TimelineNotesContext {
  mapData: EditorMapData;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  audioState: Pick<EditorAudioState, 'duration'>;
  timelineZoom: number;
}

interface TimelineNoteDownContext extends TimelineNotesContext {
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
}

// The notes under `coords` on the timeline right now, from a badge or a block's fill, or null
export function timelineNotesAt(coords: Point, { mapData, hiddenLayerIds, audioState, timelineZoom }: TimelineNotesContext): MapNote[] | null {
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
  if (!difficulty || !(audioState.duration > 0)) return null;
  // The classic timeline doesn't draw badges, so there's nothing to press on
  if (settingsManager.get('editor', 'classicTimeline')) return null;
  const timeline = UI_ELEMENTS.timeline;
  const { startTime, endTime } = timelineWindowAt(audioManager.getCurrentTime() || 0, audioState.duration, timelineZoom);
  const notes = visibleDifficultyObjects(difficulty, 'composedNotes', hiddenLayerIds);
  const badges = cachedChordLabels(notes, startTime, endTime, timeline, CHORD_LABEL);
  return chordLabelAt(coords, badges, chordLabelFills(badges, CHORD_LABEL), CHORD_LABEL);
}

// With Ctrl/Cmd held, a press on a badge selects instead of seeking
export const selectsTimelineNote = (event: Partial<EditorMouseEvent> | null | undefined): boolean => !!(event?.ctrlKey || event?.metaKey);

// Selects whatever a Ctrl/Cmd press on the timeline landed on, true if it used the press
export function handleTimelineNoteDown(coords: Point, event: EditorMouseEvent, ctx: TimelineNoteDownContext): boolean {
  if (!selectsTimelineNote(event)) return false;
  const notes = timelineNotesAt(coords, ctx);
  if (!notes) return false;
  const ids = notes.map(n => n.id);
  ctx.setSelectedNotes(prev => {
    if (!event.shiftKey) return new Set(ids);
    // Shift: if the whole block is selected it gets deselected, otherwise every member gets selected
    const next = new Set(prev);
    const allIn = ids.every(id => next.has(id));
    ids.forEach(id => (allIn ? next.delete(id) : next.add(id)));
    return next;
  });
  ctx.setSelectedTypingSections(new Set());
  return true;
}
