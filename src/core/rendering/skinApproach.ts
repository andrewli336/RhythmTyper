// The approach outlines for taps, catches and mines, on letter keys and on the spacebar
// Holds are in skinHoldApproach.ts
import { getNoteColor } from './noteColorManager';
import { getApproachThickness } from './noteSkinPalette';
import { NoteElement } from './noteElements';
import { drawShape, drawDashedShape, addShapePath } from './skinShapes';
import { recordPath, spikedOutline, spikeSize, perimeterOf } from './mineSpikes';
import settingsManager from '../managers/settingsManager';
import type { PathBuilder } from './mineSpikes';
import type { TapApproach } from './noteApproach';
import type { SkinColors, SkinParser } from './skinParser';
import type { Note, NoteType } from '../../../shared/types';
import type { TimingPoint } from '../../types/notes';

// What every single-time note's approach drawer takes
// `width` and `height` are the spacebar's size
export interface PointApproachArgs {
  x: number;
  y: number;
  width: number;
  height: number;
  keySize: number;
  circleProps: TapApproach;
  isHighlighted?: boolean;
  skinColors?: SkinColors;
  noteKey?: string | null;
  skinParser?: SkinParser | null;
  isSimultaneous?: boolean;
  timingPoints?: readonly TimingPoint[] | null;
  noteTime?: number | null;
  allNotes?: readonly Note[] | null;
  reverse?: boolean;
}

export type PointApproachDrawer = (ctx: CanvasRenderingContext2D, args: PointApproachArgs) => void;

// The drawer's arguments plus the shape's centre and, when keyed, its radius
type StrokeArgs = PointApproachArgs & {
  circleProps: Extract<TapApproach, { shouldShow: true }>;
  centerX: number;
  centerY: number;
  radius: number;
};

interface ApproachDrawerSpec {
  spacebar?: boolean;
  noteType?: NoteType | null;
  dash?: number[];
  selectedDash?: number[];
  stroke: (ctx: CanvasRenderingContext2D, a: StrokeArgs) => void;
}

// The same numbers with different meanings, one for catch notes and one for editor selection,
// so don't merge them
export const CATCH_DASH = [8, 4];
export const SELECTION_DASH = [8, 4];

// The spacebar approach's size at a scale
// Above 1 it grows by key size, so the ring is as thick as a letter key's
// Below 1 it shrinks by its height, so it closes to the centre line instead of turning inside out
const getSpacebarApproachDims = (width: number, height: number, keySize: number, scale: number): { w: number; h: number } => {
  const unit = scale < 1 ? height : keySize;
  const w = width + unit * (scale - 1);
  const h = height + unit * (scale - 1);
  return { w, h };
};

export const addSpacebarCapsulePath = (ctx: PathBuilder, centerX: number, centerY: number, width: number, height: number, keySize: number, scale: number) => {
  const { w, h } = getSpacebarApproachDims(width, height, keySize, scale);
  ctx.roundRect(centerX - w / 2, centerY - h / 2, w, h, Math.max(0, h * 0.4));
};

// The selected note's outline, a heavy red pass then a thin glowing one
const strokeSelectedOutline = (ctx: CanvasRenderingContext2D, thickness: number, strokePath: () => void) => {
  ctx.strokeStyle = '#ff4444';
  ctx.lineWidth = thickness + 2;
  strokePath();

  ctx.shadowColor = '#ff4444';
  ctx.shadowBlur = 15;
  ctx.strokeStyle = '#ff6666';
  ctx.lineWidth = 2;
  strokePath();
};

// The approach drawer for one note kind, where only the path differs between kinds
// `stroke` runs twice when the note is selected
const approachDrawer = ({ spacebar, noteType = null, dash, selectedDash, stroke }: ApproachDrawerSpec): PointApproachDrawer => (ctx, args) => {
  const {
    x, y, width, height, keySize, circleProps, isHighlighted = false, skinColors = {},
    noteKey = null, skinParser = null, isSimultaneous = false, timingPoints = null,
    noteTime = null, allNotes = null
  } = args;
  if (!circleProps.shouldShow || circleProps.opacity <= 0) return;

  const a = {
    ...args,
    centerX: x + (spacebar ? width : keySize) / 2,
    centerY: y + (spacebar ? height : keySize) / 2,
    radius: (keySize / 2) * circleProps.size,
  } as StrokeArgs;
  const thickness = getApproachThickness(skinColors);
  const strokePath = () => stroke(ctx, a);

  ctx.save();
  ctx.globalAlpha = circleProps.opacity;
  if (dash) ctx.setLineDash(dash);
  if (isHighlighted) {
    if (selectedDash) ctx.setLineDash(selectedDash);
    strokeSelectedOutline(ctx, thickness, strokePath);
  } else {
    ctx.strokeStyle = getNoteColor({
      element: NoteElement.TAP_APPROACH, noteType, key: noteKey, noteTime, timingPoints,
      allNotes, isSelected: isHighlighted, isSimultaneous, skinColors, skinParser
    });
    ctx.lineWidth = thickness;
    strokePath();
  }
  ctx.restore();
};

