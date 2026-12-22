// Works out a note's snap divisor and which colour that gets, for snap colouring

import { findActiveTimingPoint, getBeatDuration } from './timingHelpers';
import settingsManager from '../../../managers/settingsManager';
import { DEFAULT_COLOR_SKIN } from '../../../../constants/defaultColorSkin';
import type { SnapColors } from '../../../../constants/defaultColorSkin';
import type { TimingGrid } from './timingHelpers';
import { bisect } from '../../../../lib/utils/bisect';

// The snap colouring settings, from a colour skin or an RTS skin
interface SnapSkin {
  snapColoringEnabled?: boolean;
  snapColors?: Partial<SnapColors>;
}

const SNAP_TOLERANCE = 0.005;

// An RTS skin's snap settings override the saved colour-skin settings
let activeRtsSkinSnapSettings: SnapSkin | null = null;

export function setActiveRtsSkinSnapSettings(snapColoringEnabled: boolean | undefined, snapColors: Partial<SnapColors> | undefined): void {
  activeRtsSkinSnapSettings = { snapColoringEnabled, snapColors };
}

export function clearActiveRtsSkinSnapSettings(): void {
  activeRtsSkinSnapSettings = null;
}

// The settings' defaults (so a skin with no snap colours draws what the settings
// screen shows), plus white for any divisor that isn't in the table
const SNAP_COLORS: SnapColors & { default: string } = { ...DEFAULT_COLOR_SKIN.snapColors, default: '#ffffff' };

// An RTS skin's settings, otherwise the saved colour skin's, or none without localStorage
function getColorSkin(): SnapSkin | null {
  if (activeRtsSkinSnapSettings) return activeRtsSkinSnapSettings;
  try {
    return settingsManager.get('skin', 'customColors') ?? null;
  } catch {
    return null;
  }
}

export function isSnapColoringEnabled(): boolean {
  return getColorSkin()?.snapColoringEnabled ?? false;
}

// When this is off, holds use normal colouring even if snap colouring is on for taps
export function isHoldNoteSnapColoringEnabled(): boolean {
  if (!isSnapColoringEnabled()) return false;
  return getColorSkin()?.snapColors?.holdNoteSnapColoringEnabled ?? true;
}

function getRelativeSnapMode(): SnapColors['relativeSnapMode'] {
  return getColorSkin()?.snapColors?.relativeSnapMode ?? DEFAULT_COLOR_SKIN.snapColors.relativeSnapMode;
}

// What snap colouring reads from a note
type TimedNote = { startTime: number };

let _sortedTimesCache: { notes: readonly TimedNote[] | null; notesLen: number; sorted: number[] } = { notes: null, notesLen: -1, sorted: [] };

function getSortedNoteTimes(allNotes: readonly TimedNote[]): number[] {
  if (allNotes === _sortedTimesCache.notes && allNotes.length === _sortedTimesCache.notesLen) {
    return _sortedTimesCache.sorted;
  }
  const sorted = allNotes.map(n => n.startTime).sort((a, b) => a - b);
  _sortedTimesCache = { notes: allNotes, notesLen: allNotes.length, sorted };
  return sorted;
}

function findPrevNoteTime(noteTime: number | null | undefined, allNotes: readonly TimedNote[] | null | undefined): number | null {
  if (!allNotes || noteTime === null || noteTime === undefined) return null;
  const sorted = getSortedNoteTimes(allNotes);
  const idx = bisect(sorted, time => time < noteTime);
  return idx > 0 ? sorted[idx - 1] : null;
}

function findNextNoteTime(noteTime: number | null | undefined, allNotes: readonly TimedNote[] | null | undefined): number | null {
  if (!allNotes || noteTime === null || noteTime === undefined) return null;
  const sorted = getSortedNoteTimes(allNotes);
  let idx = bisect(sorted, time => time < noteTime);
  // Skip entries equal to noteTime (we want strictly greater)
  while (idx < sorted.length && sorted[idx] <= noteTime) idx++;
  return idx < sorted.length ? sorted[idx] : null;
}

