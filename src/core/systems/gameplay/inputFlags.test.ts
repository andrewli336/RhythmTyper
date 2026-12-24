import { describe, expect, it } from 'vitest';
import { InputFlagTracker } from './inputFlags';
import { MAX_FLAG_COUNT, MAX_FLAG_KEYS, type CheatFlag } from '../../../../shared/inputFlags';

describe('InputFlagTracker', () => {
  it('ignores trusted events and unrelated event types', () => {
    const inputFlags: CheatFlag[] = [];
    const tracker = new InputFlagTracker();
    tracker.record(inputFlags, { isTrusted: true, type: 'keydown', key: 'a' }, 0);
    tracker.record(inputFlags, { isTrusted: false, type: 'mousedown', key: 'a' }, 0);
    expect(inputFlags).toEqual([]);
  });

  it('counts one event object once when it is dispatched to several targets', () => {
    const inputFlags: CheatFlag[] = [];
    const tracker = new InputFlagTracker();
    const event = { isTrusted: false, type: 'keydown', key: 'A' };
    tracker.record(inputFlags, event, 4);
    tracker.record(inputFlags, event, 5);
    tracker.record(inputFlags, event, 6);
    expect(inputFlags).toEqual([
      { kind: 'untrusted-keydown', count: 1, firstInputIndex: 4, keys: ['a'] },
    ]);
  });

  it('counts distinct untrusted events and keeps the first input index', () => {
    const inputFlags: CheatFlag[] = [];
    const tracker = new InputFlagTracker();
    tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: 'a' }, 7);
    tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: 'b' }, 2);
    expect(inputFlags[0]).toMatchObject({ count: 2, firstInputIndex: 7, keys: ['a', 'b'] });
  });

  it('keeps keydown and keyup flags separate', () => {
    const inputFlags: CheatFlag[] = [];
    const tracker = new InputFlagTracker();
    tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: 'a' }, 0);
    tracker.record(inputFlags, { isTrusted: false, type: 'keyup', key: 'a' }, 1);
    expect(inputFlags.map((flag) => flag.kind)).toEqual(['untrusted-keydown', 'untrusted-keyup']);
  });

  it('keeps unique lowercased keys up to the cap', () => {
    const inputFlags: CheatFlag[] = [];
    const tracker = new InputFlagTracker();
    for (let i = 0; i < MAX_FLAG_KEYS + 4; i++) {
      tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: `K${i}` }, 0);
    }
    tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: 'K0' }, 0);

    const flag = inputFlags[0];
    expect(flag.keys).toHaveLength(MAX_FLAG_KEYS);
    expect(flag.keys[0]).toBe('k0');
    expect(new Set(flag.keys).size).toBe(MAX_FLAG_KEYS);
    expect(flag.keys).not.toContain(`k${MAX_FLAG_KEYS}`);
  });

  it('caps the count at the shared maximum', () => {
    const inputFlags: CheatFlag[] = [
      { kind: 'untrusted-keydown', count: MAX_FLAG_COUNT, firstInputIndex: 0, keys: [] },
    ];
    const tracker = new InputFlagTracker();
    tracker.record(inputFlags, { isTrusted: false, type: 'keydown', key: 'a' }, 1);
    expect(inputFlags[0].count).toBe(MAX_FLAG_COUNT);
  });
});
