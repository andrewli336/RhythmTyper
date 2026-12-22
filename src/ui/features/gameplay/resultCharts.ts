// The hit error histogram and the accuracy over time graph
// The binning and stats have no side effects

import { formatTime } from '../../../lib/utils/ui/formatTime';
import { getFont } from '../../../constants/fonts';
import { calculateHitWindows } from '../../../../shared/scoring/odCalculations';
import type { Rect } from '../../../constants/ui/editorElements';
import type { JudgingOD } from '../../../../shared/types';
import type { JudgmentHistoryEntry } from '../../../core/systems/gameplay/scoringSystem';

const CHART_BACKGROUND = 'rgba(0, 0, 0, 0.4)';
const CHART_BORDER = 'rgba(255, 255, 255, 0.3)';

// From -400ms to +400ms so the miss window shows, with 4ms per bin
const HISTOGRAM_MIN_MS = -400;
const HISTOGRAM_MAX_MS = 400;
const HISTOGRAM_BIN_MS = 4;

const JUDGMENT_COLORS = {
  perfect: '#4ade80',
  good: '#facc15',
  ok: '#fb923c',
  miss: '#ef4444'
};

export function drawChartPanel(ctx: CanvasRenderingContext2D, { x, y, width, height }: Rect): void {
  ctx.fillStyle = CHART_BACKGROUND;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = CHART_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
}

// Takes hitErrors in ms and gives back { ur, avg }
export function hitErrorStats(hitErrors: readonly number[] | null | undefined): { ur: number; avg: number } {
  if (!hitErrors || hitErrors.length === 0) {
    return { ur: 0, avg: 0 };
  }

  const avg = hitErrors.reduce((a, b) => a + b, 0) / hitErrors.length;
  const variance = hitErrors.reduce((sum, e) => sum + Math.pow(e - avg, 2), 0) / hitErrors.length;
  const ur = Math.sqrt(variance) * 10; // Unstable Rate is the std dev * 10

  return { ur, avg };
}

// Each bar is coloured by the largest error among its hits, not by the bin's position
// That way a bin whose centre is past a window edge can't give its hits the wrong colour
// The windows are divided by playbackRate, since the errors are in real time
function hitErrorBins(hitErrors: readonly number[], od: JudgingOD = 5, playbackRate = 1): { counts: number[]; colors: (string | null)[] } {
  // calculateHitWindows returns { great, good, ok }, not { perfect, good, ok }
  const baseWindows = calculateHitWindows(od);
  const windows = {
    great: baseWindows.great / playbackRate,
    good: baseWindows.good / playbackRate,
    ok: baseWindows.ok / playbackRate
  };

  const numBins = Math.ceil((HISTOGRAM_MAX_MS - HISTOGRAM_MIN_MS) / HISTOGRAM_BIN_MS);
  const counts: number[] = new Array(numBins).fill(0);
  const binMaxAbs: number[] = new Array(numBins).fill(0);

  hitErrors.forEach(error => {
    const clampedError = Math.max(HISTOGRAM_MIN_MS, Math.min(HISTOGRAM_MAX_MS, -error));
    const binIndex = Math.floor((clampedError - HISTOGRAM_MIN_MS) / HISTOGRAM_BIN_MS);
    if (binIndex >= 0 && binIndex < numBins) {
      counts[binIndex]++;
      binMaxAbs[binIndex] = Math.max(binMaxAbs[binIndex], Math.abs(error));
    }
  });

  const colors = counts.map((count, i) => {
    if (count === 0) return null;
    const absTime = binMaxAbs[i];
    if (absTime <= windows.great) return JUDGMENT_COLORS.perfect;
    if (absTime <= windows.good) return JUDGMENT_COLORS.good;
    if (absTime <= windows.ok) return JUDGMENT_COLORS.ok;
    return JUDGMENT_COLORS.miss;
  });

  return { counts, colors };
}