function findNearestNoteTime(noteTime: number, allNotes: readonly TimedNote[]): number | null {
  const prevTime = findPrevNoteTime(noteTime, allNotes);
  const nextTime = findNextNoteTime(noteTime, allNotes);

  if (prevTime === null) return nextTime;
  if (nextTime === null) return prevTime;

  const prevDist = noteTime - prevTime;
  const nextDist = nextTime - noteTime;
  return prevDist <= nextDist ? prevTime : nextTime;
}

function getCustomSnapColors(): Partial<SnapColors> {
  return getColorSkin()?.snapColors ?? SNAP_COLORS;
}

function calculateNoteSnapDivisor(noteTime: number, timing: TimingGrid | null | undefined): number {
  // 0 means "other": there's no timing, or no common divisor fits
  if (!timing || !timing.bpm) return 0;

  const adjustedTime = noteTime - timing.time;
  const beatDuration = getBeatDuration(timing);

  // Largest divisor first, so a downbeat counts as 1/1 rather than 1/16
  const divisorsToTest = [1, 2, 3, 4, 6, 8, 12, 16];

  for (const divisor of divisorsToTest) {
    const subdivisionDuration = beatDuration / divisor;
    const subdivisionNumber = Math.round(adjustedTime / subdivisionDuration);
    const snappedTime = subdivisionNumber * subdivisionDuration;

    if (Math.abs(adjustedTime - snappedTime) < SNAP_TOLERANCE) {
      return divisor;
    }
  }

  return 0;
}

// The snap from the gap to a neighbouring note, falling back to the absolute position
function calculateRelativeSnapDivisor(noteTime: number, nearestNoteTime: number | null | undefined, timing: TimingGrid | null | undefined): number {
  if (!timing || !timing.bpm || nearestNoteTime === null || nearestNoteTime === undefined) {
    return calculateNoteSnapDivisor(noteTime, timing);
  }

  const gapBeats = Math.abs(nearestNoteTime - noteTime) / getBeatDuration(timing);

  if (gapBeats >= 1 - SNAP_TOLERANCE) {
    return 1;
  }

  // Gaps shorter than a beat only match exact snap values (not multiples)
  const SNAP_VALUES = [0.5, 1/3, 0.25, 1/6, 0.125, 1/12, 0.0625];
  const SNAP_DIVISORS = [2, 3, 4, 6, 8, 12, 16];

  for (let i = 0; i < SNAP_VALUES.length; i++) {
    if (Math.abs(gapBeats - SNAP_VALUES[i]) < SNAP_TOLERANCE) {
      return SNAP_DIVISORS[i];
    }
  }

  return calculateNoteSnapDivisor(noteTime, timing);
}

// The player's colour for a snap (1, 2, 3, 4, 6, 8, 12, 16), whether or not snap
// colouring is on for notes, since the editor's grid ticks always use it
export function snapColorForDivisor(divisor: number): string {
  return getCustomSnapColors()[divisor] || SNAP_COLORS.default;
}

// Null when snap colouring is off, read from the colour skin if `snapColoringEnabled` is undefined
export function getSnapColorForNote(
  noteTime: number | null | undefined, timingPoints: readonly TimingGrid[] | TimingGrid | null | undefined,
  snapColoringEnabled?: boolean, allNotes: readonly TimedNote[] | null = null
): string | null {
  const enabled = snapColoringEnabled ?? isSnapColoringEnabled();
  if (!enabled || !timingPoints || noteTime === null || noteTime === undefined) {
    return null;
  }

  const timing = Array.isArray(timingPoints)
    ? findActiveTimingPoint(timingPoints as readonly TimingGrid[], noteTime)
    : timingPoints as TimingGrid;

  if (!timing) {
    return null;
  }

  const relativeMode = getRelativeSnapMode();
  let snapDivisor: number;

  if (relativeMode === 'nearest' && allNotes) {
    const nearestTime = findNearestNoteTime(noteTime, allNotes);
    snapDivisor = calculateRelativeSnapDivisor(noteTime, nearestTime, timing);
  } else if (relativeMode === 'forward' && allNotes) {
    const nextTime = findNextNoteTime(noteTime, allNotes);
    snapDivisor = nextTime === null ? 1 : calculateRelativeSnapDivisor(noteTime, nextTime, timing);
  } else {
    snapDivisor = calculateNoteSnapDivisor(noteTime, timing);
  }

  return snapColorForDivisor(snapDivisor);
}
