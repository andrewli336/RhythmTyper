// A block note's tube and its single approach ring, for gameplay and the compose tab
// The outline is made of overlapping pieces, so it's drawn with shapeLayer.ts

import { getNoteColor, getHoldNoteColors, holdCueEdges } from './noteColorManager';
import { getApproachThickness } from './noteSkinPalette';
import { NoteElement } from './noteElements';
import { calculateConditionalKeyOpacity, calculateTapNoteApproach, calculateHoldNoteApproach } from './noteApproach';
import { holdApproachPlan } from '../systems/notes/holdApproachPlan';
import { groupBlocks } from '../systems/notes/blocks';
import { blockShapeAt, blockRingsAt } from './blockShape';
import { MITER_LIMIT } from './sharpGrow';
import { blockOutlineOnKeyboard } from './blockOutline';
import { makeCanvas, fillUnion, paintLayer, blit, releaseLayer } from './shapeLayer';
import type { LayerContext, UnionShape } from './shapeLayer';
import type { BlockGeometry, BlockMember } from './blockShape';
import type { Ring } from './sharpGrow';
import type { NoteElementName } from './noteElements';
import type { SkinColors, SkinParser } from './skinParser';
import type { NoteWithMetadata } from '../systems/gameplay/noteStatus';
import type { SimultaneityIndex } from '../systems/notes/noteSimultaneity';
import type { BeatGrid } from '../systems/notes/beatGrid';
import type { ComputedKeyboard } from '../systems/keyboard/customKeyboardLayout';
import type { Point } from '../../constants/ui/editorElements';
import type { Note } from '../../../shared/types';
import type { TimingPoint } from '../../types/notes';

interface CatchGap {
  center: Point;
  reach: number;
}

// What a block's colours are worked out from
interface ColorView {
  simultaneityIndex: SimultaneityIndex;
  timingPoints: readonly TimingPoint[] | null;
  allNotes: readonly Note[] | null;
  skinColors: SkinColors;
  skinParser: SkinParser | null;
}

interface ApproachView extends ColorView {
  currentTime: number;
  approachTime: number;
  visualOffset: number;
  rate: number;
  beatGrid: BeatGrid | null;
  isActive: (note: NoteWithMetadata) => boolean;
}

interface TubeEntry {
  // Only an ImageBitmap has close()
  tube: (ImageBitmap | OffscreenCanvas | HTMLCanvasElement) & { close?: () => void };
  origin: Point;
}

interface BlockDrawOptions {
  notes: readonly NoteWithMetadata[];
  kb: ComputedKeyboard;
  layoutId: string;
  currentTime: number;
  approachTime: number;
  visualOffset?: number;
  rate?: number;
  isSelected?: (note: NoteWithMetadata) => boolean;
  simultaneityIndex: SimultaneityIndex;
  timingPoints: readonly TimingPoint[] | null;
  allNotes: readonly Note[] | null;
  skinColors: SkinColors;
  skinParser?: SkinParser | null;
}

interface BlockTubesOptions extends BlockDrawOptions {
  reverseFor: (note: NoteWithMetadata) => boolean;
}

interface BlockApproachesOptions extends BlockDrawOptions {
  beatGrid?: BeatGrid | null;
  reverseApproach: boolean;
  holdReverseApproach: boolean;
  combinedApproach?: boolean;
  isActive?: (note: NoteWithMetadata) => boolean;
}

// A tint, so the key labels underneath stay readable
const BODY_OPACITY = 0.18;
const SELECTED = '#ff4444';
const SELECTED_GLOW = '#ff6666';

// A catch note's eight gaps, a quarter period each, one centred on the path's start (angle 0)
const GAPS = 8;
const GAP_HALF = Math.PI / GAPS / 4;

// A catch member's gaps as wedges from its key's centre, which never reach another key's part
// of the ring, so a mixed block shows which keys catch
function cutGaps(lc: LayerContext, catches: readonly CatchGap[]) {
  if (catches.length === 0) return;
  lc.globalCompositeOperation = 'destination-out';
  lc.beginPath();
  for (const { center, reach } of catches) {
    for (let i = 0; i < GAPS; i++) {
      const a = (i * 2 * Math.PI) / GAPS;
      lc.moveTo(center.x, center.y);
      lc.arc(center.x, center.y, reach, a - GAP_HALF, a + GAP_HALF);
      lc.closePath();
    }
  }
  lc.fill();
  lc.globalCompositeOperation = 'source-over';
}

