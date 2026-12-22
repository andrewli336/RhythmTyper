import { normalizeDate } from './dateFormat';
import type { DateInput } from './dateFormat';

type RelativeUnit = 'now' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

interface RelativeBucket {
  unit: RelativeUnit;
  value: number;
}

// How long ago, as one bucket (now, minute, hour, day, week, month or year) and its count
function relativeBucket(date: DateInput): RelativeBucket | null {
  const dateObj = normalizeDate(date);
  if (!dateObj) return null;

  // If clock skew puts an event in the future, it shows as "now", never negative
  const seconds = Math.max(0, Math.floor((new Date().getTime() - dateObj.getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (minutes < 1) return { unit: 'now', value: 0 };
  if (minutes < 60) return { unit: 'minute', value: minutes };
  if (hours < 24) return { unit: 'hour', value: hours };
  if (days < 7) return { unit: 'day', value: days };

  const weeks = Math.floor(days / 7);
  if (weeks < 4) return { unit: 'week', value: weeks };

  const months = Math.floor(days / 30);
  // 28-29 days is four weeks but not yet a month
  if (months < 1) return { unit: 'week', value: 4 };
  // Goes by days, since 360-364 days is 12 months by days / 30 but 0 years by days / 365
  if (days < 365) return { unit: 'month', value: months };

  return { unit: 'year', value: Math.floor(days / 365) };
}

const LONG_UNITS: Record<Exclude<RelativeUnit, 'now'>, string> = {
  minute: 'minute', hour: 'hour', day: 'day',
  week: 'week', month: 'month', year: 'year'
};

// "2 hours ago", "3 days ago"
export function formatRelativeTime(date: DateInput): string {
  const bucket = relativeBucket(date);
  if (!bucket) return 'recently';
  if (bucket.unit === 'now') return 'just now';

  const noun = LONG_UNITS[bucket.unit];
  return `${bucket.value} ${noun}${bucket.value === 1 ? '' : 's'} ago`;
}

const SHORT_UNITS: Record<RelativeUnit, string> = {
  now: 's', minute: 'm', hour: 'h', day: 'd',
  week: 'w', month: 'mo', year: 'y'
};

// "5m ago", "3d ago": the compact form the canvas leaderboard uses
export function formatRelativeTimeShort(date: DateInput): string {
  const bucket = relativeBucket(date);
  if (!bucket) return '';
  if (bucket.unit === 'now') return 'just now';

  return `${bucket.value}${SHORT_UNITS[bucket.unit]} ago`;
}
