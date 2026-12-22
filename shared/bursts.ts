// A burst means pressing any of its keys `count` times before it ends, judged once like a
// drumroll in taiko
// `key` is its first key, so code that reads `key` still works
// The client splits bursts out on read, so tap and hold code never sees one

// What the burst code reads from a note, untrusted until it's normalized
interface BurstLike {
  type?: string;
  key?: unknown;
  keys?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  count?: unknown;
}

// A burst the way it's stored after normalizing
export type Burst<T extends BurstLike = BurstLike> = Omit<T, 'key' | 'keys' | 'startTime' | 'endTime' | 'count'> & {
  key: string;
  keys: string[];
  startTime: number;
  endTime: number;
  count: number;
};

const MIN_COUNT = 1;
const MAX_COUNT = 999;

const isBurst = (note: BurstLike | null | undefined): boolean => !!note && note.type === 'burst';

// Its keys, lowercase, each one once, with `key` first
function burstKeys(note: BurstLike | null | undefined): string[] {
  const keys: string[] = [];
  for (const k of [note?.key, ...(Array.isArray(note?.keys) ? note.keys : [])]) {
    if (typeof k !== 'string' || k.length !== 1) continue;
    const lower = k.toLowerCase();
    if (!keys.includes(lower)) keys.push(lower);
  }
  return keys;
}

// Both sides read the count through here, so a malformed file plays the same everywhere
function burstCount(note: BurstLike | null | undefined): number {
  const n = Math.round(Number(note?.count));
  if (!Number.isFinite(n)) return MIN_COUNT;
  return Math.min(MAX_COUNT, Math.max(MIN_COUNT, n));
}

// The burst as stored, or null if it has no keys or no length
function normalizeBurst<T extends BurstLike>(note: T): Burst<T> | null {
  const keys = burstKeys(note);
  const start = Number(note?.startTime);
  const end = Number(note?.endTime);
  if (keys.length === 0 || !Number.isFinite(start) || !(end > start)) return null;
  return { ...note, key: keys[0], keys, startTime: start, endTime: end, count: burstCount(note) };
}

// Normalizes bursts and drops invalid ones, keeping the same notes array if there are none
function splitBursts<T extends BurstLike>(notes: T[] | null | undefined): { notes: T[]; bursts: Burst<T>[] } {
  const list = notes || [];
  if (!list.some(isBurst)) return { notes: list, bursts: [] };
  const bursts: Burst<T>[] = [];
  const rest: T[] = [];
  for (const note of list) {
    if (!isBurst(note)) rest.push(note);
    else {
      const burst = normalizeBurst(note);
      if (burst) bursts.push(burst);
    }
  }
  return { notes: rest, bursts };
}

// The notes without bursts, which is what the formulas see, since they only know taps and holds
const withoutBursts = <T extends BurstLike>(notes: T[]): T[] => (notes && notes.some(isBurst) ? notes.filter(n => !isBurst(n)) : notes);

export { MIN_COUNT as BURST_MIN_COUNT, MAX_COUNT as BURST_MAX_COUNT, burstCount, burstKeys, isBurst, normalizeBurst, splitBursts, withoutBursts };