// Draws `shape` with `hole` cut out, and with a catch's gaps cut out too
function drawShape(
  ctx: CanvasRenderingContext2D, shape: UnionShape, hole: UnionShape | null, color: string, alpha: number,
  glow: string | null = null, gaps: readonly CatchGap[] = []
) {
  if (!(alpha > 0) || shape.pieces.length === 0) return;
  const drawn = paintLayer(ctx, shape, lc => {
    fillUnion(lc, color, shape, hole);
    cutGaps(lc, gaps);
  });
  if (drawn) blit(ctx, drawn, alpha, glow);
}

// Rings as one path: each ring is a closed polygon, and none of them overlap
function ringsPath(...ringSets: readonly (readonly Ring[])[]): Path2D {
  const path = new Path2D();
  for (const rings of ringSets) {
    for (const ring of rings) {
      path.moveTo(ring[0].x, ring[0].y);
      for (let i = 1; i < ring.length; i++) path.lineTo(ring[i].x, ring[i].y);
      path.closePath();
    }
  }
  return path;
}

// Draws straight onto the canvas, which is safe because one stroke covers each pixel only once
// The scratch layer costs about 25 times as much GPU time
function drawDirect(ctx: CanvasRenderingContext2D, alpha: number, glow: string | null, draw: () => void) {
  if (!(alpha > 0)) return;
  const m = ctx.getTransform();
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 15 * Math.hypot(m.a, m.b);
  }
  draw();
  ctx.restore();
}

// The outline at `outer` minus the outline at `inner` (nothing when it's 0)
function drawBand(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, outer: number, inner: number, color: string, alpha: number) {
  if (!(outer > 0)) return;
  const outerRings = outer >= 1 ? blockRingsAt(geometry, outer) : null;
  const innerRings = !(inner > 0) ? [] : inner >= 1 ? blockRingsAt(geometry, inner) : null;
  if (outerRings && innerRings) {
    // The hole's rings sit inside the outer ones and don't cross any of them
    drawDirect(ctx, alpha, null, () => {
      ctx.fillStyle = color;
      ctx.fill(ringsPath(outerRings, innerRings), 'evenodd');
    });
    return;
  }
  drawShape(ctx, blockShapeAt(geometry, outer), inner > 0 ? blockShapeAt(geometry, inner) : null, color, alpha);
}

// The outline at `scale`, stroked `width` wide, with gaps around the keys of `catches`
function drawRing(
  ctx: CanvasRenderingContext2D, geometry: BlockGeometry, scale: number, width: number, color: string, alpha: number,
  glow: string | null = null, catches: readonly BlockMember[] = []
) {
  if (!(scale > 0)) return;
  // Each key's furthest point at this scale, plus the ring's outer half
  const grown = Math.max(0, scale - 1) * geometry.radius + width / 2 + 1;
  const gaps = catches.map((m): CatchGap => ({ center: m.center, reach: extentOf(m) * Math.min(scale, 1) + grown }));
  // Stroking the grown outline with sharp corners draws the same ring, so it can skip the layer
  // Catch gaps, or a ring whose inner edge is inside the resting outline, still need the layer
  const direct = gaps.length === 0 && (scale - 1) * geometry.radius >= width / 2;
  const rings = direct ? blockRingsAt(geometry, scale) : null;
  if (rings) {
    drawDirect(ctx, alpha, glow, () => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'miter';
      ctx.miterLimit = MITER_LIMIT;
      ctx.stroke(ringsPath(rings));
    });
    return;
  }
  drawShape(ctx, blockShapeAt(geometry, scale, width / 2), blockShapeAt(geometry, scale, -width / 2), color, alpha, glow, gaps);
}

// How far a geometry member's outline reaches from its centre at rest
const extents = new WeakMap<BlockMember, number>();
function extentOf(member: BlockMember): number {
  let extent = extents.get(member);
  if (extent === undefined) {
    extent = member.outline
      ? Math.max(0, ...(member.outline(1, 0) ?? []).map(p => Math.hypot(p.x - member.center.x, p.y - member.center.y)))
      : member.radius! * Math.max(...member.unit!.map(p => Math.hypot(p.x, p.y)));
    extents.set(member, extent);
  }
  return extent;
}

// The geometry's members on the keys of the notes that pass `isCatch`
function catchMembers(geometry: BlockGeometry, members: readonly NoteWithMetadata[], isCatch: (note: NoteWithMetadata) => unknown): BlockMember[] {
  const keys = new Set(members.filter(isCatch).map(m => m.key));
  return keys.size === 0 ? [] : geometry.members.filter(m => keys.has(m.key!));
}

