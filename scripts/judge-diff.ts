// Judges thousands of generated plays with two judge bundles and reports any that differ,
// which should be none unless a judging change is meant to change results
//
//   node scripts/build-headless-replay.ts /tmp/before.cjs   # on the old code
//   node scripts/build-headless-replay.ts /tmp/after.cjs    # on the new code
//   node scripts/judge-diff.ts /tmp/before.cjs /tmp/after.cjs [--cases N] [--seed S]
//
// Compares the full judgment history and hit errors, with random OD, mods and timing
import { BURST_MAX_COUNT } from '../shared/bursts.ts';
import { createRequire } from 'node:module';
import path from 'node:path';

// The generated cases, in the file format (milliseconds) that the bundle converts
interface CaseNote {
  type: 'tap' | 'hold' | 'catch' | 'mine' | 'burst';
  key: string;
  // Bursts: every key in it (`key` is the first) and the presses it needs
  keys?: string[];
  count?: number;
  time?: number;
  startTime?: number;
  endTime?: number;
  block?: number;
  catchStart?: boolean;
  catchEnd?: boolean;
}
interface CaseSection {
  startTime: number;
  endTime: number;
  text: string;
}
interface CaseInput {
  type: 'keydown' | 'keyup';
  key: string;
  timestamp: number;
  actualChar: string;
}
interface Case {
  notes: CaseNote[];
  typingSections: CaseSection[];
  od: number;
  mods: string[];
  releaseOffset: number;
  frameMs: number | undefined;
  frameOffsetMs: number;
  inputs: CaseInput[];
}

// The parts of the judge bundle this calls, typed here because the bundles are built files
interface JudgeBundle {
  notesToSeconds(notes: CaseNote[]): unknown[];
  typingSectionsToSeconds(sections: CaseSection[]): unknown[];
  judgeReplay(options: {
    difficulty: object;
    inputs: CaseInput[];
    mods: string[];
    playbackRate: number;
    detail: boolean;
    releaseOffset: number;
    frameMs: number | undefined;
    frameOffsetMs: number;
  }): { judgments: Record<string, number> };
}

const require = createRequire(import.meta.url);
const [beforePath, afterPath] = process.argv.slice(2).filter((a) => !a.startsWith('--') && !/^\d+$/.test(a));
if (!beforePath || !afterPath) {
  console.error('usage: node scripts/judge-diff.ts BEFORE.cjs AFTER.cjs [--cases N] [--seed S]');
  process.exit(2);
}
const arg = (name: string, fallback: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
};
const CASES = arg('cases', 3000);
const SEED = arg('seed', 1);

const before = require(path.resolve(beforePath)) as JudgeBundle;
const after = require(path.resolve(afterPath)) as JudgeBundle;

// The mulberry32 random number generator
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = 'qwertyuiopasdfghjkl;zxcvbnm,./'.split('');
const WORDS = ['type', 'the', 'quick', 'rhythm', 'Keys', 'fast', 'x', 'hello world'];
const MOD_SETS: string[][] = [[], [], [], ['DT'], ['HT'], ['NC'], ['SD'], ['PF'], ['NF'], ['DT', 'SD'], ['HT', 'NF']];

