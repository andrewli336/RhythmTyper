// Binary search: the first index whose item fails `before`
// `before` must be true for a run at the start of the list and false for the rest
// Use `x < t` to find a lower bound, or `x <= t` for an upper bound
export function bisect<T>(items: readonly T[], before: (item: T) => boolean): number {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (before(items[mid])) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
