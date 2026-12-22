// Where the Timing tab's computed elements go, and its scene: what click and
// hover both hit-test, and what the renderer reads for the computed rects

import { UI_ELEMENTS, SNAP_INTERVALS } from '../../../../constants/uiConstants';
import {
  getTimingPointRowPosition, getTimingPointRowRect, getTimingPointDeleteRect, getTimingPointsListMetrics,
} from './timingPointLayout';
import type { Rect } from '../../../../constants/ui/editorElements';
import type { SceneNode } from '../scene';
import type { SetupMode } from '../setup/setupTabLayout';

interface SnapButton extends Rect {
  id: string;
  divisor: number | null;
  label: string;
}

// How much the +/- buttons adjust by
type AdjustField = 'bpm' | 'offset';

// `divisor` is a snap button's divisor, null for the custom one
// `field`, `delta` and `fine` describe a +/- button
// `index` is a timing-point row's, or its delete button's
export interface TimingSceneNode extends SceneNode {
  divisor?: number | null;
  label?: string;
  field?: AdjustField;
  delta?: number;
  fine?: boolean;
  index?: number;
}

// The snap divisor buttons left to right, the custom one last
export function getSnapButtonRects(): SnapButton[] {
  const { snapIntervalBase, snapIntervalButtonSpacing,
          snapIntervalButtonWidth, snapIntervalButtonHeight } = UI_ELEMENTS;

  const rectAt = (index: number): Rect => ({
    x: snapIntervalBase.x + index * snapIntervalButtonSpacing,
    y: snapIntervalBase.y,
    width: snapIntervalButtonWidth,
    height: snapIntervalButtonHeight
  });

  const buttons: SnapButton[] = SNAP_INTERVALS.map((interval, index) => ({
    ...rectAt(index),
    id: `snap-${interval.divisor}`,
    divisor: interval.divisor,
    label: interval.label
  }));

  buttons.push({
    ...rectAt(SNAP_INTERVALS.length),
    id: 'snap-custom',
    divisor: null,
    label: '1/x'
  });

  return buttons;
}

// The +/- buttons beside the BPM and offset fields: hover id → how they adjust
type AdjustButtonRect = 'bpmDecrease' | 'bpmIncrease' | 'offsetDecrease' | 'offsetIncrease' | 'bpmFineDec' | 'bpmFineInc' | 'offsetFineDec' | 'offsetFineInc';

const BPM_OFFSET_BUTTONS: readonly { id: string; rect: AdjustButtonRect; field: AdjustField; delta: number; fine: boolean }[] = [
  { id: 'bpm-decrease', rect: 'bpmDecrease', field: 'bpm', delta: -1, fine: false },
  { id: 'bpm-increase', rect: 'bpmIncrease', field: 'bpm', delta: 1, fine: false },
  { id: 'offset-decrease', rect: 'offsetDecrease', field: 'offset', delta: -1, fine: false },
  { id: 'offset-increase', rect: 'offsetIncrease', field: 'offset', delta: 1, fine: false },
  { id: 'bpm-fine-dec', rect: 'bpmFineDec', field: 'bpm', delta: -1, fine: true },
  { id: 'bpm-fine-inc', rect: 'bpmFineInc', field: 'bpm', delta: 1, fine: true },
  { id: 'offset-fine-dec', rect: 'offsetFineDec', field: 'offset', delta: -1, fine: true },
  { id: 'offset-fine-inc', rect: 'offsetFineInc', field: 'offset', delta: 1, fine: true },
];

// A rect cut to the list's visible columns; null when none of it shows
function clipX(rect: Rect, left: number, right: number): Rect | null {
  const x = Math.max(rect.x, left);
  const end = Math.min(rect.x + rect.width, right);
  return end < x ? null : { ...rect, x, width: end - x };
}

// The Timing tab's scene in click order, each node enabled exactly when the renderer draws it
export function timingTabScene({
  setupMode, hasAudio = false, isPlaying = false, metronomeEnabled = false,
  hasContent = false, timingPointCount = 0, scrollOffset = 0,
}: {
  setupMode: SetupMode;
  hasAudio?: boolean;
  isPlaying?: boolean;
  metronomeEnabled?: boolean;
  hasContent?: boolean;
  timingPointCount?: number;
  scrollOffset?: number;
}): TimingSceneNode[] {
  const U = UI_ELEMENTS;
  const listShown = setupMode !== 'choice' && timingPointCount > 0;
  const nodes: TimingSceneNode[] = [
    { id: 'metronome-toggle', rect: U.timingMetronomeToggle, enabled: true },
    { id: 'metronome-downbeat-toggle', rect: U.timingMetronomeDownbeatToggle, enabled: true },
    { id: 'metronome-volume', rect: U.timingMetronomeVolumeSlider, enabled: metronomeEnabled },
    ...getSnapButtonRects().map(({ id, divisor, label, ...rect }) => ({ id, divisor, label, rect, enabled: hasAudio })),
    { id: 'snap-preview', rect: U.snapPreviewButtonTiming, enabled: hasAudio && !isPlaying },
    { id: 'snap-all-to-beat', rect: U.snapAllButton, enabled: hasAudio && hasContent },
    { id: 'toggle-time-spacing', rect: U.timeSpacingToggle, enabled: hasAudio },
    { id: 'toggle-timing-points-timeline', rect: U.timingPointsInTimelineToggle, enabled: hasAudio },
    { id: 'toggle-advance-on-place', rect: U.advanceOnPlaceToggle, enabled: hasAudio },
    ...BPM_OFFSET_BUTTONS.map(button => ({ ...button, rect: U[button.rect], enabled: true })),
    { id: 'time-sig-numerator', rect: U.timeSignatureNumeratorInput, enabled: true },
    { id: 'time-sig-denominator', rect: U.timeSignatureDenominatorInput, enabled: true },
  ];

  if (setupMode !== 'choice') {
    nodes.push({ id: 'add-timing-point', rect: U.addTimingPointButton, enabled: true });
  }

  if (listShown) {
    const { canScrollLeft, canScrollRight, leftButton, rightButton, startX, maxVisibleWidth } =
      getTimingPointsListMetrics(timingPointCount, scrollOffset);
    nodes.push(
      { id: 'timing-scroll-left', rect: leftButton, enabled: canScrollLeft },
      { id: 'timing-scroll-right', rect: rightButton, enabled: canScrollRight },
    );
    const right = startX + maxVisibleWidth;
    const rows: TimingSceneNode[] = [], deletes: TimingSceneNode[] = [];
    for (let index = 0; index < timingPointCount; index++) {
      const { x, y } = getTimingPointRowPosition(index, scrollOffset);
      const del = clipX(getTimingPointDeleteRect(x, y), startX, right);
      if (del) deletes.push({ id: `delete-timing-${index}`, index, rect: del, enabled: true });
      const row = clipX(getTimingPointRowRect(x, y), startX, right);
      if (row) rows.push({ id: `timing-point-${index}`, index, rect: row, enabled: true });
    }
    nodes.push(...deletes, ...rows);
  }

  nodes.push(
    { id: 'bpm-input', rect: U.bpmInput, enabled: true },
    { id: 'offset-input', rect: U.offsetInput, enabled: true },
  );
  return nodes;
}
