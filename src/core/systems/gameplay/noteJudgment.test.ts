import { describe, it, expect, vi, beforeAll } from 'vitest';
import { installSettingsStorage } from '../../../test/storage';
import type { MapNote } from '../../../types/notes';
import type { EngineRef } from './engineState';
import type { JudgmentFx } from './judgmentFx';
import type { KeyDownJudgment, KeyUpJudgment } from './noteJudgment';
import type { ModsManager as ModsManagerType } from '../mods/modsSystem';
import type { NoteWithMetadata } from './noteStatus';
import type { PausedRelease } from './inputKeys';

// Judging asks `fx` for sound, so there's no audio manager to mock

beforeAll(() => { installSettingsStorage(); });

const { judgeKeyDown, judgeKeyUp, applyKeyDown, applyKeyUp } = await import('./noteJudgment');
const { flushPausedReleases, releaseHandlers } = await import('./inputKeys');
const { NoteStateManager } = await import('./NoteStateManager');
const { createInitialScoringState } = await import('./scoringSystem');
const { ModsManager } = await import('../mods/modsSystem');
const { calculateHitWindows } = await import('../../../../shared/scoring/odCalculations');
const { calculateHoldNoteApproach, calculateTapNoteApproach } = await import('../../rendering/noteApproach');

const OD = 5;
const okWindow = calculateHitWindows(OD).ok / 1000;

const fx = () => ({
  addJudgmentPopup: vi.fn(),
  addHitEffect: vi.fn(),
  addGlowHitEffect: vi.fn(),
  playNoteHitsound: vi.fn(),
  setLastHitTiming: vi.fn(),
  startHoldLoop: vi.fn(),
  stopHoldLoop: vi.fn(),
  stopAllHoldLoops: vi.fn(),
  comboBreak: vi.fn(),
  typingSound: vi.fn(),
}) as unknown as JudgmentFx & Record<'addJudgmentPopup' | 'setLastHitTiming', ReturnType<typeof vi.fn>>;

// Lets a test read any variant's fields without narrowing it first
type Seen = { judgment?: string; timeDiff?: number; note?: MapNote };
type ApplyOpts = { modsManager: ModsManagerType; replay?: boolean };

const makeEngine = (notes: MapNote[], health = 50) => {
  const noteManager = new NoteStateManager();
  noteManager.initialize(notes);
  return {
    current: {
      state: { health, everFailed: false, noteManager, scoringState: createInitialScoringState() },
      flags: { failPending: false },
    },
  } as unknown as EngineRef;
};

const mods = (...active: string[]) => {
  const m = new ModsManager();
  active.forEach(id => m.activeMods.add(id));
  return m;
};

// Feeds in one input the way useNoteInput and replayHandlers do
const down = (engineRef: EngineRef, key: string, t: number, opts: ApplyOpts) => {
  const s = engineRef.current.state;
  const result = judgeKeyDown({ scoringState: s.scoringState, manager: s.noteManager!, key, t, od: OD }) as KeyDownJudgment & Seen;
  applyKeyDown(engineRef, result, { key, t }, fx(), opts);
  return result;
};
const up = (engineRef: EngineRef, key: string, t: number, opts: ApplyOpts) => {
  const result = judgeKeyUp({ scoringState: engineRef.current.state.scoringState, key, t, od: OD }) as KeyUpJudgment & Seen;
  applyKeyUp(engineRef, result, { key, t }, fx(), opts);
  return result;
};

const outcome = (engineRef: EngineRef) => {
  const { scoringState, health, everFailed } = engineRef.current.state;
  const { score, combo, maxCombo, judgmentCounts, accuracy } = scoringState;
  return { score, combo, maxCombo, judgmentCounts, accuracy, health, everFailed };
};

const hold: MapNote = { type: 'hold', key: 'f', startTime: 1, endTime: 2 };
const catchEndHold: MapNote = { ...hold, catchEnd: true };
const tap: MapNote = { type: 'tap', key: 'j', startTime: 3 };

// An approach the test expects to be drawn, narrowed to its drawn shape
function shown<T extends { shouldShow: boolean }>(approach: T): Extract<T, { shouldShow: true }> {
  if (!approach.shouldShow) throw new Error('approach not shown');
  return approach as Extract<T, { shouldShow: true }>;
}

