// validates input flags; bad data is ignored

import {
  MAX_FLAG_COUNT, MAX_FLAG_KEY_LENGTH, MAX_FLAG_KEYS,
  isCheatFlagKind, type CheatFlag, type CheatFlagKind,
} from "../../../shared/inputFlags";

const MAX_FLAG_ENTRIES = 32;

function addKeys(target: CheatFlag, raw: unknown): void {
  if (!Array.isArray(raw)) return;
  for (const value of raw) {
    if (target.keys.length >= MAX_FLAG_KEYS) break;
    if (typeof value !== "string") continue;
    const key = value.toLowerCase().slice(0, MAX_FLAG_KEY_LENGTH);
    if (key && !target.keys.includes(key)) target.keys.push(key);
  }
}

function parseInputFlags(raw: unknown): CheatFlag[] {
  if (!Array.isArray(raw)) return [];

  const byKind = new Map<CheatFlagKind, CheatFlag>();
  for (const entry of raw.slice(0, MAX_FLAG_ENTRIES)) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    if (!("kind" in entry) || !isCheatFlagKind(entry.kind)) continue;
    if (!("count" in entry)) continue;
    const count = entry.count;
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || count > MAX_FLAG_COUNT) {
      continue;
    }

    let flag = byKind.get(entry.kind);
    if (!flag) {
      flag = { kind: entry.kind, count: 0, firstInputIndex: null, keys: [] };
      byKind.set(entry.kind, flag);
    }
    flag.count = Math.min(MAX_FLAG_COUNT, flag.count + count);

    if ("firstInputIndex" in entry) {
      const firstInputIndex = entry.firstInputIndex;
      if (typeof firstInputIndex === "number" && Number.isSafeInteger(firstInputIndex) && firstInputIndex >= 0) {
        flag.firstInputIndex = flag.firstInputIndex === null
          ? firstInputIndex
          : Math.min(flag.firstInputIndex, firstInputIndex);
      }
    }
    addKeys(flag, "keys" in entry ? entry.keys : null);
  }
  return [...byKind.values()];
}

export { parseInputFlags };
