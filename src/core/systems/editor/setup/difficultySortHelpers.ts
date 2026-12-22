// Sorts difficulties by star rating, then name
// The dropdown, its hit-test and keyboard cycling must all use this, because getDropdownItemAt
// maps clicks to items by index

import type { EditorDifficulty } from '../editorDocument';

// Star ratings by difficulty id
export type StarRatings = Record<string, number | undefined>;

interface DifficultyItem {
  value: string;
  label: string;
  starRating: number;
}

export function getSortedDifficultyItems(
  difficulties: Record<string, Pick<EditorDifficulty, 'name'> | null | undefined> | null | undefined, starRatings: StarRatings | null | undefined
): DifficultyItem[] {
  return Object.entries(difficulties || {})
    .map(([id, diff]) => ({ value: id, label: diff?.name || '', starRating: starRatings?.[id] || 0 }))
    .sort((a, b) => a.starRating - b.starRating || a.label.localeCompare(b.label));
}

export function getSortedDifficultyIds(
  difficulties: Record<string, Pick<EditorDifficulty, 'name'> | null | undefined> | null | undefined, starRatings: StarRatings | null | undefined
): string[] {
  return getSortedDifficultyItems(difficulties, starRatings).map(item => item.value);
}
