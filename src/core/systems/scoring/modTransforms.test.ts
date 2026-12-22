import * as SharedModTransforms from '../../../../shared/scoring/modTransforms';
import { describe, it, expect } from 'vitest';
import type { FileNote } from '../../../../shared/types';
import {
  transformOD, transformODWithRate,
  transformDuration, transformDurationWithRate,
  transformNotes, transformTypingSections,
} from '../../../../shared/scoring/modTransforms';

const { notesToSeconds, typingSectionsToSeconds } = SharedModTransforms;

describe('the unit boundary', () => {
  // The server gets ms and the client seconds, so merging the transforms is a 1000x star rating bug
  it('leaves client input alone — it is already seconds', () => {
    const notes = [{ startTime: 1, endTime: 3 }];
    expect(transformNotes(notes, [])).toEqual([{ startTime: 1, endTime: 3 }]);
  });

  it('converts server input first, as a separate named step', () => {
    const raw = [{ startTime: 1000, endTime: 3000 }];
    expect(transformNotes(notesToSeconds(raw as FileNote[]), [])).toEqual([{ startTime: 1, endTime: 3 }]);
  });

  it('does the same for typing sections', () => {
    const raw = [{ startTime: 4000, endTime: 5000 }];
    expect(transformTypingSections(typingSectionsToSeconds(raw), []))
      .toEqual([{ id: 'typing_0_4000_5000', startTime: 4, endTime: 5 }]);
  });

  it('drops a block that isn\'t a valid one, as the upload does in ms', () => {
    const raw = [{ type: 'tap', key: 'a', time: 1000, block: 1 }, { type: 'tap', key: 's', time: 2000, block: 1 }] as FileNote[];
    expect(notesToSeconds(raw).map(n => n.block)).toEqual([undefined, undefined]);
  });

  it('turns a file note\'s `time` into its `startTime`, keeping no second copy', () => {
    const [note] = notesToSeconds([{ time: 2000 } as FileNote]);
    expect(note.startTime).toBe(2);
    expect(note).not.toHaveProperty('time');
  });
});

describe('speed mods', () => {
  it('shortens note times and duration under DT', () => {
    expect(transformNotes([{ startTime: 3 }], ['DT'])[0].startTime).toBe(2);
    expect(transformDuration(60, ['DT'])).toBe(40);
  });

  it('lengthens them under HT', () => {
    expect(transformNotes([{ startTime: 3 }], ['HT'])[0].startTime).toBe(4);
    expect(transformDuration(60, ['HT'])).toBe(80);
  });

  it('is identity with no mods', () => {
    expect(transformDuration(60, [])).toBe(60);
    expect(transformOD(7, [])).toBe(7);
  });
});

describe('OD', () => {
  it('agrees between the mods path and the equivalent rate', () => {
    // The mods path and the rate path must agree on one formula
    for (const od of [0, 2, 5, 7, 8, 10, 11]) {
      expect(transformODWithRate(od, 1.5)).toBeCloseTo(transformOD(od, ['DT']), 10);
      expect(transformODWithRate(od, 0.75)).toBeCloseTo(transformOD(od, ['HT']), 10);
    }
  });

  it('interpolates between 1.0 and the canonical rate', () => {
    // The endpoint must stay unclamped, or at OD 2 and rate 0.875 it gives 1.0 instead of ~0.11
    expect(transformODWithRate(2, 0.875)).toBeCloseTo(0.1105, 3);
  });

  it('clamps the result to this pipeline historical [0, 11]', () => {
    expect(transformODWithRate(11, 1.5)).toBe(11);
    expect(transformODWithRate(0, 0.75)).toBe(0);
    expect(transformOD(20, [])).toBe(11);
    expect(transformOD(-5, [])).toBe(0);
  });

  it('is identity at rate 1', () => {
    expect(transformODWithRate(6.5, 1.0)).toBe(6.5);
    expect(transformDurationWithRate(60, 1.0)).toBe(60);
  });
});
