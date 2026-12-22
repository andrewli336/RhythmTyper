// The audio waveform behind the editor's bottom timeline
import { COLORS } from '../../../constants/uiConstants';
import { getFont } from '../../../constants/fonts';
import { drawText } from '../canvasDrawing';
import { audioManager } from '../../managers/audioManager';
import settingsManager from '../../managers/settingsManager';
import type { Rect } from '../../../constants/ui/editorElements';

interface WaveformCacheKey {
  peaks: Float32Array;
  startTime: number;
  visibleDuration: number;
  w: number;
  h: number;
}

// A cached render, thrown away when the visible window, the peaks or the timeline size change
let _waveformCache: HTMLCanvasElement | null = null;
let _waveformCacheKey: WaveformCacheKey | null = null;

export const drawTimelineWaveform = (ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, visibleDuration: number) => {
  if (settingsManager.get('visual.showTimelineWaveform') === false) return;

  const peaks = audioManager.waveformPeaks;
  // Set at the same time as peaks
  const bucketSize = audioManager.waveformBucketSize!;
  const sampleRate = audioManager.waveformSampleRate!;
  const total = audioManager.waveformDuration!;

  if (!peaks || total <= 0 || bucketSize <= 0 || sampleRate <= 0) {
    if (audioManager.waveformPending) {
      drawText(ctx, 'Generating waveform…', timeline.x + timeline.width / 2, timeline.y + timeline.height / 2, getFont(12, 'normal'), COLORS.textMuted, 'center');
    }
    return;
  }

  // At real pixel resolution, so the 1:1 blit isn't stretched by dpr or the canvas-fit transform
  const transform = ctx.getTransform();
  const xScale = transform.a || 1;
  const yScale = transform.d || 1;
  const tw = Math.max(1, Math.round(timeline.width * xScale));
  const th = Math.max(1, Math.round(timeline.height * yScale));

  const cacheValid = _waveformCache
    && _waveformCacheKey
    && _waveformCacheKey.peaks === peaks
    && _waveformCacheKey.startTime === startTime
    && _waveformCacheKey.visibleDuration === visibleDuration
    && _waveformCacheKey.w === tw
    && _waveformCacheKey.h === th;

  if (!cacheValid) {
    if (!_waveformCache) _waveformCache = document.createElement('canvas');
    if (_waveformCache.width !== tw) _waveformCache.width = tw;
    if (_waveformCache.height !== th) _waveformCache.height = th;

    const cctx = _waveformCache.getContext('2d')!;
    cctx.clearRect(0, 0, tw, th);
    cctx.fillStyle = 'rgb(125, 130, 150)';

    const bucketsPerSecond = sampleRate / bucketSize;
    const totalBuckets = peaks.length >> 1;
    const halfH = th / 2;

    for (let x = 0; x < tw; x++) {
      const t0 = startTime + (x / tw) * visibleDuration;
      const t1 = startTime + ((x + 1) / tw) * visibleDuration;
      if (t1 <= 0 || t0 >= total) continue;

      let b0 = Math.floor(t0 * bucketsPerSecond);
      let b1 = Math.ceil(t1 * bucketsPerSecond);
      if (b0 < 0) b0 = 0;
      if (b1 > totalBuckets) b1 = totalBuckets;
      if (b1 <= b0) b1 = b0 + 1;

      let min = 0;
      let max = 0;
      for (let b = b0; b < b1; b++) {
        const lo = peaks[2 * b];
        const hi = peaks[2 * b + 1];
        if (lo < min) min = lo;
        if (hi > max) max = hi;
      }

      const yTop = halfH - max * halfH;
      const yBottom = halfH - min * halfH;
      cctx.fillRect(x, yTop, 1, Math.max(1, yBottom - yTop));
    }

    _waveformCacheKey = { peaks, startTime, visibleDuration, w: tw, h: th };
  }

  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(_waveformCache!, 0, 0, tw, th, timeline.x, timeline.y, timeline.width, timeline.height);
  ctx.restore();
};