describe('live and replay judge the same way', () => {
  const play = (replay: boolean, modsManager = mods()) => {
    const e = makeEngine([hold, tap, { type: 'tap', key: 'k', startTime: 4 }]);
    const opts = { modsManager, replay };
    down(e, 'f', 1.01, opts);            // Hold start, a little late
    up(e, 'f', 1.5, opts);               // Released early, so it's a miss
    down(e, 'j', 3 - okWindow - 0.1, opts); // Too early for the tap, so an early miss
    down(e, 'k', 4, opts);               // Perfect
    return outcome(e);
  };

  it('reaches the same score, health and fail state', () => {
    expect(play(true)).toEqual(play(false));
  });

  it('with Sudden Death too', () => {
    expect(play(true, mods('sudden-death'))).toEqual(play(false, mods('sudden-death')));
    expect(play(true, mods('sudden-death')).everFailed).toBe(true);
  });
});

describe('hold releases', () => {
  it('an early release of a catch-end hold costs a dropped catch, not a full miss', () => {
    for (const replay of [false, true]) {
      const e = makeEngine([catchEndHold], 50);
      down(e, 'f', 1, { modsManager: mods(), replay });
      const healthAfterStart = e.current.state.health;
      const result = up(e, 'f', 1.5, { modsManager: mods(), replay });
      expect(result.judgment).toBe('catch_miss');
      expect(e.current.state.health).toBe(healthAfterStart - 5);
    }
  });

  it('Sudden Death fails an early release in a replay', () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods('sudden-death'), replay: true });
    up(e, 'f', 1.5, { modsManager: mods('sudden-death'), replay: true });
    expect(e.current.state.everFailed).toBe(true);
    // ...without bringing up the fail menu
    expect(e.current.flags.failPending).toBe(false);
  });

  it('a hold released early cannot be picked back up', () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods() });
    up(e, 'f', 1.5, { modsManager: mods() });
    expect(down(e, 'f', 1.6, { modsManager: mods() }).kind).toBe('blocked');
  });

  it("a hold released early does not swallow a press meant for the key's next note", () => {
    // 120ms early for the tap (inside OD 5's 150ms OK window) and inside the released hold's span
    const next: MapNote = { type: 'tap', key: 'f', startTime: 2.1 };
    const e = makeEngine([hold, next]);
    down(e, 'f', 1, { modsManager: mods() });
    up(e, 'f', 1.5, { modsManager: mods() });
    const r = down(e, 'f', 1.98, { modsManager: mods() });
    expect(r.kind).toBe('hit');
    expect(r.note!.startTime).toBe(2.1);
  });

  it("still does not early-miss the next note from inside the released hold's span", () => {
    const next: MapNote = { type: 'tap', key: 'f', startTime: 2.1 };
    const e = makeEngine([hold, next]);
    down(e, 'f', 1, { modsManager: mods() });
    up(e, 'f', 1.5, { modsManager: mods() });
    // 300ms early, which is past the OK window but inside the early-miss range
    expect(down(e, 'f', 1.8, { modsManager: mods() }).kind).toBe('blocked');
  });
});

describe('missed-start recovery', () => {
  it('re-pressing a hold whose start was missed picks it up, and its end is then judged', () => {
    for (const replay of [false, true]) {
      const e = makeEngine([hold]);
      e.current.state.noteManager!.missHoldStart(e.current.state.noteManager!.getAvailableNotes()[0]!);
      expect(down(e, 'f', 1.3, { modsManager: mods(), replay }).kind).toBe('recover');
      expect(up(e, 'f', 2, { modsManager: mods(), replay }).judgment).toBe('perfect');
    }
  });

  it("recovers the hold rather than early-missing the key's next note", () => {
    // The next tap is 350ms after the press, so it's in the early-miss range and outside the OK window
    const long: MapNote = { type: 'hold', key: 'f', startTime: 1, endTime: 3 };
    const next: MapNote = { type: 'tap', key: 'f', startTime: 3.2 };
    for (const replay of [false, true]) {
      const e = makeEngine([long, next]);
      const nm = e.current.state.noteManager!;
      nm.missHoldStart(nm.getAvailableNotes().find(n => n.type === 'hold')!);
      expect(down(e, 'f', 2.85, { modsManager: mods(), replay }).kind).toBe('recover');
      expect(up(e, 'f', 3, { modsManager: mods(), replay }).judgment).toBe('perfect');
      // Nothing got early-missed (the start was only marked missed on the manager)
      expect(e.current.state.scoringState.judgmentCounts.miss).toBe(0);
    }
  });
});

