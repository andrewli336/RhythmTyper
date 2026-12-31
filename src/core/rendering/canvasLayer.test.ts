import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
const scaled = (scale: number): Matrix => ({ a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 });

interface FakeCanvas {
  width: number;
  height: number;
  parentNode: FakeCanvas | null;
  children: FakeCanvas[];
}

// Just enough of a canvas to see what gets drawn, and in which transform
const makeCanvas = (width = 0, height = 0) => {
  let transform = scaled(1);
  const saved: Matrix[] = [];
  const blits: { image: unknown; x: number; y: number; transform: Matrix }[] = [];
  const listeners: Record<string, () => void> = {};
  const canvas = {
    width, height,
    parentNode: null as FakeCanvas | null,
    children: [] as FakeCanvas[],
    appendChild: (child: FakeCanvas) => {
      child.parentNode = canvas;
      canvas.children.push(child);
      return child;
    },
    remove: () => {
      if (canvas.parentNode) canvas.parentNode.children = canvas.parentNode.children.filter(child => child !== canvas);
      canvas.parentNode = null;
    },
    setAttribute: vi.fn(),
    addEventListener: (type: string, listener: () => void) => { listeners[type] = listener; },
    getContext: (): unknown => ctx,
  };
  const ctx = {
    canvas,
    blits,
    listeners,
    isContextLost: () => false,
    getTransform: () => transform,
    setTransform: (...args: [Matrix] | number[]) => {
      const [a, b, c, d, e, f] = args as number[];
      transform = typeof args[0] === 'object' ? args[0] : { a, b, c, d, e, f };
    },
    save: () => { saved.push(transform); },
    restore: () => { transform = saved.pop()!; },
    drawImage: (image: { width: number; height: number }, x: number, y: number) => {
      if (image.width === 0 || image.height === 0) throw new Error('InvalidStateError');
      blits.push({ image, x, y, transform });
    },
  };
  return ctx;
};

let fontLoaded: () => void;
let layers: ReturnType<typeof makeCanvas>[];
let onCreate: (ctx: ReturnType<typeof makeCanvas>) => void;

const setup = async (width = 800, height = 600) => {
  const { createCanvasLayer } = await import('./canvasLayer');
  const screen = makeCanvas(width, height);
  screen.setTransform(scaled(2));
  const layer = createCanvasLayer();
  const paint = vi.fn();
  const drawOn = (ctx: typeof screen, ...inputs: unknown[]) => layer.draw(ctx as unknown as CanvasRenderingContext2D, inputs, paint);
  const draw = (...inputs: unknown[]) => drawOn(screen, ...inputs);
  return { screen, paint, draw, drawOn, clear: layer.clear };
};

