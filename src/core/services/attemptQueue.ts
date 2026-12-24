// Unfinished attempts waiting to be reported
// They're sent in batches, so a run of retries costs one request
// They're kept in storage, so a closed tab's attempts get sent at the next play
// Storage, the sender, the player, the clock and the timer are passed in, so tests can fake them

import type { AttemptReport } from '../systems/gameplay/attemptTracking';

// One attempt as it's sent, where the server ignores an id it's already seen
export type SentAttempt = AttemptReport & { id: string };

type QueuedAttempt = SentAttempt & { uid: string; at: number };

// A browser timer id is a number, and a Node one is an object
type Timer = ReturnType<typeof setTimeout> | number;

interface AttemptQueueDeps {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  send: (attempts: SentAttempt[]) => Promise<unknown>;
  getUid: () => string | null;
  newId: () => string;
  now?: () => number;
  setTimer?: (callback: () => void, delay: number) => Timer;
  clearTimer?: (timer: Timer) => void;
}

export interface AttemptQueue {
  enqueue(report: AttemptReport | null | undefined, options?: { sendNow?: boolean }): void;
  flush(): Promise<void>;
}

const STORAGE_KEY = 'pendingAttempts';
// The first attempt queued waits this long for others to join it
const FLUSH_DELAY_MS = 2 * 60 * 1000;
// ...unless this many are already waiting
const FLUSH_AT = 50;
// After a failed send
const RETRY_DELAY_MS = 5 * 60 * 1000;
// Older than this gets dropped unsent (a week of being signed out)
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// The server's batch limit
const BATCH = 100;

export function createAttemptQueue({
  storage, send, getUid, newId, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
}: AttemptQueueDeps): AttemptQueue {
  let timer: Timer | null = null;
  let flushing: Promise<void> | null = null;
  // A flush asked for during one runs again after it, so a newly queued attempt doesn't wait
  let flushAgain = false;

  const read = (): QueuedAttempt[] => {
    try {
      const list: unknown = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(list) ? list as QueuedAttempt[] : [];
    } catch {
      return [];
    }
  };
  const write = (list: QueuedAttempt[]): void => {
    try {
      if (list.length) storage.setItem(STORAGE_KEY, JSON.stringify(list));
      else storage.removeItem(STORAGE_KEY);
    } catch {
      // Storage is full or blocked, which loses a few seconds of playtime and nothing else
    }
  };

  const schedule = (delay: number): void => {
    if (timer !== null) return;
    timer = setTimer(() => { timer = null; void flush(); }, delay);
  };

  // Queues one report from endAttempt, or drops it when signed out
  // `sendNow` sends straight away instead of waiting for a batch
  function enqueue(report: AttemptReport | null | undefined, { sendNow = false }: { sendNow?: boolean } = {}): void {
    const uid = getUid();
    if (!uid || !report) return;
    const list = read();
    list.push({ ...report, id: newId(), uid, at: now() });
    write(list);
    const mine = list.filter(a => a.uid === uid).length;
    if (sendNow || mine >= FLUSH_AT) {
      void flush();
    } else {
      schedule(FLUSH_DELAY_MS);
    }
  }

  // Sends the signed-in player's attempts, while another player's stay queued
  // They're removed once the server answers, whatever it added, since it drops bad ones
  // and ignores ids it's already seen
  function flush(): Promise<void> {
    if (flushing) {
      flushAgain = true;
      return flushing;
    }
    if (timer !== null) { clearTimer(timer); timer = null; }
    flushing = (async () => {
      const uid = getUid();
      const fresh = read().filter(a => now() - a.at < MAX_AGE_MS);
      write(fresh);
      if (!uid) return;
      const batch = fresh.filter(a => a.uid === uid).slice(0, BATCH);
      if (!batch.length) return;
      try {
        await send(batch.map(({ id, mapsetId, difficultyName, progressMs, rate, outcome, inputFlags }) =>
          ({ id, mapsetId, difficultyName, progressMs, rate, outcome, ...(inputFlags && { inputFlags }) })));
      } catch {
        schedule(RETRY_DELAY_MS);
        return;
      }
      const sent = new Set(batch.map(a => a.id));
      const left = read().filter(a => !sent.has(a.id));
      write(left);
      if (left.some(a => a.uid === uid)) schedule(FLUSH_DELAY_MS);
    })().finally(() => {
      flushing = null;
      if (flushAgain) {
        flushAgain = false;
        void flush();
      }
    });
    return flushing;
  }

  return { enqueue, flush };
}
