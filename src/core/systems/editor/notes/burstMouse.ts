// The mouse on bursts in the compose tab: clicking a counter selects it
// With one selected, Shift-click and Shift-drag paint its keys
// A drag that starts on one of its keys removes keys instead

import settingsManager from '../../../managers/settingsManager';
import { audioManager } from '../../../managers/audioManager';
import { mapLayoutToPhysicalKey } from '../../keyboard/keyboardLayouts';
import { computeKeyboardLayout } from '../../keyboard/customKeyboardLayout';
import { editorKeys, keyboardLayoutSettings } from '../../keyboard/keyboardLayoutHelpers';
import { isInsideElement } from '../../../rendering/canvasUtility';
import { burstKeys } from '../../../../../shared/bursts';
import { burstAt } from '../../notes/burstLayout';
import { composeVisualTime } from '../compose/composeClock';
import { visibleDifficultyObjects } from '../compose/layerHelpers';
import { paintBurstKeys, updateBursts } from './burstEditing';
import { burstTimelineAt, burstTimelineBars, moveBurstEdge, timelineTimeAt } from './burstTimeline';
import { timelineWindowAt } from '../timeline/timelineLayout';
import { findActiveTimingPoint, getSubdivisionDuration, snapToNearestBeat } from '../timing/timingHelpers';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import type { Point } from '../../../../constants/ui/editorElements';
import { toggleId, updateOpenDifficulty } from '../editorDocument';
import type { EditorAudioState, EditorBurst, EditorDifficulty, EditorMapData, EditorMouseEvent, ObjectId, SetMapData, SetSelection } from '../editorDocument';
import type { EditorRef } from '../editorState';
import type { KeyBoundsOf } from './noteClickHelpers';

interface BurstMouseDownContext {
  editorRef: EditorRef;
  mapData: EditorMapData;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  selectedNotes: ReadonlySet<ObjectId>;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  setMapData: SetMapData;
  getKeyBounds: KeyBoundsOf;
}

interface BurstTimelineDownContext {
  editorRef: EditorRef;
  mapData: EditorMapData;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  audioState: Pick<EditorAudioState, 'duration'>;
  timelineZoom: number;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
}

// The compose tab's keyboard, laid out the way ComposeTabRenderer does it
function composeKeyboard(difficulty: EditorDifficulty | null | undefined) {
  return computeKeyboardLayout({
    settings: keyboardLayoutSettings(),
    customKeysConfig: {
      customKeysEnabled: difficulty?.customKeysEnabled || false,
      numberRowEnabled: difficulty?.numberRowEnabled || false,
      spacebarEnabled: difficulty?.spacebarEnabled || false,
    },
    context: 'editor',
  });
}

// The bursts the compose tab is drawing right now, as counter views
function composeBurstViews(difficulty: EditorDifficulty, hiddenLayerIds: ReadonlySet<string> | null | undefined): { burst: EditorBurst }[] {
  return visibleDifficultyObjects(difficulty, 'bursts', hiddenLayerIds).map(burst => ({ burst }));
}

// The physical key under `coords`, or null if there isn't one
function keyAt(coords: Point, mapData: EditorMapData, getKeyBounds: KeyBoundsOf): string | null {
  const layoutId = settingsManager.get('keyboard.layout');
  for (const key of editorKeys(mapData, layoutId)) {
    const bounds = getKeyBounds(key);
    if (bounds && isInsideElement(coords, bounds)) return key === ' ' ? ' ' : mapLayoutToPhysicalKey(key.toLowerCase(), layoutId);
  }
  return null;
}

const setBursts = (setMapData: SetMapData, change: (bursts: EditorBurst[]) => EditorBurst[], history?: boolean | 'merge'): void =>
  setMapData(prev => updateOpenDifficulty(prev, diff => {
    if (!diff.bursts) return null;
    const bursts = change(diff.bursts);
    return bursts === diff.bursts ? diff : { ...diff, bursts };
  }), history);

const paint = (setMapData: SetMapData, id: string, keys: string[], remove: boolean): void =>
  setBursts(setMapData, (bursts) => updateBursts(bursts, new Set([id]), b => paintBurstKeys(b, keys, remove)));

