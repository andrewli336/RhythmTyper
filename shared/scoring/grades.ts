import type { Grade } from '../types';

// S is 95%+ accuracy with no misses, whatever the ratio of perfects

// Best first, which the submit pipeline and the stats SQL both sort by
const GRADE_ORDER: readonly Grade[] = ['SS', 'S', 'A', 'B', 'C', 'D', 'F'];

// Only `judgments.miss` is read, and without judgments only accuracy counts
function calculateGrade(accuracy: number, judgments?: { miss?: unknown } | null): Grade {
  // Rounded to two places like the display, so 94.999 grades as 95.00
  const acc = Math.round(accuracy * 100) / 100;

  // A missing miss count means "unknown", not "no misses"
  // A catch miss isn't a miss here, though it still lowers accuracy
  const hasMisses = !!judgments && typeof judgments === 'object'
    && typeof judgments.miss === 'number' && judgments.miss > 0;

  if (acc >= 100 && !hasMisses) return 'SS';
  if (acc >= 95 && !hasMisses) return 'S';
  if (acc >= 90) return 'A';
  if (acc >= 80) return 'B';
  if (acc >= 70) return 'C';
  if (acc >= 60) return 'D';
  return 'F';
}

function isGradeBetter(newGrade: Grade, oldGrade: Grade | null | undefined): boolean {
  if (!oldGrade) return true;
  return GRADE_ORDER.indexOf(newGrade) < GRADE_ORDER.indexOf(oldGrade);
}

export { GRADE_ORDER, calculateGrade, isGradeBetter };
