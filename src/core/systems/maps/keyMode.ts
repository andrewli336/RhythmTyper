// A difficulty's key mode (30K/31K/40K/41K), and how a mapset's difficulties get grouped by it
import { keyCountFor } from '../../../../shared/keys';

export interface KeyModeSource {
  keyCount?: number;
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

interface KeyModeGroup<T> {
  keyCount: number;
  label: string;
  difficulties: T[];
}

// The saved key count, else the layout flags it plays with
// A stored meta row may not have a saved count
export const keyCountOf = (diff: KeyModeSource | null | undefined): number => {
  if (Number.isFinite(diff?.keyCount)) return diff!.keyCount!;
  const custom = !!diff?.customKeysEnabled;
  return keyCountFor(custom && !!diff?.numberRowEnabled, custom && !!diff?.spacebarEnabled);
};

export const keyModeLabel = (keyCount: number): string => `${keyCount}K`;

// Fewest keys first, keeping the given order
// Null when all are 30K, since plain maps show no labels
export function keyModeGroups<T extends KeyModeSource>(difficulties: readonly T[] = []): KeyModeGroup<T>[] | null {
  const groups = new Map<number, T[]>();
  for (const diff of difficulties) {
    const keyCount = keyCountOf(diff);
    if (!groups.has(keyCount)) groups.set(keyCount, []);
    groups.get(keyCount)!.push(diff);
  }
  if (groups.size === 0 || (groups.size === 1 && groups.has(30))) return null;
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([keyCount, diffs]) => ({ keyCount, label: keyModeLabel(keyCount), difficulties: diffs }));
}
