// A timeline layer cached as fixed-width tiles that are each painted once
// Painting a dense map's badges takes tens of ms, so they're not redrawn every frame
// All tiles start from the same whole pixel, so neighbours line up without blurring

import type { Rect } from '../../../constants/ui/editorElements';

// Paints one tile, the way the layer would paint that span of a timeline that size
type TilePainter = (tileCtx: CanvasRenderingContext2D, tileTimeline: Rect, tileStart: number, tileEnd: number) => void;

interface TimelineTiles {
  draw: (ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number, layerInputs: readonly unknown[], paint: TilePainter) => void;
  clear: () => void;
}

export const sameInputs = (a: readonly unknown[] | null, b: readonly unknown[]) => a !== null && a.length === b.length && a.every((v, i) => v === b[i]);

export const createTimelineTiles = ({ tilePx = 512, maxTiles = 24 }: { tilePx?: number; maxTiles?: number } = {}): TimelineTiles => {
  let inputs: unknown[] | null = null;
  const tiles = new Map<number, HTMLCanvasElement>(); // Tile index -> canvas, least recently drawn first
  const spare: HTMLCanvasElement[] = [];

  const reset = () => {
    for (const canvas of tiles.values()) if (spare.length < maxTiles) spare.push(canvas);
    tiles.clear();
  };

  // Draws in ctx's current transform, which may be scaled but not rotated
  // Any change in layerInputs repaints every tile
  const draw: TimelineTiles['draw'] = (ctx, timeline, startTime, endTime, layerInputs, paint) => {
    const visibleDuration = endTime - startTime;
    if (!(visibleDuration > 0) || !(timeline.width > 0)) return;
    const m = ctx.getTransform();
    const scale = Math.hypot(m.a, m.b);
    const tileWidth = tilePx / scale; // In the timeline's units
    const tileDuration = (tileWidth * visibleDuration) / timeline.width;
    const heightPx = Math.ceil(timeline.height * scale);

    const all = [...layerInputs, visibleDuration, timeline.width, timeline.height, scale];
    if (!sameInputs(inputs, all)) {
      reset();
      inputs = all;
    }

    const tileAt = (index: number) => {
      let canvas = tiles.get(index);
      if (canvas) {
        tiles.delete(index);
      } else {
        canvas = spare.pop() || document.createElement('canvas');
        canvas.width = tilePx;
        canvas.height = heightPx; // Also clears it
        const tileCtx = canvas.getContext('2d')!;
        tileCtx.setTransform(scale, 0, 0, scale, 0, 0);
        const tileStart = index * tileDuration;
        paint(tileCtx, { x: 0, y: 0, width: tileWidth, height: timeline.height }, tileStart, tileStart + tileDuration);
      }
      tiles.set(index, canvas);
      return canvas;
    };

    // In device pixels: where time 0 falls, the timeline's top, and its span
    const originX = Math.round(m.a * (timeline.x - (timeline.width * startTime) / visibleDuration) + m.e);
    const left = Math.round(m.a * timeline.x + m.e);
    const right = Math.round(m.a * (timeline.x + timeline.width) + m.e);
    const top = Math.round(m.d * timeline.y + m.f);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(left, top, right - left, heightPx);
    ctx.clip();
    const first = Math.floor((left - originX) / tilePx);
    const last = Math.floor((right - 1 - originX) / tilePx);
    for (let i = first; i <= last; i++) ctx.drawImage(tileAt(i), originX + i * tilePx, top);
    ctx.restore();

    while (tiles.size > maxTiles) {
      const [oldest, canvas] = tiles.entries().next().value!;
      tiles.delete(oldest);
      if (spare.length < maxTiles) spare.push(canvas);
    }
  };

  return { draw, clear: () => { reset(); inputs = null; } };
};
