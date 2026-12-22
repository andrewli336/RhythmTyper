// Difficulty ordering, its own module so storage and hooks avoid a cycle through mapLoader

// Star rating low to high, then name, the only place difficulty order is defined
export function sortDifficultiesByStarRating(difficulties: { starRating?: number | null; name?: string }[] | null | undefined): void {
  if (!difficulties || difficulties.length === 0) return;
  difficulties.sort((a, b) => {
    const byStars = (a.starRating || 0) - (b.starRating || 0);
    return byStars !== 0 ? byStars : (a.name || '').localeCompare(b.name || '');
  });
}
