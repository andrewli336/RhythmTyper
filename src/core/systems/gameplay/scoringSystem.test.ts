import * as core from '../../../../shared/scoring/scoringCore';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { processKeyHit, processHoldRelease, createInitialScoringState, calculateAccuracy, type ScoringHold } from './scoringSystem';
import type { MapNote } from '../../../types/notes';

// A press 40ms late is a Perfect at OD 5 (±50ms) and a Good at OD 10 (±20ms / ±60ms)
const tap: MapNote = { type: 'tap', key: 'a', startTime: 1.0 };
const hold: MapNote = { type: 'hold', key: 'a', startTime: 0.5, endTime: 1.0 };

afterEach(() => vi.restoreAllMocks());

describe('shared judging takes OD as its only window input', () => {
  it('findHittableNote judges with the OD it is given', () => {
    expect(core.findHittableNote('a', 1.04, [tap], 10)!.judgment).toBe('good');
    expect(core.findHittableNote('a', 1.04, [tap], 5)!.judgment).toBe('perfect');
  });

  it('findEndableHoldNote judges with the OD it is given', () => {
    expect(core.findEndableHoldNote('a', 1.04, [{ note: hold }], 10)!.judgment).toBe('good');
  });

  it('the client wrappers pass OD through', () => {
    const hit = processKeyHit(createInitialScoringState(), 'a', 1.04, [tap], 10);
    expect(hit.hitResult!.judgment).toBe('good');
    const state = { ...createInitialScoringState(), activeHolds: [{ note: hold }] as ScoringHold[] };
    const rel = processHoldRelease(state, 'a', 1.04, 10);
    expect(rel.hitResult!.judgment).toBe('good');
  });

  it('a missing OD judges at OD 5 without logging', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(core.findHittableNote('a', 1.06, [tap], undefined)!.judgment).toBe('good');
    // 60ms is a Good for a press but a Perfect for a release (±75ms at OD 5)
    expect(core.findEndableHoldNote('a', 1.06, [{ note: hold }], NaN)!.judgment).toBe('perfect');
    expect(error).not.toHaveBeenCalled();
  });

  it('judges a hold end on windows 1.5x the press windows', () => {
    // At OD 5 the press windows are 50/100/150ms and the release ones 75/150/225ms
    const at = (ms: number) => core.findEndableHoldNote('a', 1.0 + ms / 1000, [{ note: hold }], 5);
    expect(at(74)!.judgment).toBe('perfect');
    expect(at(-74)!.judgment).toBe('perfect');
    expect(at(76)!.judgment).toBe('good');
    expect(at(149)!.judgment).toBe('good');
    expect(at(151)!.judgment).toBe('ok');
    expect(at(-224)).toMatchObject({ judgment: 'ok', earlyRelease: false });
    // Before the release window's OK edge, so it's an early release
    expect(at(-226)).toMatchObject({ judgment: 'miss', earlyRelease: true });
    // Presses keep their own windows
    expect(core.findHittableNote('a', 1.074, [tap], 5)!.judgment).toBe('good');
  });
});

// A Good is worth half a Perfect and an Ok a quarter, so changing this changes every board
describe('calculateAccuracy weights', () => {
  it('credits Perfect 100%, Good 50%, Ok 25%, Miss 0%', () => {
    expect(calculateAccuracy({ perfect: 1, good: 0, ok: 0, miss: 0 })).toBe(100);
    expect(calculateAccuracy({ perfect: 0, good: 1, ok: 0, miss: 0 })).toBe(50);
    expect(calculateAccuracy({ perfect: 0, good: 0, ok: 1, miss: 0 })).toBe(25);
    expect(calculateAccuracy({ perfect: 0, good: 0, ok: 0, miss: 1 })).toBe(0);
  });

  it('averages over every judgment', () => {
    // (90*100 + 8*50 + 2*25) / 100
    expect(calculateAccuracy({ perfect: 90, good: 8, ok: 2, miss: 0 })).toBeCloseTo(94.5, 10);
  });

  it('leaves catches all-or-nothing at their own weight', () => {
    // A caught note is worth a third of a tap
    expect(calculateAccuracy({ perfect: 0, good: 1, ok: 0, miss: 0, caught: 3 }))
      .toBeCloseTo((50 + 100) / 200 * 100, 10);
  });
});
