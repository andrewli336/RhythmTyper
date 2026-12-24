// records untrusted keyboard events

import {
  MAX_FLAG_COUNT, MAX_FLAG_KEY_LENGTH, MAX_FLAG_KEYS,
  type CheatFlag, type CheatFlagKind,
} from '../../../../shared/inputFlags';

export interface KeyEventLike {
  isTrusted: boolean;
  type: string;
  key: string;
}

export class InputFlagTracker {
  // count an event object once when it is dispatched to several targets
  private readonly seenEvents = new WeakSet<object>();

  record(inputFlags: CheatFlag[], event: KeyEventLike, inputIndex: number): void {
    if (event.isTrusted) return;
    const kind: CheatFlagKind | null = event.type === 'keydown'
      ? 'untrusted-keydown'
      : event.type === 'keyup' ? 'untrusted-keyup' : null;
    if (!kind || this.seenEvents.has(event)) return;
    this.seenEvents.add(event);

    let flag = inputFlags.find((candidate) => candidate.kind === kind);
    if (!flag) {
      flag = { kind, count: 0, firstInputIndex: null, keys: [] };
      inputFlags.push(flag);
    }

    flag.count = Math.min(MAX_FLAG_COUNT, flag.count + 1);
    if (flag.firstInputIndex === null) {
      flag.firstInputIndex = Number.isFinite(inputIndex) ? Math.max(0, Math.floor(inputIndex)) : 0;
    }

    const key = event.key.toLowerCase().slice(0, MAX_FLAG_KEY_LENGTH);
    if (key && flag.keys.length < MAX_FLAG_KEYS && !flag.keys.includes(key)) {
      flag.keys.push(key);
    }
  }
}