const capsulePath = (c: PathBuilder, a: StrokeArgs) =>
  addSpacebarCapsulePath(c, a.centerX, a.centerY, a.width, a.height, a.keySize, a.circleProps.size);

const strokeCapsule = (ctx: CanvasRenderingContext2D, a: StrokeArgs) => {
  ctx.beginPath();
  capsulePath(ctx, a);
  ctx.stroke();
};

const drawTapNoteApproachWithSkin = approachDrawer({
  selectedDash: SELECTION_DASH,
  stroke: (ctx, a) => drawShape(ctx, a.centerX, a.centerY, a.radius, true, false),
});

const drawSpacebarTapApproach = approachDrawer({
  spacebar: true, selectedDash: SELECTION_DASH, stroke: strokeCapsule,
});

// drawDashedShape dashes the path itself
const drawCatchNoteApproachWithSkin = approachDrawer({
  stroke: (ctx, a) => drawDashedShape(ctx, a.centerX, a.centerY, a.radius),
});

const drawSpacebarCatchApproach = approachDrawer({
  spacebar: true, dash: CATCH_DASH, stroke: strokeCapsule,
});

// The spikes go where a catch note's eight gaps are
const MINE_SPIKES = 8;

// A spike about every 0.6 key, counted at hit size so the count holds through the approach
const spacebarMineSpikes = (width: number, height: number, keySize: number) => {
  const perimeter = perimeterOf(recordPath((c) => addSpacebarCapsulePath(c, 0, 0, width, height, keySize, 1)));
  return Math.max(MINE_SPIKES, Math.round(perimeter / (keySize * 0.6)));
};

// Strokes the spiked outline, so the selected red passes get spikes too
const strokeMineOutline = (ctx: CanvasRenderingContext2D, buildPath: (c: PathBuilder) => void, { radius, inward, count }: { radius: number; inward: boolean; count: number }) => {
  const outline = recordPath(buildPath);
  const spiked = spikedOutline(outline, count, { ...spikeSize(radius, inward, settingsManager.get('visual.mineSpikeLength') ?? 1), inward });
  if (spiked.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(spiked[0].x, spiked[0].y);
  for (let i = 1; i < spiked.length; i++) ctx.lineTo(spiked[i].x, spiked[i].y);
  ctx.closePath();
  // Round joins, since a mitred tip on a spike this thin overshoots by a fixed few pixels and
  // makes a small mine's spikes look taller
  const join = ctx.lineJoin;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineJoin = join;
};

// In reverse the spikes point into the shape
const drawMineNoteApproachWithSkin = approachDrawer({
  noteType: 'mine',
  stroke: (ctx, a) => strokeMineOutline(ctx, (c) => addShapePath(c, a.centerX, a.centerY, a.radius, false),
    { radius: a.radius, inward: a.reverse ?? false, count: MINE_SPIKES }),
});

const drawSpacebarMineApproach = approachDrawer({
  spacebar: true,
  noteType: 'mine',
  stroke: (ctx, a) => {
    const { h } = getSpacebarApproachDims(a.width, a.height, a.keySize, a.circleProps.size);
    strokeMineOutline(ctx, (c) => capsulePath(c, a),
      { radius: h / 2, inward: a.reverse ?? false, count: spacebarMineSpikes(a.width, a.height, a.keySize) });
  },
});

// Each point note kind's drawers, all taking the same arguments so a renderer picks by `note.type`
export const POINT_NOTE_DRAWERS = Object.freeze({
  tap: { keyed: drawTapNoteApproachWithSkin, spacebar: drawSpacebarTapApproach },
  catch: { keyed: drawCatchNoteApproachWithSkin, spacebar: drawSpacebarCatchApproach },
  mine: { keyed: drawMineNoteApproachWithSkin, spacebar: drawSpacebarMineApproach },
});