// Returns true if it used the press
export function handleBurstMouseDown(coords: Point, event: EditorMouseEvent, {
  editorRef, mapData, hiddenLayerIds, selectedNotes, setSelectedNotes, setSelectedTypingSections,
  setMapData, getKeyBounds,
}: BurstMouseDownContext): boolean {
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
  if (!difficulty?.bursts?.length) return false;
  const views = composeBurstViews(difficulty, hiddenLayerIds);
  const time = composeVisualTime(audioManager.getCurrentTime());
  const fade = settingsManager.get('visual.burstFadeDuration') ?? 0.2;

  const shown = burstAt(coords, views, composeKeyboard(difficulty), settingsManager.get('keyboard.layout'), time, fade);
  const hit = shown?.burst;
  if (hit && event.button === 2) {
    // Right-click deletes, the same as on a note
    setBursts(setMapData, bursts => bursts.filter(b => b.id !== hit.id));
    return true;
  }
  if (hit) {
    setSelectedNotes(prev => {
      if (!event.shiftKey) return prev.has(hit.id) ? prev : new Set([hit.id]);
      return toggleId(prev, hit.id);
    });
    setSelectedTypingSections(new Set());
    if (!event.shiftKey) {
      // A plain drag moves it and the rest of the selection like a note does, see noteMoveCommit.ts
      const noteMove = editorRef.current.drag.noteMove;
      noteMove.active = true;
      noteMove.startKey = shown.nearestKey;
      noteMove.hoverKey = shown.nearestKey;
    }
    return true;
  }

  const selected = difficulty.bursts.filter(b => selectedNotes.has(b.id));
  if (!event.shiftKey || selected.length !== 1) return false;
  const key = keyAt(coords, mapData, getKeyBounds);
  if (!key) return false;
  const [burst] = selected as [EditorBurst];
  const remove = burstKeys(burst).includes(key);
  editorRef.current.drag.burstPaint = { active: true, id: burst.id!, remove, keys: new Set([key]) };
  paint(setMapData, burst.id!, [key], remove);
  return true;
}

// True while a Shift-drag is painting a burst's keys
export function handleBurstPaintMove(coords: Point, { editorRef, mapData, getKeyBounds, setMapData }: Pick<BurstMouseDownContext, 'editorRef' | 'mapData' | 'getKeyBounds' | 'setMapData'>): boolean {
  const drag = editorRef.current.drag.burstPaint;
  if (!drag?.active) return false;
  const key = keyAt(coords, mapData, getKeyBounds);
  if (key && !drag.keys!.has(key)) {
    drag.keys!.add(key);
    paint(setMapData, drag.id!, [key], drag.remove);
  }
  return true;
}

// A press on an end of a burst's timeline bar drags that end and is used up; in the middle it
// selects the burst and still seeks, since the bar is as tall as the timeline
export function handleBurstTimelineDown(coords: Point, event: EditorMouseEvent, {
  editorRef, mapData, hiddenLayerIds, audioState, timelineZoom, setSelectedNotes, setSelectedTypingSections,
}: BurstTimelineDownContext): boolean {
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
  if (!difficulty?.bursts?.length || !(audioState.duration > 0)) return false;
  const window = timelineWindowAt(audioManager.getCurrentTime() || 0, audioState.duration, timelineZoom);
  const bars = burstTimelineBars(visibleDifficultyObjects(difficulty, 'bursts', hiddenLayerIds), UI_ELEMENTS.timeline, window);
  const hit = burstTimelineAt(coords, bars);
  if (!hit) return false;
  setSelectedNotes(prev => {
    if (!event.shiftKey) return prev.has(hit.burst.id) && hit.edge ? prev : new Set([hit.burst.id]);
    const next = new Set(prev);
    if (next.has(hit.burst.id) && !hit.edge) next.delete(hit.burst.id);
    else next.add(hit.burst.id);
    return next;
  });
  setSelectedTypingSections(new Set());
  if (!hit.edge) return false;
  editorRef.current.drag.burstEdge = { active: true, id: hit.burst.id!, edge: hit.edge, window, moved: false };
  return true;
}

// True while a burst's end is being dragged along the timeline
export function handleBurstEdgeMove(coords: Point, { editorRef, mapData, snapInterval, setMapData }: {
  editorRef: EditorRef; mapData: EditorMapData; snapInterval: number; setMapData: SetMapData;
}): boolean {
  const drag = editorRef.current.drag.burstEdge;
  if (!drag?.active) return false;
  const timingPoints = mapData.difficulties?.[mapData.currentDifficulty]?.timingPoints || [];
  const raw = timelineTimeAt(coords.x, UI_ELEMENTS.timeline, drag.window!);
  const timing = findActiveTimingPoint(timingPoints, raw);
  const time = timing ? snapToNearestBeat(raw, timing, snapInterval) : raw;
  const minLength = timing ? getSubdivisionDuration(timing, snapInterval) : 0.05;
  // The first step is the edit, and the rest of the drag gets folded into it
  setBursts(setMapData, (bursts) => updateBursts(bursts, new Set([drag.id!]), b => {
    const moved = moveBurstEdge(b, drag.edge!, time, minLength);
    return moved.startTime === b.startTime && moved.endTime === b.endTime ? b : moved;
  }), drag.moved ? 'merge' : false);
  drag.moved = true;
  return true;
}
