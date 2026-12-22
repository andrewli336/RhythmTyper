import { describe, it, expect } from 'vitest';
import type { Judgments } from '../../../../shared/types';
import { calculateGrade, isGradeBetter, GRADE_ORDER } from '../../../../shared/scoring/grades';

// calculateGrade only reads `miss`, but callers pass in the full counts
const counts = (judgments: Judgments): Judgments => judgments;

describe('calculateGrade', () => {
  it('asks only for accuracy and a clean play at S', () => {
    // The perfect ratio is NOT part of it, per the client's rule
    const lowPerfectRatio = { perfect: 10, good: 90, ok: 0, miss: 0 };
    expect(calculateGrade(96, lowPerfectRatio)).toBe('S');
    expect(calculateGrade(95, lowPerfectRatio)).toBe('S');
    expect(calculateGrade(94.9, lowPerfectRatio)).toBe('A');
  });

  it('gives SS only for 100% with no misses', () => {
    expect(calculateGrade(100, counts({ perfect: 100, good: 0, ok: 0, miss: 0 }))).toBe('SS');
    expect(calculateGrade(100, counts({ perfect: 99, good: 0, ok: 0, miss: 1 }))).toBe('A');
  });

  it('drops an S to an A as soon as there is a miss', () => {
    expect(calculateGrade(96, counts({ perfect: 99, good: 0, ok: 0, miss: 1 }))).toBe('A');
  });

  it('walks the accuracy thresholds below S', () => {
    const counts = { perfect: 0, good: 100, ok: 0, miss: 5 };
    expect(calculateGrade(94, counts)).toBe('A');
    expect(calculateGrade(85, counts)).toBe('B');
    expect(calculateGrade(75, counts)).toBe('C');
    expect(calculateGrade(65, counts)).toBe('D');
    expect(calculateGrade(59, counts)).toBe('F');
  });

  it('rounds to two places, so what is displayed is what is graded', () => {
    // 94.999 shows up as "95.00%", so it has to grade as 95
    const clean = { perfect: 100, good: 0, ok: 0, miss: 0 };
    expect(calculateGrade(94.999, clean)).toBe('S');
    expect(calculateGrade(94.994, clean)).toBe('A');
    expect(calculateGrade(99.999, clean)).toBe('SS');
  });

  it('falls back to accuracy alone when a score recorded no judgments', () => {
    // No counts at all, so only the thresholds apply (`undefined === 0` is false)
    expect(calculateGrade(100)).toBe('SS');
    expect(calculateGrade(96)).toBe('S');
    expect(calculateGrade(91, null)).toBe('A');
  });

  it('does not let a catch miss break an SS, which is what the server stores', () => {
    expect(calculateGrade(100, counts({ perfect: 100, good: 0, ok: 0, miss: 0, catch_miss: 3 }))).toBe('SS');
  });
});

describe('isGradeBetter', () => {
  it('orders the ladder and treats no previous grade as beatable', () => {
    expect(isGradeBetter('SS', 'S')).toBe(true);
    expect(isGradeBetter('A', 'S')).toBe(false);
    expect(isGradeBetter('F', null)).toBe(true);
    expect(isGradeBetter('A', 'A')).toBe(false);
  });

  it('exports the ladder best-first', () => {
    expect(GRADE_ORDER).toEqual(['SS', 'S', 'A', 'B', 'C', 'D', 'F']);
  });
});
