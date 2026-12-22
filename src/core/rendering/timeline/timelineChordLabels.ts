// Draws the editor timeline's key badges, placed by core/systems/editor/timeline/timelineChordLabels.ts
import { getFont } from '../../../constants/fonts';
import { recordPath, spikedOutline, spikeSize, GAP_FRACTION } from '../mineSpikes';
import type { FillColor, TimelineBadgeColors } from '../noteColorManager';
import type { Point, Rect } from '../../../constants/ui/editorElements';
import type { BadgeNote as PlannedNote, BadgeOutlineStyle, ChordLabelFill, PlacedBadge } from '../../systems/editor/timeline/timelineChordLabels';

type BadgeNote = PlannedNote & { id?: unknown };

interface ChordLabelsOptions {
  timeline: Rect;
  badges: readonly PlacedBadge<BadgeNote>[];
  fills: readonly ChordLabelFill<BadgeNote>[];
  labelFor: (physicalKey: string) => string;
  colors: TimelineBadgeColors;
  marker: { size: number; ring: number };
  selectedNotes?: ReadonlySet<unknown>;
}

interface Sprite {
  canvas: HTMLCanvasElement;
  half: number;
}

const BADGE_FILL = '#d4d4dc';
const BADGE_TEXT = '#1e1e2e';
const SELECTED_FILL = '#f59e0b';
const GAPS = 8; // A catch note's gaps, the way gameplay draws them (drawDashedShape)
const MINE_SPIKE_SCALE = 0.45; // Of gameplay's spike length, so a bottom badge's spikes fit inside the timeline

// Nunito ExtraBold so a letter reads at this size, with punctuation drawn bigger
const isPunctuation = (label: string) => /^[^\p{L}\p{N}␣]$/u.test(label);
const labelFont = (label: string, size: number) => getFont(Math.round(size * (isPunctuation(label) ? 0.95 : 0.7)), '800');

// The baseline offset that centres the letter's visible shape rather than the font's box,
// so a ',' sits in the middle of its badge
const inkOffsets = new Map<string, number>();
const inkOffset = (ctx: CanvasRenderingContext2D, label: string) => {
  const key = ctx.font + label;
  let offset = inkOffsets.get(key);
  if (offset === undefined) {
    const m = ctx.measureText(label);
    offset = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    inkOffsets.set(key, offset);
  }
  return offset;
};

// Each different circle is drawn once and then copied, since drawing thousands a frame took ~50ms
// The copies are cleared when a font loads, as anything drawn before Nunito used the fallback font
const sprites = new Map<string, Sprite>();
const MAX_SPRITES = 4000; // Way more than any map uses, just a safety valve
if (typeof document !== 'undefined') {
  document.fonts?.addEventListener?.('loadingdone', () => { inkOffsets.clear(); sprites.clear(); });
}

// A mine's spiked outline around the origin, as gameplay draws it, one per radius
const mineOutlines = new Map<number, Point[]>();
const mineOutline = (r: number) => {
  let outline = mineOutlines.get(r);
  if (!outline) {
    const circle = recordPath(ctx => ctx.arc(0, 0, r, 0, Math.PI * 2));
    outline = spikedOutline(circle, GAPS, spikeSize(r, false, MINE_SPIKE_SCALE));
    mineOutlines.set(r, outline);
  }
  return outline;
};

