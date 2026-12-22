// By calendar year in UTC, because the server keys `play_heatmap` by the play's UTC submit day

const DAY_MS = 86400000;

// Play counts for each UTC day ('2026-11-13')
type HeatmapData = Record<string, number>;

export interface HeatmapDay {
  date: string;
  count: number;
  month: number;
  inRange: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function utcMidnight(now: Date) {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

// The years a player can pick, oldest first like the buttons
// Only the keys of `data` are read
export function heatmapViews(data: object | null | undefined, now = new Date()): number[] {
  const currentYear = now.getUTCFullYear();
  let earliest = currentYear;
  for (const key of Object.keys(data || {})) {
    const year = Number(key.slice(0, 4));
    if (Number.isInteger(year) && year > 1999 && year < earliest) earliest = year;
  }
  const views: number[] = [];
  for (let y = earliest; y <= currentYear; y++) views.push(y);
  return views;
}

// Weeks starting on Sunday, 7 days each
// Days outside the year have inRange: false
export function heatmapWeeks(data: unknown, year: number, now = new Date()): HeatmapDay[][] {
  const safe = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as HeatmapData;
  const today = utcMidnight(now);
  const todayStr = isoDay(today);

  const first = Date.UTC(year, 0, 1);
  const last = Date.UTC(year, 11, 31);
  const start = first - new Date(first).getUTCDay() * DAY_MS;
  const end = last + (6 - new Date(last).getUTCDay()) * DAY_MS;
  const weekCount = Math.round((end - start) / DAY_MS + 1) / 7;

  const weeks: HeatmapDay[][] = [];
  for (let w = 0; w < weekCount; w++) {
    const days: HeatmapDay[] = [];
    for (let d = 0; d < 7; d++) {
      const ms = start + (w * 7 + d) * DAY_MS;
      const date = isoDay(ms);
      days.push({
        date,
        count: safe[date] || 0,
        month: new Date(ms).getUTCMonth(),
        inRange: ms >= first && ms <= last,
        isToday: date === todayStr,
        isFuture: ms > today,
      });
    }
    weeks.push(days);
  }
  return weeks;
}