// hitErrors are in real-time ms, and playbackRate scales the windows to match
export function drawHitErrorHistogram(ctx: CanvasRenderingContext2D, hitErrors: readonly number[] | null | undefined, x: number, y: number, width: number, height: number, od: JudgingOD = 5, playbackRate = 1): void {
  if (!hitErrors || hitErrors.length === 0) return;

  const { counts, colors } = hitErrorBins(hitErrors, od, playbackRate);
  const numBins = counts.length;

  const maxCount = Math.max(...counts, 1);

  ctx.fillStyle = CHART_BACKGROUND;
  ctx.fillRect(x, y, width, height);

  // Centre line (0ms)
  const centerX = x + width / 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX, y);
  ctx.lineTo(centerX, y + height);
  ctx.stroke();

  const barWidth = width / numBins;

  for (let i = 0; i < numBins; i++) {
    if (counts[i] === 0) continue;

    const barHeight = (counts[i] / maxCount) * height;
    const barX = x + i * barWidth;
    const barY = y + height - barHeight;

    ctx.fillStyle = colors[i]!;
    ctx.fillRect(barX, barY, barWidth - 0.5, barHeight);
  }

  ctx.strokeStyle = CHART_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = getFont(10);
  ctx.textAlign = 'center';

  const msRange = HISTOGRAM_MAX_MS - HISTOGRAM_MIN_MS;
  for (let ms = HISTOGRAM_MIN_MS; ms <= HISTOGRAM_MAX_MS; ms += 100) {
    const labelX = x + ((ms - HISTOGRAM_MIN_MS) / msRange) * width;
    const label = ms === 0 ? '0' : `${ms}ms`;
    ctx.fillText(label, labelX, y + height + 14);
  }
}

// playbackRate turns the labels into real elapsed time
export function drawAccuracyOverTime(ctx: CanvasRenderingContext2D, judgmentHistory: readonly JudgmentHistoryEntry[] | null | undefined, x: number, y: number, width: number, height: number, playbackRate = 1): void {
  if (!judgmentHistory || judgmentHistory.length === 0) return;

  // Sorted by note time, since late miss detection leaves the array out of order
  const sorted = [...judgmentHistory].sort((a, b) => a.time - b.time);

  // Start 3s before the first note, but not before 0
  const minTime = Math.max(0, sorted[0].time - 3);
  const maxTime = sorted[sorted.length - 1].time;
  const timeRange = maxTime - minTime || 1;

  // The Y axis is always 0-100%
  ctx.fillStyle = CHART_BACKGROUND;
  ctx.fillRect(x, y, width, height);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let pct = 0; pct <= 100; pct += 10) {
    const gy = y + height - (pct / 100) * height;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + width, gy);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.font = getFont(10);
  ctx.textAlign = 'right';
  for (let pct = 0; pct <= 100; pct += 10) {
    const ly = y + height - (pct / 100) * height;
    ctx.fillText(`${pct}%`, x - 4, ly + 3);
  }

  ctx.strokeStyle = '#60a5fa'; // Blue
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    const px = x + ((entry.time - minTime) / timeRange) * width;
    const py = y + height - (entry.accuracy / 100) * height;
    ctx.lineTo(px, py);
  }
  ctx.stroke();

  for (const entry of sorted) {
    if (entry.judgment === 'miss' || entry.judgment === 'catch_miss') {
      const px = x + ((entry.time - minTime) / timeRange) * width;
      const py = y + height - (entry.accuracy / 100) * height;
      const sz = 4;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - sz, py - sz);
      ctx.lineTo(px + sz, py + sz);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + sz, py - sz);
      ctx.lineTo(px - sz, py + sz);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = CHART_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = getFont(10);
  ctx.textAlign = 'center';
  for (let i = 0; i <= 5; i++) {
    const mapTime = minTime + (timeRange * i) / 5;
    const t = mapTime / playbackRate; // Turn it into real elapsed time
    const lx = x + (width * i) / 5;
    ctx.fillText(formatTime(t), lx, y + height + 14);
  }

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = getFont(12);
  ctx.textAlign = 'center';
  ctx.translate(x - 34, y + height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Accuracy', 0, 0);
  ctx.restore();
}
