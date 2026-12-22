import { describe, it, expect, beforeAll } from 'vitest';
import { installSettingsStorage } from '../../../test/storage';
import type { MapNote, MapTypingSection } from '../../../types/notes';
import type { RecordedInput } from '../gameplay/inputHandlers';

// The judge never touches an audio manager, so there's nothing to mock

beforeAll(() => { installSettingsStorage(); });

const { judgeReplay } = await import('./headlessReplay');
const { calculateHitWindows } = await import('../../../../shared/scoring/odCalculations');

const OD = 5;
const windows = calculateHitWindows(OD); // In ms

const tap = (key: string, t: number): MapNote => ({ type: 'tap', key, startTime: t });
const hold = (key: string, startTime: number, endTime: number): MapNote => ({ type: 'hold', key, startTime, endTime });
const down = (key: string, ms: number, actualChar = key): RecordedInput => ({ type: 'keydown', key, timestamp: ms, actualChar });
const up = (key: string, ms: number): RecordedInput => ({ type: 'keyup', key, timestamp: ms, actualChar: key });
const press = (key: string, ms: number) => [down(key, ms), up(key, ms + 60)];

const difficultyOf = (notes: MapNote[], typingSections: MapTypingSection[] = []) => ({ notes, typingSections, overallDifficulty: OD });
const judge = (notes: MapNote[], inputs: RecordedInput[], opts: { typingSections?: MapTypingSection[]; mods?: string[] } = {}) =>
  judgeReplay({ difficulty: difficultyOf(notes, opts.typingSections), inputs, mods: opts.mods });