describe('catches', () => {
  it('a caught catch passes the Perfect mod, whichever path judges it', () => {
    // A catch note caught on its press, and a catch-end hold caught on its release
    const e = makeEngine([{ type: 'catch', key: 'f', startTime: 1 }, { ...catchEndHold, key: 'g' }]);
    down(e, 'f', 1, { modsManager: mods('perfect') });
    down(e, 'g', 1, { modsManager: mods('perfect') });
    up(e, 'g', 2, { modsManager: mods('perfect') });
    expect(e.current.state.scoringState.judgmentCounts.caught).toBe(2);
    expect(e.current.state.everFailed).toBe(false);
  });
});

describe('the timing a release reports', () => {
  it('adds no hit error (UR and the histogram are presses only)', () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1.01, { modsManager: mods() });
    up(e, 'f', 2.1, { modsManager: mods() });
    const { hitErrors, judgmentCounts } = e.current.state.scoringState;
    expect(judgmentCounts.miss).toBe(0);
    expect(hitErrors).toHaveLength(1);
    expect(hitErrors[0]).toBeCloseTo(-10, 6);
  });

  it('is drawn on the UR bar in the band of its judgment (offset / 1.5)', () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods() });
    const result = judgeKeyUp({ scoringState: e.current.state.scoringState, key: 'f', t: 2.1, od: OD }) as KeyUpJudgment & Seen;
    const tick = vi.fn();
    applyKeyUp(e, result, { key: 'f', t: 2.1 }, { ...fx(), setLastHitTiming: tick }, { modsManager: mods() });
    expect(tick.mock.calls[0]![0].value).toBeCloseTo(result.timeDiff! / 1.5, 9);
    expect(Math.abs(result.timeDiff!)).toBeCloseTo(0.1, 6);
  });
});

describe('the released ring is drawn where the release happened', () => {
  const drawnHold = (e: EngineRef) => e.current.state.noteManager!.getNotesWithMetadata().find((n: NoteWithMetadata) => n.key === 'f')!;

  it('collapses at once after a good release, whatever the release offset', () => {
    // With release offset -100, a release 80ms before the end (visual) is stamped 20ms after
    // it (release clock) and judged good
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods() });
    const t = 2.02, drawAt = 1.92;
    const result = judgeKeyUp({ scoringState: e.current.state.scoringState, key: 'f', t, od: OD }) as KeyUpJudgment & Seen;
    applyKeyUp(e, result, { key: 'f', t, drawAt }, fx(), { modsManager: mods() });
    expect(result.judgment).not.toBe('miss');

    const ring = calculateHoldNoteApproach({ note: drawnHold(e), currentTime: drawAt, approachTime: 1.0 });
    expect(shown(ring).phase).toBe('afterRelease');
  });

  it('judges on the release clock, not where it is drawn', () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods() });
    const result = judgeKeyUp({ scoringState: e.current.state.scoringState, key: 'f', t: 2.02, od: OD });
    const popup = vi.fn();
    applyKeyUp(e, result, { key: 'f', t: 2.02, drawAt: 1.92 }, { ...fx(), addJudgmentPopup: popup }, { modsManager: mods() });
    expect(popup.mock.calls[0]![1]).toBeCloseTo(-0.02, 6);
  });
});

describe('a press is drawn where it happened', () => {
  // With visual offset +30, an on-time press lands 30ms before the drawn circle reaches the key
  const drawn = (e: EngineRef, key: string) => e.current.state.noteManager!.getNotesWithMetadata().find((n: NoteWithMetadata) => n.key === key)!;

  it('a hit tap snaps to the key at once', () => {
    const e = makeEngine([tap]);
    const result = judgeKeyDown({ scoringState: e.current.state.scoringState, manager: e.current.state.noteManager!, key: 'j', t: 3, od: OD }) as KeyDownJudgment & Seen;
    applyKeyDown(e, result, { key: 'j', t: 3, drawAt: 2.97 }, fx(), { modsManager: mods() });
    expect(result.judgment).toBe('perfect');

    const circle = calculateTapNoteApproach({ note: drawn(e, 'j'), currentTime: 2.97, approachTime: 1.0 });
    expect(shown(circle).size).toBe(1);
    expect(shown(circle).opacity).toBe(1);
  });

  it('a started hold snaps its inner ring to the key at once', () => {
    const e = makeEngine([hold]);
    const result = judgeKeyDown({ scoringState: e.current.state.scoringState, manager: e.current.state.noteManager!, key: 'f', t: 1, od: OD });
    applyKeyDown(e, result, { key: 'f', t: 1, drawAt: 0.97 }, fx(), { modsManager: mods() });

    const ring = calculateHoldNoteApproach({ note: drawn(e, 'f'), currentTime: 0.97, approachTime: 1.0 });
    expect(shown(ring).innerRadius).toBe(1);
  });

  it('is still judged on the judged time', () => {
    const e = makeEngine([tap]);
    const popup = vi.fn();
    const result = judgeKeyDown({ scoringState: e.current.state.scoringState, manager: e.current.state.noteManager!, key: 'j', t: 3.01, od: OD });
    applyKeyDown(e, result, { key: 'j', t: 3.01, drawAt: 2.98 }, { ...fx(), addJudgmentPopup: popup }, { modsManager: mods() });
    expect(popup.mock.calls[0]![1]).toBeCloseTo(-0.01, 6);
  });
});

