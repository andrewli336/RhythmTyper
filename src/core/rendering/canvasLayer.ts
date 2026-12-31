// Part of a screen kept as an image, and painted again only when something it's drawn from changes
// Blurring the background and drawing the leaderboard take too long to repeat on every scroll frame

import { sameInputs } from './timeline/timelineTiles';

interface CanvasLayer {
  draw: (ctx: CanvasRenderingContext2D, inputs: readonly unknown[], paint: (layerCtx: CanvasRenderingContext2D) => void) => void;
  clear: () => void;
}

// Text drawn before its font loaded used the fallback, so a loaded font counts as a change
let fontLoads = 0;
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => { fontLoads++; });

// Covers the whole canvas, and paints in ctx's own transform
export const createCanvasLayer = (): CanvasLayer => {
  let painted: unknown[] | null = null;
  let layer: HTMLCanvasElement | null = null;

  // Without the resize its memory would stay in use until it's garbage collected
  const clear = () => {
    if (layer) {
      layer.width = 0;
      layer.height = 0;
      layer.remove();
    }
    layer = null;
    painted = null;
  };

  const draw: CanvasLayer['draw'] = (ctx, inputs, paint) => {
    const { width, height } = ctx.canvas;
    if (width === 0 || height === 0) return; // drawImage throws on an empty canvas

    if (layer?.parentNode !== ctx.canvas) {
      clear();
      // Inside the visible canvas it stays hidden, but its text gets the page's font smoothing
      layer = ctx.canvas.appendChild(document.createElement('canvas'));
      layer.setAttribute('aria-hidden', 'true');
      // It comes back empty after the GPU process restarts
      layer.addEventListener('contextrestored', () => { painted = null; });
    }

    const layerCtx = layer.getContext('2d');
    if (!layerCtx || layerCtx.isContextLost?.()) {
      clear();
      paint(ctx);
      return;
    }

    const m = ctx.getTransform();
    const all = [...inputs, width, height, m.a, m.b, m.c, m.d, m.e, m.f, fontLoads];
    if (!sameInputs(painted, all)) {
      layer.width = width; // Also clears it
      layer.height = height;
      layerCtx.setTransform(m);
      paint(layerCtx);
      painted = all;
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  };

  return { draw, clear };
};