function makeCase(r: () => number): Case {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const gauss = () => (r() + r() + r() + r() - 2) / 2; // Roughly a bell curve around 0
  const notes: CaseNote[] = [];
  const typingSections: CaseSection[] = [];
  let t = 500 + Math.floor(r() * 1500);
  const count = 20 + Math.floor(r() * 220);
  let blockId = 1;
  for (let i = 0; i < count; i++) {
    t += Math.floor(40 + r() * 600);
    if (r() < 0.04) {
      // A typing section
      const text = pick(WORDS) + (r() < 0.5 ? ' ' + pick(WORDS) : '');
      const len = 800 + Math.floor(r() * 3000);
      typingSections.push({ startTime: t, endTime: t + len, text });
      t += len + 200;
      continue;
    }
    if (r() < 0.03) {
      // A burst the way the editor writes one: lowercase keys, each once, with `key` first
      // Its count is the editor's default of a press per 1/4 beat, or a hand-set one
      const keys = [...new Set([pick(KEYS), pick(KEYS), pick(KEYS)])].slice(0, 1 + Math.floor(r() * 3));
      const len = 400 + Math.floor(r() * 2600);
      const bpm = 90 + r() * 110;
      const byBeat = Math.max(1, Math.round((len / 1000) * (bpm / 60) * 4));
      const count = Math.min(BURST_MAX_COUNT, r() < 0.7 ? byBeat : 1 + Math.floor(r() * 40));
      notes.push({ type: 'burst', key: keys[0], keys, startTime: t, endTime: t + len, count });
      // Mostly in a gap, but now and then the next notes start inside it
      t += r() < 0.25 ? Math.floor(len * r()) : len + 150;
      continue;
    }
    const roll = r();
    const key = r() < 0.04 ? ' ' : pick(KEYS);
    if (roll < 0.55) notes.push({ type: 'tap', key, time: t });
    else if (roll < 0.75) {
      const hold: CaseNote = { type: 'hold', key, startTime: t, endTime: t + 100 + Math.floor(r() * 1200) };
      if (r() < 0.15) hold.catchStart = true;
      if (r() < 0.15) hold.catchEnd = true;
      notes.push(hold);
    } else if (roll < 0.85) notes.push({ type: 'catch', key, time: t });
    else if (roll < 0.92) notes.push({ type: 'mine', key, time: t });
    else {
      // A block: two or three taps or holds at once on different keys
      const keys = [...new Set([pick(KEYS), pick(KEYS), pick(KEYS)])].slice(0, 2 + Math.floor(r() * 2));
      const asHold = r() < 0.3;
      const end = t + 150 + Math.floor(r() * 600);
      for (const k of keys) {
        notes.push(asHold
          ? { type: 'hold', key: k, startTime: t, endTime: end, block: blockId }
          : { type: 'tap', key: k, time: t, block: blockId });
      }
      blockId++;
    }
    // A chord every now and then
    if (r() < 0.08) notes.push({ type: 'tap', key: pick(KEYS), time: t });
  }

  const skill = r(); // 0 = mashing, 1 = accurate
  const errMs = 10 + (1 - skill) * 120;
  const inputs: CaseInput[] = [];
  for (const note of notes) {
    if (note.type === 'burst') {
      // Short of the count, on it, or past it, with a few presses before it opens
      const start = note.startTime!;
      const span = note.endTime! - start;
      const presses = Math.round(note.count! * (0.3 + r() * (0.5 + skill)));
      for (let i = 0; i < presses; i++) {
        const key = pick(note.keys!);
        const at = start - 60 + r() * (span + 120);
        inputs.push({ type: 'keydown', key, timestamp: at, actualChar: key });
        inputs.push({ type: 'keyup', key, timestamp: at + 15 + r() * 50, actualChar: key });
      }
      continue;
    }
    if (note.type === 'mine') {
      if (r() < 0.15) {
        const at = note.time! + gauss() * 80;
        inputs.push({ type: 'keydown', key: note.key, timestamp: at, actualChar: note.key });
        inputs.push({ type: 'keyup', key: note.key, timestamp: at + 40 + r() * 80, actualChar: note.key });
      }
      continue;
    }
    if (r() > 0.6 + skill * 0.38) continue; // skipped
    const start = (note.time ?? note.startTime)!;
    const at = start + gauss() * errMs;
    inputs.push({ type: 'keydown', key: note.key, timestamp: at, actualChar: note.key });
    let upAt: number;
    if (note.type === 'hold') {
      upAt = r() < 0.25 ? at + (note.endTime! - start) * r() : note.endTime! + gauss() * errMs * 1.5;
    } else {
      upAt = at + 30 + r() * 120;
    }
    inputs.push({ type: 'keyup', key: note.key, timestamp: Math.max(upAt, at - 30), actualChar: note.key });
  }
  // Random extra presses
  const strays = Math.floor(r() * count * 0.15);
  for (let i = 0; i < strays; i++) {
    const key = pick(KEYS);
    const at = r() * (t + 1000);
    inputs.push({ type: 'keydown', key, timestamp: at, actualChar: key });
    inputs.push({ type: 'keyup', key, timestamp: at + 20 + r() * 200, actualChar: key });
  }
  // Typing: each character, sometimes wrong and sometimes corrected
  for (const section of typingSections) {
    let at = section.startTime + (r() - 0.2) * 300;
    for (const ch of section.text) {
      at += 60 + r() * 180;
      if (r() < 0.1) {
        const wrong = pick(KEYS);
        inputs.push({ type: 'keydown', key: wrong, timestamp: at, actualChar: wrong });
        inputs.push({ type: 'keyup', key: wrong, timestamp: at + 30, actualChar: wrong });
        at += 80;
        if (r() < 0.7) {
          inputs.push({ type: 'keydown', key: 'backspace', timestamp: at, actualChar: 'Backspace' });
          inputs.push({ type: 'keyup', key: 'backspace', timestamp: at + 30, actualChar: 'Backspace' });
          at += 80;
        }
      }
      const key = ch === ' ' ? ' ' : ch.toLowerCase();
      inputs.push({ type: 'keydown', key, timestamp: at, actualChar: ch });
      inputs.push({ type: 'keyup', key, timestamp: at + 40, actualChar: ch });
    }
  }
  // Recorded timestamps are whole ms, and mostly in time order
  for (const input of inputs) input.timestamp = Math.round(input.timestamp);
  inputs.sort((a, b) => a.timestamp - b.timestamp);

  return {
    notes,
    typingSections,
    od: Math.round(r() * 100) / 10,
    mods: pick(MOD_SETS),
    releaseOffset: r() < 0.3 ? Math.floor(r() * 50) : 0,
    frameMs: r() < 0.3 ? pick([1000 / 60, 1000 / 144, 1000 / 240]) : undefined,
    frameOffsetMs: Math.floor(r() * 16),
    inputs,
  };
}

