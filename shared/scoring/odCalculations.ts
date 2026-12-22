// OD, hit windows and mod rules, with one definition for the client and the server

import type { HitWindows, JudgingOD, ModRef } from '../types';

// The only alias list, keyed lowercased with spaces, hyphens and underscores removed
const MOD_ALIASES: Record<string, string> = {
  nc: 'NC', nightcore: 'NC',
  dt: 'DT', doubletime: 'DT',
  ht: 'HT', halftime: 'HT',
  dc: 'DC', daycore: 'DC',
  nf: 'NF', nofail: 'NF',
  sd: 'SD', suddendeath: 'SD',
  pf: 'PF', perfect: 'PF',
  at: 'AT', autoplay: 'AT',
  // Reverse was removed from the game, but RV stays listed so stored Reverse plays stay unranked
  rv: 'RV', reverse: 'RV', reversedsong: 'RV',
  rd: 'RD', random: 'RD', randomnoteplacement: 'RD',
  mh: 'MH', horizontalmirror: 'MH', mirrorhorizontal: 'MH',
  mv: 'MV', verticalmirror: 'MV', mirrorvertical: 'MV',
  ts: 'TS', touchscreen: 'TS',
  cr: 'CR', customrate: 'CR', ratechange: 'CR',
  co: 'CO', customod: 'CO'
};

// Mods that make a play unranked: it's saved and submitted, but it's on no board and in no total
const UNRANKED_MODS: readonly string[] = ['RV', 'RD', 'MH', 'MV', 'TS', 'CR', 'CO'];

// The value ranges for Custom Rate and Custom OD
// Both the mods menu and the server's check read these
const MOD_SETTING_RANGES = { rate: { min: 0.1, max: 4 }, od: { min: 0, max: 11 } };
// Sets of short names, keyed so they're quick to look up
type ModGroup = Record<string, true>;
const UNRANKED: ModGroup = {};
for (const mod of UNRANKED_MODS) UNRANKED[mod] = true;

const SPEED_UP: ModGroup = { NC: true, DT: true };
const SLOW_DOWN: ModGroup = { HT: true, DC: true };
const SPEED_UP_MODS = Object.keys(SPEED_UP);
const SLOW_DOWN_MODS = Object.keys(SLOW_DOWN);

// These four numbers are the OD formula, read by both getEffectiveOD functions
const SPEED_UP_RATE = 1.5;
const SLOW_DOWN_RATE = 0.75;
const OD_SPEED: Record<number, { intercept: number; slope: number }> = {
  [SPEED_UP_RATE]: { intercept: 4.445, slope: 0.667 },
  [SLOW_DOWN_RATE]: { intercept: -4.445, slope: 1.333 },
};

function odAtCanonicalRate(baseOD: number, rate: number): number {
  const line = OD_SPEED[rate];
  return line.intercept + line.slope * baseOD;
}

// Turns a mod, given as a string or as an object with id or shortName, into its short name, or null
function resolveMod(mod: unknown): string | null {
  const raw = typeof mod === 'string'
    ? mod
    : (mod && typeof mod === 'object' && ((mod as { id?: string }).id || (mod as { shortName?: string }).shortName)) || '';
  const key = String(raw).toLowerCase().replace(/[\s\-_]/g, '');
  return MOD_ALIASES[key] || null;
}

// Entries we don't recognise pass through unchanged, which the submit path relies on
function normalizeMods(mods: unknown): ModRef[] {
  if (!Array.isArray(mods)) return [];
  return (mods as ModRef[]).filter(Boolean).map(mod => resolveMod(mod) || mod);
}

// On a board, Nightcore counts as Double Time and Daycore counts as Half Time
// This is only for boards, and the server groups stored rows with this same map (mapInfo.ts)
const BOARD_MOD_EQUIVALENT: Record<string, string> = { NC: 'DT', DC: 'HT' };

// A mod filter ignores these unless it asks for one, so a DT+SD play shows up on the DT board
const BOARD_FAIL_MODS = ['SD', 'PF'];

// The mod set a board compares by: standard names, grouped, without repeats and sorted
// Autoplay is dropped
function boardModSet(mods: unknown): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  // Unrecognised entries come through as they were, so they count by their string form
  for (const entry of normalizeMods(mods)) {
    const name = typeof entry === 'string' ? entry : String(entry);
    const mod = BOARD_MOD_EQUIVALENT[name] || name;
    if (mod === 'AT' || seen[mod]) continue;
    seen[mod] = true;
    out.push(mod);
  }
  return out.sort();
}

// Mods dropped before comparing against `selection`, the same as the server does (mapInfo.ts)
function boardIgnoredMods(selection: readonly string[]): string[] {
  return selection.some(mod => BOARD_FAIL_MODS.includes(mod)) ? [] : [...BOARD_FAIL_MODS];
}

function boardModsMatch(selection: readonly string[], mods: unknown): boolean {
  const ignored = boardIgnoredMods(selection);
  return boardModSet(mods).filter(mod => !ignored.includes(mod)).join(',') === selection.join(',');
}

function hasAny(mods: unknown, group: ModGroup): boolean {
  if (!Array.isArray(mods)) return false;
  return mods.some(mod => {
    const resolved = resolveMod(mod);
    return !!resolved && group[resolved];
  });
}

