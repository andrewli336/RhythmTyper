import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawLeaderboardEntry } from './LeaderboardEntryRenderer';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';

// The real settings and audio need a browser
vi.mock('../../../core/managers/settingsManager', () => ({
  default: { get: (path: string) => (path === 'ui.scale' ? 1 : false) },
}));
vi.mock('../../../core/managers/audioManager', () => ({ audioManager: {} }));

const image = { complete: true, naturalWidth: 1920, width: 1920, height: 1080 } as HTMLImageElement;
const score = { rank: 5, player: 'player', score: '900,000', accuracy: 98, grade: 'S', date: 0 } as unknown as SelectionBoardRow;

// Every method does nothing, except for the ones a row reads from
const makeCtx = (offsetWidth: number, offsetHeight: number) => {
  const drawImage = vi.fn();
  const ctx = new Proxy({ canvas: { offsetWidth, offsetHeight }, drawImage, measureText: () => ({ width: 50 }) }, {
    get: (target, key) => key in target ? target[key as keyof typeof target] : () => {},
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawImage };
};

const row = { x: 25, y: 300, width: 480, height: 60, score, index: 4, hoveredElement: null, backgroundImage: image, blurFactor: 1 };

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#123456' }));
});
afterEach(() => vi.unstubAllGlobals());

describe('the blurred background of a leaderboard row', () => {
  it('is drawn on an offscreen canvas, which has no size on screen', () => {
    const { ctx, drawImage } = makeCtx(0, 0);
    drawLeaderboardEntry(ctx, { ...row, canvasWidth: 1600, canvasHeight: 900 });

    expect(drawImage).toHaveBeenCalledTimes(1);
    const numbers = drawImage.mock.calls[0].slice(1) as number[];
    expect(numbers).toHaveLength(8);
    for (const value of numbers) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  it('is the same part of the image as on the canvas itself', () => {
    const offscreen = makeCtx(0, 0);
    drawLeaderboardEntry(offscreen.ctx, { ...row, canvasWidth: 1600, canvasHeight: 900 });
    const visible = makeCtx(1600, 900);
    drawLeaderboardEntry(visible.ctx, row);

    expect(offscreen.drawImage.mock.calls).toEqual(visible.drawImage.mock.calls);
  });
});
