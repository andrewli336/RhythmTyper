// Who counts as online, for both the TopBar and the hourly cron job
// The RTDB never expires entries itself, so readers skip old ones and the cron deletes them

// Comfortably above the writer's 4-minute heartbeat
const PRESENCE_STALE_MS = 10 * 60 * 1000;

// uid -> entry, with the entries' shape untrusted
type Presence = Record<string, unknown>;

const lastSeenOf = (entry: unknown): number | null => {
  if (!entry || typeof entry !== 'object') return null;
  const { lastSeen } = entry as { lastSeen?: unknown };
  return typeof lastSeen === 'number' ? lastSeen : null;
};

function isFreshPresence(entry: unknown, nowMs: number): boolean {
  const lastSeen = lastSeenOf(entry);
  return lastSeen !== null && nowMs - lastSeen < PRESENCE_STALE_MS;
}

const PRESENCE_ABANDONED_MS = 60 * 60 * 1000;

function freshPresenceEntries(presence: unknown, nowMs: number): [string, unknown][] {
  if (!presence || typeof presence !== 'object') return [];
  return Object.entries(presence as Presence).filter(([, entry]) => isFreshPresence(entry, nowMs));
}

// An entry without a numeric lastSeen counts as abandoned too
function isAbandonedPresence(entry: unknown, nowMs: number): boolean {
  const lastSeen = lastSeenOf(entry);
  return lastSeen === null || nowMs - lastSeen >= PRESENCE_ABANDONED_MS;
}

function abandonedPresenceUids(presence: unknown, nowMs: number): string[] {
  if (!presence || typeof presence !== 'object') return [];
  return Object.keys(presence).filter((uid) => isAbandonedPresence((presence as Presence)[uid], nowMs));
}

export { abandonedPresenceUids, freshPresenceEntries, isAbandonedPresence };