// Each tube is drawn once per block and then copied at the fade's opacity
// The cache must hold more than a screen of blocks, but 128 bitmaps took tens of MB
// on a high density screen
const TUBES = 48;
const tubes = new Map<BlockGeometry, { key: string; entry: TubeEntry | null }>();

function forgetTube(geometry: BlockGeometry) {
  tubes.get(geometry)?.entry?.tube.close?.();
  tubes.delete(geometry);
}

// The tint, then the rim around it, on their own canvas
function renderTube(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, border: number, color: string): TubeEntry | null {
  const outer = blockShapeAt(geometry, 1);
  const inner = blockShapeAt(geometry, 1, -border);
  const tint = paintLayer(ctx, outer, lc => fillUnion(lc, color, inner));
  if (!tint) return null;
  const { box } = tint;
  const tube = makeCanvas(box.width, box.height);
  const tc = tube.getContext('2d') as LayerContext;
  tc.globalAlpha = BODY_OPACITY;
  tc.drawImage(tint.layer, 0, 0, box.width, box.height, 0, 0, box.width, box.height);
  releaseLayer(tint);
  // The same box as the tint's, already drawn
  const rim = paintLayer(ctx, outer, lc => fillUnion(lc, color, outer, inner))!;
  tc.globalAlpha = 1;
  tc.drawImage(rim.layer, 0, 0, box.width, box.height, 0, 0, box.width, box.height);
  releaseLayer(rim);
  const m = ctx.getTransform();
  const image = typeof (tube as Partial<OffscreenCanvas>).transferToImageBitmap === 'function' ? (tube as OffscreenCanvas).transferToImageBitmap() : tube;
  return { tube: image, origin: { x: box.x - m.e, y: box.y - m.f } };
}

function drawTube(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, border: number, color: string, opacity: number) {
  const m = ctx.getTransform();
  // Moving by a whole pixel draws the same image, so only the fraction goes in the key
  const frac = (v: number) => (v % 1 + 1) % 1;
  const key = `${color}|${border}|${m.a}|${m.b}|${m.c}|${m.d}|${frac(m.e)}|${frac(m.f)}`;
  let cached = tubes.get(geometry);
  if (cached?.key !== key) {
    cached = { key, entry: renderTube(ctx, geometry, border, color) };
    forgetTube(geometry);
  } else {
    tubes.delete(geometry);
  }
  // Re-inserted, so the Map's first key is the least recently drawn
  tubes.set(geometry, cached);
  if (tubes.size > TUBES) forgetTube(tubes.keys().next().value!);
  const { entry } = cached;
  if (!entry) return;

  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(entry.tube, Math.round(m.e + entry.origin.x), Math.round(m.f + entry.origin.y));
  ctx.restore();
}

// The whole block takes its lead note's colour
function leadColor(element: NoteElementName, lead: NoteWithMetadata, isSelected: boolean, view: ColorView): string {
  const noteTime = lead.startTime;
  return getNoteColor({
    element, key: lead.key, noteTime, timingPoints: view.timingPoints, allNotes: view.allNotes,
    isSelected, isSimultaneous: view.simultaneityIndex.has(noteTime),
    skinColors: view.skinColors, skinParser: view.skinParser,
  });
}

export function drawBlockTubes(ctx: CanvasRenderingContext2D, {
  notes, kb, layoutId, currentTime, approachTime, visualOffset = 0, rate = 1,
  reverseFor, isSelected = () => false,
  simultaneityIndex, timingPoints, allNotes, skinColors, skinParser = null,
}: BlockTubesOptions) {
  const view: ColorView = { simultaneityIndex, timingPoints, allNotes, skinColors, skinParser };
  groupBlocks(notes).forEach(members => {
    const [first] = members;
    const geometry = blockOutlineOnKeyboard(members, kb, layoutId);
    if (!geometry) return;
    // As visible as a key that only appears for its notes, so Hidden hides it too
    const opacity = calculateConditionalKeyOpacity(members, currentTime, approachTime, visualOffset, reverseFor(first), rate);
    if (!(opacity > 0)) return;

    const element = first.type === 'hold' ? NoteElement.HOLD_START : NoteElement.TAP_APPROACH;
    const color = leadColor(element, first, members.some(isSelected), view);
    drawTube(ctx, geometry, getApproachThickness(skinColors), color, opacity);
  });
}

// The heavy red pass and the thin glowing one, as a selected note's outline has
function drawSelectedRing(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, scale: number, width: number, alpha: number, catches: readonly BlockMember[] = []) {
  drawRing(ctx, geometry, scale, width, SELECTED, alpha, null, catches);
  drawRing(ctx, geometry, scale, 2, SELECTED_GLOW, alpha, SELECTED, catches);
}

