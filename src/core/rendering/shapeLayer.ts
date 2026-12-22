// Draws overlapping polygons as one shape on a separate scratch layer
// That way overlaps don't draw darker, and a cut-out can't erase what's underneath

import { MITER_LIMIT } from './sharpGrow';
import type { Ring } from './sharpGrow';
import type { Point, Rect } from '../../constants/ui/editorElements';

type Piece = readonly Point[];

// Overlapping pieces grown outward by `dilate`
// `outline` is their merged outline, used to keep sharp corners
export interface UnionShape {
  pieces: readonly Piece[];
  dilate: number;
  outline?: Ring[] | null;
}

type ScratchCanvas = OffscreenCanvas | HTMLCanvasElement;
export type LayerContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// A painted layer and where it goes, in device pixels
interface PaintedLayer {
  layer: ImageBitmap | ScratchCanvas;
  box: Rect;
}

// Where OffscreenCanvas exists, one scratch canvas is used and handed off as a bitmap each time
// That way nothing waits on the GPU or stays around after its draw
// Browsers without it get a small fixed pool, since a pool that grows can hold hundreds of MB
const POOL = 4;
const STEP = 128;
const pool: ScratchCanvas[] = [];
let next = 0;
let scratch: OffscreenCanvas | null = null;

export function makeCanvas(width: number, height: number): ScratchCanvas {
  return typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement('canvas'), { width, height });
}

const transfers = () => typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function';

function scratchOf(width: number, height: number): ScratchCanvas {
  if (transfers()) {
    // Grown in steps, so the browser recycles a few buffer sizes instead of allocating
    const w = Math.ceil(width / STEP) * STEP, h = Math.ceil(height / STEP) * STEP;
    if (!scratch) scratch = new OffscreenCanvas(w, h);
    if (scratch.width !== w) scratch.width = w;
    if (scratch.height !== h) scratch.height = h;
    return scratch;
  }
  next = (next + 1) % POOL;
  let layer = pool[next];
  if (!layer) layer = pool[next] = makeCanvas(width, height);
  if (layer.width !== width || layer.height !== height) Object.assign(layer, { width, height });
  return layer;
}

// The painted pixels, handed off as a bitmap when they're on the shared scratch canvas
function takeLayer(layer: ScratchCanvas): PaintedLayer['layer'] {
  return layer === scratch ? (layer as OffscreenCanvas).transferToImageBitmap() : layer;
}

// Frees a layer from paintLayer once it's been drawn (blit does this itself)
export function releaseLayer({ layer }: Pick<PaintedLayer, 'layer'>) {
  if (typeof ImageBitmap !== 'undefined' && layer instanceof ImageBitmap) layer.close();
}

// The device-pixel rect a shape covers under transform m, plus `pad` pixels
function deviceBounds(m: DOMMatrix, { pieces, dilate }: UnionShape, pad: number): Rect {
  pad += dilate * Math.hypot(m.a, m.b);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const piece of pieces) {
    for (const { x, y } of piece) {
      const px = m.a * x + m.c * y + m.e, py = m.b * x + m.d * y + m.f;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  const x = Math.floor(minX - pad), y = Math.floor(minY - pad);
  return { x, y, width: Math.ceil(maxX + pad) - x, height: Math.ceil(maxY + pad) - y };
}

// Each piece's path, kept per pieces array since a resting outline is reused every frame
const paths = new WeakMap<readonly Piece[], Path2D[]>();
function pathsOf(pieces: readonly Piece[]): Path2D[] {
  let built = paths.get(pieces);
  if (built) return built;
  built = pieces.map(piece => {
    const path = new Path2D();
    path.moveTo(piece[0].x, piece[0].y);
    for (let i = 1; i < piece.length; i++) path.lineTo(piece[i].x, piece[i].y);
    path.closePath();
    return path;
  });
  paths.set(pieces, built);
  return built;
}

// The merged rings as one path, kept per outline
const outlinePaths = new WeakMap<readonly Piece[], Path2D>();
function outlinePathOf(rings: readonly Piece[]): Path2D {
  let path = outlinePaths.get(rings);
  if (path) return path;
  path = new Path2D();
  for (const ring of rings) {
    path.moveTo(ring[0].x, ring[0].y);
    for (let i = 1; i < ring.length; i++) path.lineTo(ring[i].x, ring[i].y);
    path.closePath();
  }
  outlinePaths.set(rings, path);
  return path;
}

function fillShape(lc: LayerContext, { pieces, dilate, outline }: UnionShape) {
  if (outline && dilate > 0) {
    const path = outlinePathOf(outline);
    lc.lineJoin = 'miter';
    lc.miterLimit = MITER_LIMIT;
    lc.lineWidth = 2 * dilate;
    lc.fill(path, 'evenodd');
    lc.stroke(path);
    return;
  }
  lc.lineJoin = 'round';
  lc.lineWidth = 2 * dilate;
  for (const path of pathsOf(pieces)) {
    lc.fill(path);
    if (dilate > 0) lc.stroke(path);
  }
}

// Fills `shape` minus `hole`, painted opaque then tinted so overlaps don't build up
export function fillUnion(lc: LayerContext, color: string, shape: UnionShape, hole: UnionShape | null = null) {
  lc.fillStyle = lc.strokeStyle = '#000';
  fillShape(lc, shape);
  if (hole) {
    lc.globalCompositeOperation = 'destination-out';
    fillShape(lc, hole);
  }
  lc.save();
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = 'source-in';
  lc.fillStyle = color;
  lc.fillRect(0, 0, lc.canvas.width, lc.canvas.height);
  lc.restore();
  lc.globalCompositeOperation = 'source-over';
}

// Paints onto a scratch layer sized to fit `shape`
// Draw the result before calling paintLayer again, since without OffscreenCanvas
// the same canvas comes back around after POOL calls
export function paintLayer(ctx: CanvasRenderingContext2D, shape: UnionShape, paint: (lc: LayerContext) => void): PaintedLayer | null {
  const m = ctx.getTransform();
  const box = deviceBounds(m, shape, 2 * Math.hypot(m.a, m.b));
  if (!(box.width > 0 && box.height > 0)) return null;
  const layer = scratchOf(box.width, box.height);
  // A 2d context on a canvas that's only ever had one
  const lc = layer.getContext('2d') as LayerContext;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, box.width, box.height);
  lc.setTransform(m.a, m.b, m.c, m.d, m.e - box.x, m.f - box.y);
  paint(lc);
  return { layer: takeLayer(layer), box };
}

// Copies a painted layer to the screen at `alpha`, with an optional glow
export function blit(ctx: CanvasRenderingContext2D, { layer, box }: PaintedLayer, alpha: number, glow: string | null = null) {
  const m = ctx.getTransform();
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 15 * Math.hypot(m.a, m.b);
  }
  ctx.drawImage(layer, 0, 0, box.width, box.height, box.x, box.y, box.width, box.height);
  ctx.restore();
  releaseLayer({ layer });
}
