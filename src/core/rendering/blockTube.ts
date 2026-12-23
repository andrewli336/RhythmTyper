// A block note's tube and its single approach ring, for gameplay and the compose tab

import { getNoteColor, getHoldNoteColors, holdCueEdges } from './noteColorManager';
import { getApproachThickness } from './noteSkinPalette';
import { NoteElement } from './noteElements';
import { calculateConditionalKeyOpacity, calculateTapNoteApproach, calculateHoldNoteApproach } from './noteApproach';
import { holdApproachPlan } from '../systems/notes/holdApproachPlan';
import { groupBlocks } from '../systems/notes/blocks';
import { blockRingsAt, blockTubeAt, linesPath } from './blockShape';
import { cutRings } from './ringGaps';
import { MITER_LIMIT } from './sharpGrow';
import { blockOutlineOnKeyboard } from './blockOutline';
import type { BlockGeometry, BlockMember } from './blockShape';
import type { CatchGap } from './ringGaps';
import type { NoteElementName } from './noteElements';
import type { SkinColors, SkinParser } from './skinParser';
import type { NoteWithMetadata } from '../systems/gameplay/noteStatus';
import type { SimultaneityIndex } from '../systems/notes/noteSimultaneity';
import type { BeatGrid } from '../systems/notes/beatGrid';
import type { ComputedKeyboard } from '../systems/keyboard/customKeyboardLayout';
import type { Note } from '../../../shared/types';
import type { TimingPoint } from '../../types/notes';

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

// Painting on another canvas first costs about 25 times the GPU time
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
  const rings = [...blockRingsAt(geometry, outer), ...(inner > 0 ? blockRingsAt(geometry, inner) : [])];
  drawDirect(ctx, alpha, null, () => {
    ctx.fillStyle = color;
    ctx.fill(linesPath(rings, true), 'evenodd');
  });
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
  drawDirect(ctx, alpha, glow, () => {
    const rings = blockRingsAt(geometry, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = MITER_LIMIT;
    ctx.stroke(gaps.length ? linesPath(cutRings(rings, gaps), false) : linesPath(rings, true));
  });
}

// How far a geometry member's outline reaches from its centre at rest
const extents = new WeakMap<BlockMember, number>();
function extentOf(member: BlockMember): number {
  let extent = extents.get(member);
  if (extent === undefined) {
    extent = member.outline
      ? Math.max(0, ...(member.outline(1) ?? []).map(p => Math.hypot(p.x - member.center.x, p.y - member.center.y)))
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

function drawTube(ctx: CanvasRenderingContext2D, geometry: BlockGeometry, border: number, color: string, opacity: number) {
  const tube = blockTubeAt(geometry, border);
  drawDirect(ctx, opacity, null, () => {
    ctx.fillStyle = color;
    ctx.fill(tube.rim, 'evenodd');
    ctx.globalAlpha *= BODY_OPACITY;
    ctx.fill(tube.body, 'evenodd');
  });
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
