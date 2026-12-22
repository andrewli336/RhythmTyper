import { formatTime } from '../../../lib/utils/ui/formatTime';

// Anything with a start and maybe an end, in seconds
interface TimedObject {
  startTime?: number;
  endTime?: number;
}

// Drain time in seconds: first to last object, minus breaks, which are gaps over 5s
export function calculateDrainTime(
  notes: readonly TimedObject[] | null = [], typingSections: readonly TimedObject[] | null = [],
): number {
  // The same approach as breakCalculations.ts
  const segments: { startTime: number; endTime: number }[] = [];

  if (notes && notes.length > 0) {
    notes.forEach(note => {
      const startTime = note.startTime ?? 0;
      const endTime = note.endTime ?? startTime;
      segments.push({ startTime, endTime });
    });
  }

  if (typingSections && typingSections.length > 0) {
    typingSections.forEach(section => {
      if (section.startTime !== undefined && section.endTime !== undefined) {
        segments.push({ startTime: section.startTime, endTime: section.endTime });
      }
    });
  }

  if (segments.length === 0) return 0;

  segments.sort((a, b) => a.startTime - b.startTime);

  const firstTime = segments[0].startTime;
  const lastTime = Math.max(...segments.map(s => s.endTime));
  const totalDuration = lastTime - firstTime;

  const BREAK_THRESHOLD = 5; // Seconds
  let totalBreakTime = 0;

  for (let i = 0; i < segments.length - 1; i++) {
    const currentEnd = segments[i].endTime;
    const nextStart = segments[i + 1].startTime;
    const gap = nextStart - currentEnd;

    if (gap > BREAK_THRESHOLD) {
      totalBreakTime += gap;
    }
  }

  return Math.max(0, totalDuration - totalBreakTime);
}

export function formatDrainTime(seconds: number): string {
  return formatTime(seconds, { fallback: 'undefined time' });
}
