// The player's own offset for each map, in ms of song time, added to their audio offset
// Kept by mapsetId, since a mapset's difficulties share their audio

const STORAGE_KEY = 'mapOffsets';

const load = (): Map<string, number> => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    return new Map(Object.entries(saved).filter((entry): entry is [string, number] => Number.isFinite(entry[1])));
  } catch {
    return new Map();
  }
};

const offsets = load();
const listeners = new Set<() => void>();

export const getMapOffset = (mapsetId: string | null | undefined): number =>
  (mapsetId ? offsets.get(mapsetId) : undefined) ?? 0;

// A map set back to 0 is dropped, so only adjusted maps are stored
export const setMapOffset = (mapsetId: string, ms: number): void => {
  if (ms) offsets.set(mapsetId, ms);
  else offsets.delete(mapsetId);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(offsets)));
  } catch {
    // localStorage might be unavailable
  }
  listeners.forEach((listener) => listener());
};

export const subscribeMapOffsets = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// The change in ms a key press asks for: Shift - is -1, Shift + is 1, and anything else is 0
// Matched by character, so it follows the player's layout, and the numpad's keys work too
export const mapOffsetStep = ({ key, shiftKey }: Pick<KeyboardEvent, 'key' | 'shiftKey'>): number => {
  if (!shiftKey) return 0;
  if (key === '+') return 1;
  return key === '-' || key === '_' ? -1 : 0;
};