function drawTapApproach(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, members: readonly NoteWithMetadata[], selected: boolean, reverse: boolean, view: ApproachView) {
  const [lead] = members;
  const props = calculateTapNoteApproach({
    note: lead, currentTime: view.currentTime, approachTime: view.approachTime,
    audioOffset: view.visualOffset, reverseApproach: reverse, playbackRate: view.rate,
    beatGrid: view.beatGrid
  });
  if (!props.shouldShow || !(props.opacity > 0)) return;
  const thickness = getApproachThickness(view.skinColors);
  const catches = catchMembers(geometry, members, m => m.type === 'catch');
  if (selected) {
    drawSelectedRing(ctx, geometry, props.size, thickness + 2, props.opacity, catches);
    return;
  }
  const color = leadColor(NoteElement.TAP_APPROACH, lead, false, view);
  drawRing(ctx, geometry, props.size, thickness, color, props.opacity, null, catches);
}

// A hold's approach drawn the spacebar's way, on the block's outline
// The Hidden fade is flat and the strokes are solid, since a gradient or dashes can't follow
// a shape made of overlapping pieces
function drawHoldApproach(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, members: readonly NoteWithMetadata[], selected: boolean, reverse: boolean, view: ApproachView) {
  const [lead] = members;
  const isActive = view.isActive(lead);
  const props = calculateHoldNoteApproach({
    note: lead, currentTime: view.currentTime, approachTime: view.approachTime,
    audioOffset: view.visualOffset, reverseApproach: reverse, isActive,
    playbackRate: view.rate, beatGrid: view.beatGrid
  });
  if (!props.shouldShow || !(props.opacity > 0)) return;
  const { outerStroke, innerStroke, fillColor, thickness, opacity: holdOpacity } = getHoldNoteColors({
    key: lead.key,
    noteTime: lead.startTime,
    noteEndTime: lead.endTime,
    timingPoints: view.timingPoints,
    allNotes: view.allNotes,
    isSelected: selected,
    isActive: isActive || selected,
    isStartSimultaneous: view.simultaneityIndex.has(lead.startTime),
    isEndSimultaneous: view.simultaneityIndex.has(lead.endTime),
    skinColors: view.skinColors,
    skinParser: view.skinParser,
    reverseApproach: reverse,
    phase: props.phase,
  });
  // Each member's catch start/end, on the edge that shows that cue
  const edges = holdCueEdges(reverse, props.phase);
  const catchesAt = (edge: 'outer' | 'inner') => catchMembers(geometry, members, m => (edges[edge] === 'start' ? m.catchStart : m.catchEnd));

  const plan = holdApproachPlan(props, reverse);
  if (plan.fill) drawBand(ctx, geometry, plan.outer, plan.hole, fillColor, props.opacity * holdOpacity * plan.fill.fade);
  for (const ring of plan.rings) {
    const stroke = ring.edge === 'inner' ? innerStroke : outerStroke;
    drawRing(ctx, geometry, ring.scale, thickness, stroke.color, props.opacity * ring.fade, null, catchesAt(ring.edge));
  }
  if (selected) plan.selection.forEach(scale => drawSelectedRing(ctx, geometry, scale, 4, props.opacity));
}

// One approach round the whole block, so the per-key approaches skip block members
export function drawBlockApproaches(ctx: CanvasRenderingContext2D, {
  notes, kb, layoutId, currentTime, approachTime, visualOffset = 0, rate = 1, beatGrid = null,
  reverseApproach, holdReverseApproach, combinedApproach = false,
  isActive = () => false, isSelected = () => false,
  simultaneityIndex, timingPoints, allNotes, skinColors, skinParser = null,
}: BlockApproachesOptions) {
  const view: ApproachView = { currentTime, approachTime, visualOffset, rate, beatGrid, isActive, simultaneityIndex, timingPoints, allNotes, skinColors, skinParser };
  groupBlocks(notes).forEach(members => {
    const geometry = blockOutlineOnKeyboard(members, kb, layoutId);
    if (!geometry) return;
    const span = members[0].type === 'hold';
    const draw = span ? drawHoldApproach : drawTapApproach;
    const reverse = span ? holdReverseApproach : reverseApproach;
    const selected = members.some(isSelected);
    draw(ctx, geometry, members, selected, reverse, view);
    if (combinedApproach) draw(ctx, geometry, members, selected, !reverse, view);
  });
}