// A circle's outline: solid, a catch's eight gaps (one centred on the right), or a mine's spikes
const strokeOutline = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, style: BadgeOutlineStyle) => {
  ctx.beginPath();
  if (style === 'mine') {
    mineOutline(r).forEach((p, i) => (i ? ctx.lineTo(x + p.x, y + p.y) : ctx.moveTo(x + p.x, y + p.y)));
    ctx.closePath();
    ctx.stroke();
    return;
  }
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (style === 'catch') {
    const period = (Math.PI * 2 * r) / GAPS;
    const gap = period * GAP_FRACTION;
    ctx.setLineDash([period - gap, gap]);
    ctx.lineDashOffset = period - gap / 2;
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
};

export const drawTimelineChordLabels = (ctx: CanvasRenderingContext2D, {
  timeline, badges, fills, labelFor, colors, marker: { size, ring }, selectedNotes = new Set(),
}: ChordLabelsOptions) => {
  if (badges.length === 0) return;
  const radius = size / 2;
  const band = size - 2 * ring; // A hold bar's or block fill's width, inside the outlines
  const isSelected = (note: BadgeNote) => selectedNotes.has(note.id);

  // A bar's fill: orange when it's selected, otherwise its colour at its opacity
  const fillBar = (selected: boolean, fill: FillColor, x: number, y: number, w: number, h: number) => {
    if (selected) {
      ctx.fillStyle = SELECTED_FILL;
    } else {
      ctx.fillStyle = fill.color;
      ctx.globalAlpha = fill.opacity;
    }
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  };

  // A circle with its key, filled orange when selected, drawn onto its sprite at the origin
  const r = radius - ring / 2;
  const paintCircle = (c: CanvasRenderingContext2D, label: string, color: string, style: BadgeOutlineStyle, selected: boolean) => {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = selected ? SELECTED_FILL : BADGE_FILL;
    c.fill();
    c.lineWidth = ring;
    c.strokeStyle = color;
    strokeOutline(c, 0, 0, r, style);
    c.font = labelFont(label, size);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillStyle = BADGE_TEXT;
    c.fillText(label, 0, inkOffset(c, label));
  };

  // Stamps sit on whole device pixels, so resampling never blurs a letter
  const m = ctx.getTransform();
  const scale = Math.hypot(m.a, m.b);
  const reach = (style: BadgeOutlineStyle) => (style === 'mine' ? r + spikeSize(r, false, MINE_SPIKE_SCALE).length : r) + ring;
  const spriteFor = (label: string, color: string, style: BadgeOutlineStyle, selected: boolean): Sprite => {
    const key = `${label}|${color}|${style}|${selected ? 1 : 0}|${size}|${ring}|${scale}`;
    let sprite = sprites.get(key);
    if (!sprite) {
      if (sprites.size >= MAX_SPRITES) sprites.clear();
      const half = Math.ceil(reach(style) * scale) + 1;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = half * 2;
      const c = canvas.getContext('2d')!;
      c.setTransform(scale, 0, 0, scale, half, half);
      paintCircle(c, label, color, style, selected);
      sprite = { canvas, half };
      sprites.set(key, sprite);
    }
    return sprite;
  };
  const circles: (HTMLCanvasElement | number)[] = [];
  const drawCircle = (note: BadgeNote, x: number, y: number, color: string, style: BadgeOutlineStyle) => {
    const { canvas, half } = spriteFor(labelFor(note.key), color, style, isSelected(note));
    circles.push(canvas, Math.round(m.a * x + m.c * y + m.e) - half, Math.round(m.b * x + m.d * y + m.f) - half);
  };
  const stampCircles = () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); // the clip set before stays where it was
    for (let i = 0; i < circles.length; i += 3) ctx.drawImage(circles[i] as HTMLCanvasElement, circles[i + 1] as number, circles[i + 2] as number);
    ctx.restore();
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(timeline.x, timeline.y, timeline.width, timeline.height);
  ctx.clip();

  // Block fills, orange when any member is selected
  const inSlab = new Set<BadgeNote>();
  for (const { notes, note, time, rect, slab } of fills) {
    if (slab) notes.forEach(n => inSlab.add(n));
    fillBar(notes.some(isSelected), colors.blockFill(note, time), rect.x, rect.y, rect.width, rect.height);
  }

  // Any other hold is a bar from its start circle's centre to its end circle's
  for (const { note, x, y, holdEndX } of badges) {
    if (holdEndX !== null && holdEndX > x && !inSlab.has(note)) fillBar(isSelected(note), colors.holdFill(note), x, y - band / 2, holdEndX - x, band);
  }

  // Then the circles, so each sits over the bars: hold ends, then starts on top
  for (const { note, y, holdEndX, endStyle } of badges) {
    if (holdEndX !== null) drawCircle(note, holdEndX, y, colors.holdEnd(note), endStyle);
  }
  for (const { note, time, x, y, startStyle } of badges) {
    drawCircle(note, x, y, colors.outline(note, time), startStyle);
  }
  stampCircles();

  ctx.restore();
};