describe('judgeReplay', () => {
  const NOTES = [tap('a', 1), tap('s', 2), tap('d', 3)];

  it('judges on-time presses perfect, with the combo', () => {
    const r = judge(NOTES, [...press('a', 1000), ...press('s', 2000), ...press('d', 3000)]);
    expect(r.judgments).toMatchObject({ perfect: 3, good: 0, ok: 0, miss: 0 });
    expect(r.maxCombo).toBe(3);
    expect(r.everFailed).toBe(false);
  });

  it('misses every note when nothing is pressed', () => {
    const r = judge([...NOTES, hold('f', 4, 5)], []);
    expect(r.judgments.miss).toBe(5); // Three taps, then a hold's start and its end
    expect(r.maxCombo).toBe(0);
  });

  it('ignores a re-press inside a hold let go early but judged OK', () => {
    // 200ms early is an OK in the 1.5x release window, and the re-press 350ms before the tap
    // would early-miss it if counted as fresh
    const r = judge([hold('f', 1, 2), tap('f', 2.25)],
      [down('f', 1000), up('f', 1800), down('f', 1900), up('f', 1950), ...press('f', 2250)]);
    expect(r.judgments).toMatchObject({ perfect: 2, ok: 1, miss: 0 });
    expect(r.maxCombo).toBe(3);
  });

  it('still hits the next note with a press inside an early-ended hold', () => {
    const r = judge([hold('f', 1, 2), tap('f', 2.05)],
      [down('f', 1000), up('f', 1800), down('f', 1990), up('f', 2040)]);
    expect(r.judgments.miss).toBe(0);
    expect(r.maxCombo).toBe(3);
  });

  it('grades by the window an offset lands in', () => {
    const goodMs = (windows.great + windows.good) / 2;
    const okMs = (windows.good + windows.ok) / 2;
    const r = judge(NOTES, [...press('a', 1000 + goodMs), ...press('s', 2000 - okMs), ...press('d', 3000)]);
    expect(r.judgments).toMatchObject({ perfect: 1, good: 1, ok: 1, miss: 0 });
  });

  it('misses a note pressed after its window, then judges the next', () => {
    const late = 1000 + windows.ok + 50;
    const r = judge(NOTES, [...press('a', late), ...press('s', 2000), ...press('d', 3000)]);
    expect(r.judgments).toMatchObject({ perfect: 2, miss: 1 });
    expect(r.maxCombo).toBe(2);
  });

  it('judges a hold at its start and its end', () => {
    const held = judge([hold('f', 1, 2)], [down('f', 1000), up('f', 2000)]);
    expect(held.judgments).toMatchObject({ perfect: 2, miss: 0 });

    const dropped = judge([hold('f', 1, 2)], [down('f', 1000), up('f', 1300)]);
    expect(dropped.judgments.perfect).toBe(1);
    expect(dropped.judgments.miss).toBe(1);
  });

  it('judges a typing section on what was typed, and keystrokes in it are not note presses', () => {
    const section = { id: 'typing_0', startTime: 1, endTime: 3, text: 'as' };
    const typed = judge([tap('a', 4)], [...press('a', 1500), ...press('s', 1700), ...press('a', 4000)],
      { typingSections: [section] });
    expect(typed.judgments).toMatchObject({ perfect: 2, miss: 0 });

    const untyped = judge([tap('a', 4)], [...press('a', 4000)], { typingSections: [section] });
    expect(untyped.judgments).toMatchObject({ perfect: 1, miss: 1 });
  });

  it('types a section opened while free typing was on', () => {
    // A section opening ends free typing without a drawn frame, which the re-judge never has
    const section = { id: 'typing_0', startTime: 1, endTime: 3, text: 'as' };
    const toggle = { type: 'freeType', key: 'toggle', timestamp: 500 } as RecordedInput;
    const r = judge([], [toggle, ...press('x', 700), ...press('a', 1500), ...press('s', 1700)],
      { typingSections: [section] });
    expect(r.judgments).toMatchObject({ perfect: 1, miss: 0 });
  });

  it('catches a catch note when its key is held as it arrives', () => {
    const notes: MapNote[] = [{ type: 'catch', key: 'j', startTime: 1 }];
    expect(judge(notes, [down('j', 900), up('j', 1100)]).judgments).toMatchObject({ caught: 1, catch_miss: 0 });
    expect(judge(notes, []).judgments).toMatchObject({ caught: 0, catch_miss: 1 });
  });

  it('records a Sudden Death fail on the first miss', () => {
    expect(judge(NOTES, [...press('s', 2000), ...press('d', 3000)], { mods: ['SD'] }).everFailed).toBe(true);
    expect(judge(NOTES, [...press('s', 2000), ...press('d', 3000)]).everFailed).toBe(false);
  });

  it('ignores an input with no usable time', () => {
    const r = judge(NOTES, [down('a', NaN), ...press('a', 1000), ...press('s', 2000), ...press('d', 3000)]);
    expect(r.judgments.perfect).toBe(3);
  });

  it('judges inputs in stored order, each at its own time', () => {
    // b's release is stamped before a's press but arrived after, so it's judged after, as live
    const notes = [hold('b', 0.5, 1.0), tap('a', 1.0)];
    const inputs = [down('b', 500), down('a', 1000), up('b', 995), up('a', 1060)];
    const r = judgeReplay({ difficulty: difficultyOf(notes), inputs, detail: true });
    expect(r.judgments).toMatchObject({ perfect: 3, miss: 0 });
    expect(r.judgmentHistory!.map((j) => `${j.key}@${j.time}`)).toEqual(['b@0.5', 'a@1', 'b@1']);
  });

  it('plays a release when it arrived, the stored release offset after its stamp', () => {
    // a misses at 0.95s, and b's release stamped 0.94s arrived at 0.99s (50ms offset), after it
    const notes = [hold('b', 0.5, 1.0), tap('a', 0.8)];
    const inputs = [down('b', 500), up('b', 940)];
    const order = (releaseOffset: number) => judgeReplay({ difficulty: difficultyOf(notes), inputs, releaseOffset, detail: true })
      .judgmentHistory!.map((j) => `${j.key}:${j.judgment}`);
    // (b's end is 60ms early, which is a Perfect on the 1.5x release windows)
    expect(order(50)).toEqual(['b:perfect', 'a:miss', 'b:perfect']);
    expect(order(0)).toEqual(['b:perfect', 'b:perfect', 'a:miss']);
  });

  it('settles misses at a short tap\'s real keyup, not the lag after its press', () => {
    // The release stamped 980 (before its press) arrived at 1030, so the 1035 press hits a before
    // its 1040 close; stamping it at the press would arrive at 1050 and miss a first
    const notes = [tap('b', 1.0), tap('a', 0.89)];
    const run = (releaseStamp: number) => judgeReplay({
      difficulty: difficultyOf(notes), releaseOffset: 50, detail: true,
      inputs: [down('b', 1000), up('b', releaseStamp), down('a', 1035), up('a', 1100)],
    }).judgmentHistory!.map((j) => `${j.key}:${j.judgment}`);
    expect(run(980)).toEqual(['b:perfect', 'a:ok']);
    expect(run(1000)).toEqual(['b:perfect', 'a:miss']);
  });

  it('judges a hold released before its own press as released at the press', () => {
    // A release stamped 980 before its 1000 press judges at 1000 (Perfect), not 980 (Good)
    const r = judgeReplay({
      difficulty: difficultyOf([hold('b', 1.0, 1.04)]), releaseOffset: 50, detail: true,
      inputs: [down('b', 1000), up('b', 980)],
    });
    expect(r.judgments).toMatchObject({ perfect: 2, good: 0, miss: 0 });
  });

  it('rounds the release offset to whole ms at the play\'s rate, as the play did', () => {
    // Under HT the 37.5ms lag rounds to 38, so b's release arrives at 1.147s, after a's window
    // closed at 1.1467s (unrounded it would be before)
    const notes = [hold('b', 0.5, 1.0), tap('a', 0.9967)];
    const inputs = [down('b', 500), up('b', 1109)];
    const r = judgeReplay({ difficulty: difficultyOf(notes), inputs, releaseOffset: 50, playbackRate: 0.75, detail: true });
    expect(r.judgmentHistory!.map((j) => `${j.key}:${j.judgment}`)).toEqual(['b:perfect', 'a:miss', 'b:good']);
  });

  it('applies the speed mods’ score multiplier', () => {
    const inputs = [...press('a', 1000), ...press('s', 2000), ...press('d', 3000)];
    const plain = judge(NOTES, inputs);
    const dt = judge(NOTES, inputs, { mods: ['DT'] });
    expect(dt.judgments).toEqual(plain.judgments);
    expect(dt.score).toBeGreaterThan(plain.score);
  });
});

