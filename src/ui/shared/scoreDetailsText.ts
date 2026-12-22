// How the score details modal shows a score's accuracy

// A missing accuracy counts as 0
export function numericAccuracy(accuracy: number | null | undefined): number {
  return accuracy ?? 0;
}

export function accuracyDisplayValue(accuracy: number | null | undefined): string {
  return numericAccuracy(accuracy).toFixed(2);
}