const SPEED: Partial<Record<string, number>> = { DT: 1.5, NC: 1.5, HT: 0.75 };
function judge(bundle: JudgeBundle, c: Case): object {
  const difficulty = {
    notes: bundle.notesToSeconds(c.notes),
    typingSections: bundle.typingSectionsToSeconds(c.typingSections),
    overallDifficulty: c.od,
    customKeysEnabled: true,
    numberRowEnabled: false,
    spacebarEnabled: true,
  };
  const rate = c.mods.reduce((r, m) => SPEED[m] ?? r, 1);
  try {
    return bundle.judgeReplay({
      difficulty, inputs: c.inputs, mods: c.mods, playbackRate: rate, detail: true,
      releaseOffset: c.releaseOffset, frameMs: c.frameMs, frameOffsetMs: c.frameOffsetMs,
    });
  } catch (error) {
    return { threw: String((error as Error | undefined)?.stack || error) };
  }
}

const r = rng(SEED);
let diffs = 0;
let judged = 0;
let threw = 0;
let bursts = 0;
const totals: Record<string, number> = {};
for (let i = 0; i < CASES; i++) {
  const c = makeCase(r);
  const a = JSON.stringify(judge(before, c));
  const b = JSON.stringify(judge(after, c));
  judged += c.notes.length;
  bursts += c.notes.filter((n) => n.type === 'burst').length;
  const parsed = JSON.parse(a) as { threw?: string; judgments: Record<string, number> };
  if (parsed.threw) threw++;
  else for (const [k, v] of Object.entries(parsed.judgments)) totals[k] = (totals[k] || 0) + v;
  if (a !== b) {
    diffs++;
    if (diffs <= 5) {
      console.log(`\ncase ${i} differs (od ${c.od}, mods ${c.mods.join('+') || 'none'}, release ${c.releaseOffset}, frame ${c.frameMs ?? 'decision'})`);
      const A = JSON.parse(a) as Record<string, unknown>; const B = JSON.parse(b) as Record<string, unknown>;
      for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
        if (JSON.stringify(A[k]) !== JSON.stringify(B[k])) {
          console.log(`  ${k}:\n    before ${JSON.stringify(A[k]).slice(0, 300)}\n    after  ${JSON.stringify(B[k]).slice(0, 300)}`);
        }
      }
    }
  }
}
console.log(`\n${CASES} plays (${judged} notes, ${bursts} of them bursts), seed ${SEED}: ${diffs} judged differently`);
// So a run that judges nothing, say because every play throws, can't quietly pass
console.log(`judgments: ${JSON.stringify(totals)}; ${threw} plays threw`);
if (threw) process.exit(1);
process.exit(diffs ? 1 : 0);
