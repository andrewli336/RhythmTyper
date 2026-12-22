// msSeparator is '.' in the bookmark dialog and ':' everywhere else
// fallback is returned when the value isn't a number
interface FormatTimeOptions {
  ms?: boolean;
  msSeparator?: string;
  fallback?: string;
}

export const formatTime = (
  seconds: unknown, { ms = false, msSeparator = ':', fallback = '0:00' }: FormatTimeOptions = {},
): string => {
  if (typeof seconds !== 'number' || !isFinite(seconds)) return fallback;

  const minutes = Math.floor(seconds / 60);
  const wholeSeconds = Math.floor(seconds % 60);
  const base = `${minutes}:${String(wholeSeconds).padStart(2, '0')}`;
  if (!ms) return base;

  const milliseconds = Math.floor((seconds * 1000) % 1000);
  return `${base}${msSeparator}${String(milliseconds).padStart(3, '0')}`;
};
