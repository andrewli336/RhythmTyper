// Selecting notes in the editor by clicking their visible approach circles, or a
// block's approach outline

import settingsManager from '../../../managers/settingsManager';
import { composeVisualOffsetMs, composeVisualTime, selectableComposeNotes } from '../compose/composeClock';
import { calculateTapNoteApproach, calculateHoldNoteApproach, resolveApproachBeatGrid } from '../../../rendering/noteApproach';
import { holdApproachPlan } from '../../notes/holdApproachPlan';
import { groupBlocks } from '../../notes/blocks';
import { mapPhysicalToLayoutKey } from '../../keyboard/keyboardLayouts';
import { isPointNote } from '../../../../../shared/noteKinds';
import { blockOutlineFromBounds } from '../../../rendering/blockOutline';
import { pointInBlock } from '../../../rendering/blockShape';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { BlockId } from '../../../../../shared/types';
import type { MapNote, TimingPoint } from '../../../../types/notes';
import type { BeatGrid } from '../../notes/beatGrid';
import type { BlockGeometry } from '../../../rendering/blockShape';

// Bounds for a display key, or null for a key that's not on the keyboard
export type KeyBoundsOf = (key: string) => Rect | null;

// Whether the click is inside the note's shape at a given scale
type InsideAt = (scale: number) => boolean;

// Matches the drawing: holds go the other direction under mixed approach
function reverseFor(note: Pick<MapNote, 'type'>): boolean {
  const reverse = settingsManager.get('visual.reverseApproachCircles');
  return note.type === 'hold' && settingsManager.get('visual.mixedApproach') ? !reverse : reverse;
}

// Like rendering minus the Hidden fade, since a faded note still has to be selectable
function isClickWithinTap(note: MapNote, inside: InsideAt, currentTime: number, approachTime: number, beatGrid: BeatGrid | null): boolean {
  const props = calculateTapNoteApproach({
    note,
    currentTime,
    approachTime,
    audioOffset: composeVisualOffsetMs(),
    reverseApproach: reverseFor(note),
    playbackRate: 1.0,
    beatGrid,
    ignoreHidden: true,
  });
  return props.shouldShow && props.opacity > 0 && inside(props.size);
}

// The band the hold draws (holdApproachPlan): its outer shape minus its hole
function isClickWithinHold(note: MapNote, inside: InsideAt, currentTime: number, approachTime: number, beatGrid: BeatGrid | null): boolean {
  const reverse = reverseFor(note);
  const props = calculateHoldNoteApproach({
    note,
    currentTime,
    approachTime,
    audioOffset: composeVisualOffsetMs(),
    reverseApproach: reverse,
    isActive: false,
    playbackRate: 1.0,
    beatGrid,
  });
  if (!props.shouldShow || props.opacity <= 0) return false;
  const plan = holdApproachPlan(props, reverse);
  return inside(plan.outer) && !(plan.hole > 0 && inside(plan.hole));
}

function isClickWithin(note: MapNote, inside: InsideAt, currentTime: number, approachTime: number, beatGrid: BeatGrid | null): boolean {
  if (isPointNote(note)) return isClickWithinTap(note, inside, currentTime, approachTime, beatGrid);
  if (note.type === 'hold') return isClickWithinHold(note, inside, currentTime, approachTime, beatGrid);
  return false;
}

const insideCircle = (clickCoords: Point, keyBounds: Rect) => (scale: number): boolean => {
  const r = (keyBounds.width / 2) * scale;
  const dx = clickCoords.x - (keyBounds.x + keyBounds.width / 2);
  const dy = clickCoords.y - (keyBounds.y + keyBounds.width / 2);
  return dx * dx + dy * dy <= r * r;
};

// getKeyBounds: bounds for a display key
// timingPoints: so beat-locked easing hit-tests the circle size that's actually drawn
export function findNoteAtClickPosition<N extends MapNote>(
  clickCoords: Point, composedNotes: readonly N[] | null | undefined, currentTime: number, approachTime: number,
  getKeyBounds: KeyBoundsOf, currentLayoutId: string, timingPoints: readonly TimingPoint[] | null | undefined = null
): N | null {
  // Only the notes being drawn, nearest first
  const selectableNotes = selectableComposeNotes(composedNotes, composeVisualTime(currentTime), approachTime);
  if (selectableNotes.length === 0) return null;

  const beatGrid = resolveApproachBeatGrid(timingPoints, currentTime, approachTime);

  const boundsOf = (note: Pick<MapNote, 'key'>): Rect | null => getKeyBounds(mapPhysicalToLayoutKey(note.key, currentLayoutId));
  // A block is drawn as one shape around all its keys (blockTube.ts), so clicking
  // anywhere in that shape counts
  const blocks = groupBlocks(selectableNotes);
  const outlines = new Map<BlockId, BlockGeometry | null | undefined>();
  const outlineOf = (block: BlockId): BlockGeometry | null | undefined => {
    if (!outlines.has(block)) outlines.set(block, blockOutlineFromBounds(blocks.get(block)!, boundsOf));
    return outlines.get(block);
  };

  for (const note of selectableNotes) {
    const geometry = note.block !== undefined ? outlineOf(note.block) : null;
    let inside: InsideAt;
    if (geometry) {
      inside = (scale) => pointInBlock(geometry, scale, clickCoords);
    } else {
      const keyBounds = boundsOf(note);
      if (!keyBounds) continue;
      inside = insideCircle(clickCoords, keyBounds);
    }
    if (isClickWithin(note, inside, currentTime, approachTime, beatGrid)) return note;
  }

  return null;
}