// Misses settle per frame but presses on arrival, so a press must see the misses due at its time
describe('judging does not depend on the frame rate', () => {
  const FRAME_MS = 1000 / 60;
  const both = (notes: MapNote[], inputs: RecordedInput[], typingSections: MapTypingSection[] = []) => [
    judgeReplay({ difficulty: difficultyOf(notes, typingSections), inputs }),
    judgeReplay({ difficulty: difficultyOf(notes, typingSections), inputs, frameMs: FRAME_MS }),
  ];

  it('recovers a hold pressed just after its start window closed', () => {
    // The window closes at 1.158s between frames, so a 1.160 press misses the start and picks up
    // the hold, whose end is still judged
    const start = 1.008;
    const late = start * 1000 + windows.ok + 2;
    for (const r of both([hold('f', start, 2)], [down('f', late), up('f', 2000)])) {
      expect(r.judgments).toMatchObject({ perfect: 1, miss: 1 });
    }
  });

  // A press marks its key held only after it's judged, so misses settled then see the key as before
  it('misses an unheld catch pressed just past its window, between frames', () => {
    const at = 1.008;
    const late = at * 1000 + windows.ok + 1;
    for (const r of both([{ type: 'catch', key: 'j', startTime: at }], [down('j', late), up('j', late + 100)])) {
      expect(r.judgments).toMatchObject({ caught: 0, catch_miss: 1 });
    }
  });

  // A section opens at the keystroke's time, not the next frame's
  it('types a key pressed just after its section opened, between frames', () => {
    const section = { id: 'typing_0', startTime: 1.001, endTime: 3, text: 'as' };
    for (const r of both([tap('a', 4)], [...press('a', 1003), ...press('s', 1200), ...press('a', 4000)], [section])) {
      expect(r.judgments).toMatchObject({ perfect: 2, miss: 0 });
    }
  });

  // ...but a keystroke exactly on the start comes before that frame, so it isn't typed into the section
  it('does not type a key pressed on the section\'s exact start', () => {
    const section = { id: 'typing_0', startTime: 1.003, endTime: 3, text: 'as' };
    for (const r of both([tap('a', 4)], [...press('a', 1003), ...press('s', 1200), ...press('a', 4000)], [section])) {
      expect(r.judgments.perfect).toBe(1);
    }
  });

  // At any frame phase, a key on a section's start is never typed and one a ms later always is
  it('types a key at a section\'s start the same at every frame phase', () => {
    const section = { id: 'typing_0', startTime: 1.003, endTime: 3, text: 'as' };
    for (let phase = 0; phase < FRAME_MS; phase += 0.1) {
      for (const [at, perfect] of [[1003, 1], [1004, 2]]) {
        const r = judgeReplay({
          difficulty: difficultyOf([tap('a', 4)], [section]),
          inputs: [...press('a', at), ...press('s', 1200), ...press('a', 4000)],
          frameMs: FRAME_MS, frameOffsetMs: phase,
        });
        expect(r.judgments.perfect).toBe(perfect);
      }
    }
  });

  // A release's key was down until the release, so a catch or mine since the last frame sees it held
  it('catches a catch held across its time and let go before the next frame', () => {
    // Pressed early, catch at 1.004, released at 1.010, so usually only the release sees it held
    const early = 1004 - windows.ok - 20;
    for (let phase = 0; phase < FRAME_MS; phase += 1) {
      const r = judgeReplay({
        difficulty: difficultyOf([{ type: 'catch', key: 'j', startTime: 1.004 }]),
        inputs: [down('j', early), up('j', 1010)], frameMs: FRAME_MS, frameOffsetMs: phase,
      });
      expect(r.judgments).toMatchObject({ caught: 1, catch_miss: 0 });
    }
  });

  it('sets off a mine held across its time and let go before the next frame', () => {
    const early = 1004 - windows.ok - 20;
    for (let phase = 0; phase < FRAME_MS; phase += 1) {
      const r = judgeReplay({
        difficulty: difficultyOf([tap('k', 2), { type: 'mine', key: 'j', startTime: 1.004 }]),
        inputs: [down('j', early), up('j', 1010), ...press('k', 2000)], frameMs: FRAME_MS, frameOffsetMs: phase,
      });
      expect(r.judgments).toMatchObject({ perfect: 1, miss: 1 });
    }
  });

  it('catches a catch with its press inside the window, alongside a later tap', () => {
    const notes: MapNote[] = [{ type: 'catch', key: 'j', startTime: 1.008 }, tap('k', 1.2)];
    for (const r of both(notes, [down('j', 1030), up('j', 1130), ...press('k', 1200)])) {
      expect(r.judgments).toMatchObject({ caught: 1, catch_miss: 0, perfect: 1, miss: 0 });
    }
  });
});
