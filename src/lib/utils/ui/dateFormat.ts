// Date formatting that follows the locale (locale `undefined` means navigator.language)

export type DateInput = Date | string | number | null | undefined;

// Turns a Date, ISO string or number into a Date, or null
export function normalizeDate(date: DateInput): Date | null {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  return isNaN(d.getTime()) ? null : d;
}

// "Dec 19, 2021", a short date in the user's locale
export function formatShortDate(date: DateInput): string {
  const d = normalizeDate(date);
  if (!d) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// "December 19, 2021", a long date in the user's locale
export function formatLongDate(date: DateInput): string {
  const d = normalizeDate(date);
  if (!d) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatDateTime(date: DateInput, separator = ' '): string {
  const d = normalizeDate(date);
  if (!d) return '';

  const dateStr = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const timeStr = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${dateStr}${separator}${timeStr}`;
}