describe('a release held back in the pause menu', () => {
  // Let go in the pause menu inside the end's window, then resume, which flushes with the
  // handlers built while the menu was showing
  const inMenu = { showPauseMenu: true, showFailMenu: false, showScoreScreen: false };
  const releaseInMenu = () => {
    const e = makeEngine([hold]);
    down(e, 'f', 1, { modsManager: mods() });
    const pausedReleases = new Map<string, PausedRelease>([['f', { timestampMilliseconds: 1980, inputTimestamp: 1.98, actualChar: 'f', drawAt: 1.98 }]]);
    const log: unknown[][] = [];
    const settle = vi.fn();
    // useNoteInput's judgeRelease: settle misses at the timestamp, then judge
    const judgeRelease = (key: string, t: number, drawAt: number, how: { heldBack: boolean; wasHeld: boolean }) => {
      settle({ releasedAt: t, ...how });
      log.push(['judge', key, t]);
      up(e, key, t, { modsManager: mods() });
      return true;
    };
    flushPausedReleases(pausedReleases, {
      canJudge: true,
      record: (key: string, ms: number) => log.push(['record', key, ms]),
      releases: releaseHandlers(inMenu, judgeRelease),
    });
    return { e, log, pausedReleases, settle };
  };

  it('is judged on resume as the replay judges its recorded keyup', () => {
    const { e, log, pausedReleases, settle } = releaseInMenu();
    expect(log).toEqual([['record', 'f', 1980], ['judge', 'f', 1.98]]);
    expect(settle).toHaveBeenCalledWith({ releasedAt: 1.98, heldBack: true, wasHeld: true });
    expect(pausedReleases.size).toBe(0);
    expect(e.current.state.scoringState.activeHolds).toHaveLength(0);

    const replay = makeEngine([hold]);
    down(replay, 'f', 1, { modsManager: mods(), replay: true });
    up(replay, 'f', 1.98, { modsManager: mods(), replay: true });
    expect(outcome(e)).toEqual(outcome(replay));
    expect(outcome(e).judgmentCounts.miss).toBe(0);
  });

  it('records and judges nothing when the engine is not judging', () => {
    const record = vi.fn();
    const judgeRelease = vi.fn();
    // No actualChar, since nothing reads it when the engine isn't judging
    const pausedReleases = new Map([['f', { timestampMilliseconds: 1980, inputTimestamp: 1.98, drawAt: 1.98 } as PausedRelease]]);
    flushPausedReleases(pausedReleases, { canJudge: false, record, releases: releaseHandlers(inMenu, judgeRelease) });
    expect(record).not.toHaveBeenCalled();
    expect(judgeRelease).not.toHaveBeenCalled();
    expect(pausedReleases.size).toBe(0);
  });

  it('a keyup arriving in a menu is still dropped', () => {
    const judgeRelease = vi.fn(() => true);
    for (const menu of ['showPauseMenu', 'showFailMenu', 'showScoreScreen']) {
      const { handleNoteKeyUp } = releaseHandlers({ showPauseMenu: false, showFailMenu: false, showScoreScreen: false, [menu]: true }, judgeRelease);
      expect(handleNoteKeyUp('f', 1.98, 1.98)).toBe(false);
    }
    expect(judgeRelease).not.toHaveBeenCalled();
    const { handleNoteKeyUp } = releaseHandlers({ showPauseMenu: false, showFailMenu: false, showScoreScreen: false }, judgeRelease);
    expect(handleNoteKeyUp('f', 1.98, 1.97)).toBe(true);
    expect(judgeRelease).toHaveBeenCalledWith('f', 1.98, 1.97, { heldBack: false, wasHeld: false });
    expect(handleNoteKeyUp('f', 1.99, 1.98, true)).toBe(true);
    expect(judgeRelease).toHaveBeenLastCalledWith('f', 1.99, 1.98, { heldBack: false, wasHeld: true });
  });
});