// The one check for unranked mods, used by both the client and the server
function hasUnrankedMod(mods: unknown): boolean {
  return hasAny(mods, UNRANKED);
}

// Hits are judged in song time, so rate mods make the windows tighter in real time
// Custom OD sets real-time windows instead, so its song-time windows are scaled by the rate
function realTimeOD(od: number, rate: number): JudgingOD {
  return rate === 1 ? od : { od: od, rate: rate };
}

// Windows in song-time ms, with `od` a number or a realTimeOD
function calculateHitWindows(judgingOD: JudgingOD): HitWindows {
  let rate = 1;
  let od: number;
  if (judgingOD && typeof judgingOD === 'object') {
    rate = judgingOD.rate;
    od = judgingOD.od;
  } else {
    od = judgingOD;
  }
  // Clamp to 0-10, since modded OD can go past the base max of 9
  od = Math.max(0, Math.min(10, od));

  // The osu! formulas, in ms
  return {
    great: (80 - 6 * od) * rate,
    good: (140 - 8 * od) * rate,
    ok: (200 - 10 * od) * rate
  };
}

// A hold's end is judged with windows this much wider than a press
const RELEASE_WINDOW_SCALE = 1.5;

// Release windows in ms
// Releasing before the OK edge is an early release, which counts as a miss
function calculateReleaseWindows(od: JudgingOD): HitWindows {
  const windows = calculateHitWindows(od);
  return {
    great: windows.great * RELEASE_WINDOW_SCALE,
    good: windows.good * RELEASE_WINDOW_SCALE,
    ok: windows.ok * RELEASE_WINDOW_SCALE
  };
}

// timeDiff is in ms, and `windows` defaults to calculateHitWindows(od)
function getJudgmentFromOD(timeDiff: number, od: JudgingOD, windows?: HitWindows | null): 'perfect' | 'good' | 'ok' | 'miss' | null {
  windows = windows || calculateHitWindows(od);
  const absTimeDiff = Math.abs(timeDiff);

  if (absTimeDiff <= windows.great) {
    return 'perfect';
  } else if (absTimeDiff <= windows.good) {
    return 'good';
  } else if (absTimeDiff <= windows.ok) {
    return 'ok';
  } else if (absTimeDiff <= 400) { // The miss window, always 400ms
    return 'miss';
  }

  return null; // Outside every window
}

// Nightcore and Double Time speed the song up, Half Time and Daycore slow it down
// Any spelling resolveMod knows works
function speedModsOf(mods: unknown): { fast: boolean; slow: boolean } {
  return { fast: hasAny(mods, SPEED_UP), slow: hasAny(mods, SLOW_DOWN) };
}

function getSpeedMultiplier(mods: unknown): number {
  if (hasAny(mods, SPEED_UP)) return SPEED_UP_RATE;
  if (hasAny(mods, SLOW_DOWN)) return SLOW_DOWN_RATE;
  return 1.0;
}

function getModMultiplier(mods: unknown): number {
  if (!Array.isArray(mods)) return 1.0;

  let multiplier = 1.0;

  for (const mod of mods) {
    const resolved = resolveMod(mod);
    if (resolved && SPEED_UP[resolved]) {
      multiplier *= 1.12;
    } else if (resolved && SLOW_DOWN[resolved]) {
      multiplier *= 0.3;
    } else if (resolved === 'NF') {
      multiplier *= 0.5;
    }
  }

  return multiplier;
}

// Speed mods change the real-time hit windows, so the effective OD changes too
function getEffectiveOD(baseOD: number, mods: unknown): number {
  if (hasAny(mods, SPEED_UP)) {
    return Math.min(13, odAtCanonicalRate(baseOD, SPEED_UP_RATE));
  }
  if (hasAny(mods, SLOW_DOWN)) {
    return Math.max(0, odAtCanonicalRate(baseOD, SLOW_DOWN_RATE));
  }

  return baseOD;
}

// Not clamped, because clamping the endpoint would bend the line for every rate
function getEffectiveODAtRate(baseOD: number, rate: number): number {
  if (rate === 1.0) return baseOD;
  if (rate > 1.0) {
    const tUp = (rate - 1.0) / (SPEED_UP_RATE - 1.0);
    return baseOD + tUp * (odAtCanonicalRate(baseOD, SPEED_UP_RATE) - baseOD);
  }
  const tDown = (1.0 - rate) / (1.0 - SLOW_DOWN_RATE);
  return baseOD + tDown * (odAtCanonicalRate(baseOD, SLOW_DOWN_RATE) - baseOD);
}

export { BOARD_MOD_EQUIVALENT, MOD_SETTING_RANGES, RELEASE_WINDOW_SCALE, SLOW_DOWN_MODS, SPEED_UP_MODS, UNRANKED_MODS, boardIgnoredMods, boardModSet, boardModsMatch, calculateHitWindows, calculateReleaseWindows, getEffectiveOD, getEffectiveODAtRate, getJudgmentFromOD, getModMultiplier, getSpeedMultiplier, hasUnrankedMod, normalizeMods, realTimeOD, resolveMod, speedModsOf };
