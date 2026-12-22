// Accuracy is stored as a percentage (98.23)
export function formatAccuracy(acc: number | null | undefined): string {
  return acc ? `${acc.toFixed(2)}%` : '0.00%';
}

export function formatPlayTime(seconds: number | null | undefined): string {
  if (!seconds) return '0m';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function formatNumber(num: number | null | undefined): string {
  return num == null ? '0' : num.toLocaleString();
}