beforeEach(() => {
  vi.resetModules();
  layers = [];
  onCreate = () => {};
  vi.stubGlobal('document', {
    fonts: { addEventListener: (_type: string, listener: () => void) => { fontLoaded = listener; } },
    createElement: () => {
      const ctx = makeCanvas(300, 150);
      onCreate(ctx);
      layers.push(ctx);
      return ctx.canvas;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('canvas layer', () => {
  it('paints once and draws twice while nothing changes', async () => {
    const { screen, paint, draw } = await setup();
    draw('map', 1);
    draw('map', 1);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(screen.blits).toHaveLength(2);
    expect(layers).toHaveLength(1);
  });

  it('paints at the size and in the transform of the screen', async () => {
    const { screen, paint, draw } = await setup();
    draw('map');
    expect(paint).toHaveBeenCalledWith(layers[0]);
    expect(layers[0].canvas).toMatchObject({ width: 800, height: 600 });
    expect(layers[0].getTransform()).toEqual(scaled(2));
    expect(screen.blits[0].image).toBe(layers[0].canvas);
  });

  // Outside the page its text would get different font smoothing
  it('sits inside the visible canvas', async () => {
    const { screen, draw } = await setup();
    draw('map', 1);
    draw('map', 2);
    expect(screen.canvas.children).toEqual([layers[0].canvas]);
    expect(layers[0].canvas.setAttribute).toHaveBeenCalledWith('aria-hidden', 'true');
  });

  it('moves to another canvas and paints again', async () => {
    const { screen, paint, draw, drawOn } = await setup();
    draw('map');
    const other = makeCanvas(800, 600);
    other.setTransform(scaled(2));
    drawOn(other, 'map');
    expect(paint).toHaveBeenCalledTimes(2);
    expect(screen.canvas.children).toHaveLength(0);
    expect(other.canvas.children).toHaveLength(1);
    expect(other.blits).toHaveLength(1);
  });

  it('draws pixel for pixel, and leaves the transform as it was', async () => {
    const { screen, draw } = await setup();
    draw('map');
    expect(screen.blits).toEqual([{ image: layers[0].canvas, x: 0, y: 0, transform: scaled(1) }]);
    expect(screen.getTransform()).toEqual(scaled(2));
  });

  it.each<[string, (screen: ReturnType<typeof makeCanvas>) => void]>([
    ['the canvas width', (screen) => { screen.canvas.width = 900; }],
    ['the canvas height', (screen) => { screen.canvas.height = 700; }],
    ['the scale', (screen) => { screen.setTransform(scaled(1.5)); }],
    ['a loaded font', () => fontLoaded()],
  ])('paints once more after a change to %s', async (_name, change) => {
    const { screen, paint, draw } = await setup();
    draw('map');
    change(screen);
    draw('map');
    draw('map');
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it('paints once more after an input changes', async () => {
    const { paint, draw } = await setup();
    draw('map', 1);
    draw('map', 2);
    draw('map', 2);
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it.each([[0, 600], [800, 0]])('does nothing on an empty canvas (%i by %i)', async (width, height) => {
    const { screen, paint, draw } = await setup(width, height);
    draw('map');
    expect(paint).not.toHaveBeenCalled();
    expect(screen.blits).toHaveLength(0);
  });

  it('paints again after the GPU process restarts', async () => {
    const { paint, draw } = await setup();
    draw('map');
    layers[0].listeners.contextrestored();
    draw('map');
    draw('map');
    expect(paint).toHaveBeenCalledTimes(2);
    expect(layers).toHaveLength(1);
  });

  it('paints straight onto the screen when the browser gives no context', async () => {
    onCreate = (ctx) => { ctx.canvas.getContext = () => null; };
    const { screen, paint, draw } = await setup();
    draw('map');
    draw('map');
    expect(paint.mock.calls).toEqual([[screen], [screen]]);
    expect(screen.blits).toHaveLength(0);
    expect(screen.canvas.children).toHaveLength(0);
  });

  it('paints straight onto the screen while its context is lost, then starts a new image', async () => {
    const { screen, paint, draw } = await setup();
    draw('map');
    layers[0].isContextLost = () => true;
    draw('map');
    expect(paint).toHaveBeenLastCalledWith(screen);
    expect(screen.blits).toHaveLength(1);
    expect(screen.canvas.children).toHaveLength(0);

    draw('map');
    expect(paint).toHaveBeenLastCalledWith(layers[1]);
    expect(screen.blits[1].image).toBe(layers[1].canvas);
  });

  it('gives its memory back when cleared, and paints again on the next draw', async () => {
    const { screen, paint, draw, clear } = await setup();
    clear(); // Nothing to clear yet
    draw('map');
    clear();
    expect(layers[0].canvas).toMatchObject({ width: 0, height: 0, parentNode: null });
    expect(screen.canvas.children).toHaveLength(0);

    draw('map');
    expect(paint).toHaveBeenCalledTimes(2);
    expect(screen.blits).toHaveLength(2);
  });

  it('works in a browser without document.fonts', async () => {
    vi.stubGlobal('document', { createElement: document.createElement });
    const { paint, draw } = await setup();
    draw('map');
    expect(paint).toHaveBeenCalledTimes(1);
  });
});
