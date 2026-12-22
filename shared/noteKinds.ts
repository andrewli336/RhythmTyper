// What each note `type` does, in one table both sides read, so a new kind is one row
//
// An unknown type isn't a note: never default it to a tap, or one side expects a
// judgment the other doesn't and every play on the map is refused

// judgments: how many judgments one note of this kind is worth
//   Pressing a mine adds a miss on top, see blocks.mineCount
// point:     happens at one moment, `time`, instead of spanning a start and an end
// hitsound:  plays one when judged, and on-time hitsounds schedule it
// custom:    a difficulty that uses it is "custom", so it can't be ranked
// chord:     makes a chord with other notes at the same time, drawn in the chord colour
import * as blocks from './blocks';
import { burstKeys, isBurst } from './bursts';
import { NUMBER_ROW_KEY_SET } from './keys';
import type { NoteType } from './types';

interface NoteKind {
  readonly judgments: number;
  readonly point: boolean;
  readonly hitsound: boolean;
  readonly custom: boolean;
  readonly chord: boolean;
}

// Any object, since an unknown type isn't a note
interface KindNote {
  type?: string;
  key?: unknown;
  keys?: unknown;
  block?: unknown;
  catchStart?: unknown;
  catchEnd?: unknown;
}

const NOTE_KINDS: Readonly<Record<NoteType, NoteKind>> = Object.freeze({
  tap: Object.freeze({ judgments: 1, point: true, hitsound: true, custom: false, chord: true }),
  catch: Object.freeze({ judgments: 1, point: true, hitsound: true, custom: true, chord: true }),
  mine: Object.freeze({ judgments: 0, point: true, hitsound: false, custom: true, chord: false }),
  hold: Object.freeze({ judgments: 2, point: false, hitsound: true, custom: false, chord: true }),
  // Press any of its keys `count` times before it ends, see shared/bursts.ts
  burst: Object.freeze({ judgments: 1, point: false, hitsound: false, custom: true, chord: false }),
});

const isKnownType = (type: unknown): type is NoteType => Object.prototype.hasOwnProperty.call(NOTE_KINDS, type as PropertyKey);
const kindOf = (note: KindNote | null | undefined): NoteKind | null => (note && isKnownType(note.type)
  ? NOTE_KINDS[note.type] : null);
const isPointNote = (note: KindNote | null | undefined): boolean => !!kindOf(note)?.point;
// Plays the one-shot hitsound, unlike a hold's start, loop and end
const hasTapHitsound = (note: KindNote | null | undefined): boolean => !!kindOf(note)?.hitsound && !!kindOf(note)?.point;

// The judgments a play should have, which the client, the formulas and the submit check
// all use
function countJudgments(notes: readonly (KindNote & blocks.BlockNote)[] | null | undefined, typingSections: readonly unknown[] | null | undefined): number {
  let total = 0;
  for (const note of blocks.countedNotes([...(notes || [])])) total += kindOf(note)?.judgments ?? 0;
  return total + (Array.isArray(typingSections) ? typingSections.length : 0);
}

// `custom` is the ranking rule, and the number row is allowed in ranked
// `customKeys` is the editor's switch, which does cover the number row
export interface CustomFeatures {
  numberRow: boolean;
  spacebar: boolean;
  catchNotes: boolean;
  blockNotes: boolean;
  mineNotes: boolean;
  burstNotes: boolean;
  custom: boolean;
  customKeys: boolean;
}

function customFeatures(notes: unknown): CustomFeatures {
  const list: KindNote[] = Array.isArray(notes) ? notes.filter((n): n is KindNote => !!n && typeof n === 'object') : [];
  // A burst is on all of its keys
  const keysOf = (n: KindNote): string[] => (isBurst(n) ? burstKeys(n) : [String(n.key)]);
  const base = {
    numberRow: list.some(n => keysOf(n).some(k => NUMBER_ROW_KEY_SET.has(k))),
    spacebar: list.some(n => keysOf(n).includes(' ')),
    catchNotes: list.some(n => n.type === 'catch' || (n.type === 'hold' && (n.catchStart || n.catchEnd))),
    blockNotes: list.some(n => n.block !== undefined),
    mineNotes: list.some(n => n.type === 'mine'),
    burstNotes: list.some(isBurst),
  };
  const custom = base.spacebar || base.blockNotes
    || list.some(n => kindOf(n)?.custom || (n.type === 'hold' && (n.catchStart || n.catchEnd)));
  return { ...base, custom, customKeys: custom || base.numberRow };
}

export { countJudgments, customFeatures, hasTapHitsound, isKnownType, isPointNote, kindOf };
