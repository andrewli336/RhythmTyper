import { describe, expect, it } from 'vitest';
import { createAttemptQueue, type SentAttempt } from './attemptQueue';
import type { AttemptReport } from '../systems/gameplay/attemptTracking';

describe('attemptQueue flag reports', () => {
  it('sends flags intact after the queued report is reloaded, then removes it', async () => {
    const stored = new Map<string, string>();
    const storage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
      removeItem: (key: string) => { stored.delete(key); },
    };
    const report: AttemptReport = {
      mapsetId: 'bm1',
      difficultyName: 'Normal',
      progressMs: 1500,
      rate: 1,
      outcome: 'retry',
      inputFlags: [{ kind: 'untrusted-keydown', count: 2, firstInputIndex: 1, keys: ['a', 'b'] }],
    };
    createAttemptQueue({
      storage, send: async () => undefined, getUid: () => 'user1', newId: () => 'queued-1',
      now: () => 1000, setTimer: () => 0, clearTimer: () => undefined,
    }).enqueue(report);
    expect(stored.has('pendingAttempts')).toBe(true);

    const sent: SentAttempt[] = [];
    const reloaded = createAttemptQueue({
      storage,
      send: async (attempts) => { sent.push(...attempts); },
      getUid: () => 'user1', newId: () => 'queued-2', now: () => 1000,
      setTimer: () => 0, clearTimer: () => undefined,
    });
    await reloaded.flush();

    expect(sent).toHaveLength(1);
    expect(sent[0].inputFlags).toEqual(report.inputFlags);
    expect(stored.has('pendingAttempts')).toBe(false);
  });
});
