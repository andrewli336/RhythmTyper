// Timing point and BPM helpers for the editor

import { NOTE_TIME_EPSILON } from '../../../../constants/gameplayConstants';
import { sameSong } from '../editorFiles';
import type { MapNote, MapTypingSection, TimingPoint } from '../../../../types/notes';
import type { EditorBurst, EditorDifficulty, EditorMapData } from '../editorDocument';

// What the grid maths reads from a timing point
export type TimingGrid = Pick<TimingPoint, 'time' | 'bpm' | 'timeSignature'>;

// Anything with a start and maybe an end (in seconds)
interface Span {
  startTime: number;
  endTime?: number;
}

// The parts of a difficulty that hold timed objects
type TimedContent = Pick<EditorDifficulty, 'composedNotes' | 'typingSections' | 'bursts'>;

// Whether a difficulty has anything "Snap all notes" can move
export function hasTimedContent(difficulty: TimedContent | null | undefined): boolean {
  return !!(difficulty?.composedNotes?.length || difficulty?.bursts?.length || difficulty?.typingSections?.length);
}

// currentTime is in seconds, and null comes back with no timing points
export function findActiveTimingPoint<T extends Pick<TimingPoint, 'time'>>(timingPoints: readonly T[] | null | undefined, currentTime: number): T | null {
  if (!timingPoints || timingPoints.length === 0) return null;
  // One pass with no sort, since it's called for every note
  // On a tie the point listed last wins
  let active: T | null = null;
  let earliest = timingPoints[0];
  for (const point of timingPoints) {
    if (point.time < earliest.time) earliest = point;
    if (point.time <= currentTime && (!active || point.time >= active.time)) active = point;
  }
  return active || earliest;
}

// One beat in seconds, going by the time signature's bottom number (in 3/8 a beat is an eighth)
export function getBeatDuration(timing: Pick<TimingPoint, 'bpm' | 'timeSignature'>): number {
  return (60 / timing.bpm) * (4 / (timing.timeSignature?.[1] || 4));
}

// In seconds
export function getSubdivisionDuration(timing: Pick<TimingPoint, 'bpm' | 'timeSignature'>, snapInterval: number): number {
  return getBeatDuration(timing) / snapInterval;
}

// In seconds
export function getBarDuration(timing: Pick<TimingPoint, 'bpm' | 'timeSignature'>): number {
  return getBeatDuration(timing) * (timing.timeSignature?.[0] || 4);
}

export function snapToNearestBeat(time: number, timing: TimingGrid, snapInterval: number): number {
  const subdivisionDuration = getSubdivisionDuration(timing, snapInterval);
  const subdivisionNumber = Math.round((time - timing.time) / subdivisionDuration);
  return timing.time + (subdivisionNumber * subdivisionDuration);
}

// fine: steps of 0.1 instead of 1.0, rounded to 1 decimal
export function adjustBPMValue(currentBPM: number, delta: number, fine = false): number {
  return Math.round(Math.max(1, currentBPM + delta * (fine ? 0.1 : 1)) * 10) / 10;
}

// In ms, with fine steps of 1ms instead of 10ms
export function adjustOffsetValue(currentOffset: number, delta: number, fine = false): number {
  return Math.round(currentOffset + delta * (fine ? 1 : 10));
}

// time is where the grid starts, in seconds (it's also the point's start time)
export function createTimingPoint(time: number, bpm: number): TimingPoint & { id: number; timeSignature: [number, number] } {
  return { id: Date.now(), time, bpm, timeSignature: [4, 4] };
}

export function addTimingPoint<T extends Pick<TimingPoint, 'time'>>(timingPoints: readonly T[] | null | undefined, newPoint: T): T[] {
  return [...(timingPoints || []), newPoint].sort((a, b) => a.time - b.time);
}

export function deleteTimingPoint<T>(timingPoints: readonly T[], index: number): T[] {
  return timingPoints.filter((_, i) => i !== index);
}

// Resnaps a note to the timing point active at its own time, mutating and returning it
function resnapNote<N extends Pick<MapNote, 'type' | 'startTime' | 'endTime'>>(note: N, timingPoints: readonly TimingGrid[], snapInterval: number): N {
  const tp = findActiveTimingPoint(timingPoints, note.startTime);
  note.startTime = snapToNearestBeat(note.startTime, tp!, snapInterval);
  if (note.type === 'hold') {
    const endTp = findActiveTimingPoint(timingPoints, note.endTime!);
    note.endTime = snapToNearestBeat(note.endTime!, endTp!, snapInterval);
  }
  return note;
}

// Mutates and returns the section
function resnapTypingSection<S extends Pick<MapTypingSection, 'startTime' | 'endTime'>>(section: S, timingPoints: readonly TimingGrid[], snapInterval: number): S {
  const startTp = findActiveTimingPoint(timingPoints, section.startTime);
  section.startTime = snapToNearestBeat(section.startTime, startTp!, snapInterval);
  const endTp = findActiveTimingPoint(timingPoints, section.endTime);
  section.endTime = snapToNearestBeat(section.endTime, endTp!, snapInterval);
  return section;
}

// Mutates and returns the burst, whose end goes one tick later if both ends land on one tick
function resnapBurst<B extends Pick<EditorBurst, 'startTime' | 'endTime'>>(burst: B, timingPoints: readonly TimingGrid[], snapInterval: number): B {
  const startTp = findActiveTimingPoint(timingPoints, burst.startTime)!;
  burst.startTime = snapToNearestBeat(burst.startTime, startTp, snapInterval);
  const endTp = findActiveTimingPoint(timingPoints, burst.endTime)!;
  const end = snapToNearestBeat(burst.endTime, endTp, snapInterval);
  burst.endTime = end > burst.startTime + NOTE_TIME_EPSILON ? end : burst.startTime + getSubdivisionDuration(startTp, snapInterval);
  return burst;
}

export interface SnapStats {
  notesChanged: number;
  sectionsChanged: number;
  totalMovement: number;
  maxMovement: number;
  avgMovement: number;
}

// Each note, burst or section snaps to the timing point active at its own time, bursts
// counting as notes in the stats
export function snapAllNotesToBeat<D extends TimedContent>(
  difficulty: D, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number
): { difficulty: D; stats: SnapStats } {
  const hasNotes = difficulty.composedNotes && difficulty.composedNotes.length > 0;
  const hasSections = difficulty.typingSections && difficulty.typingSections.length > 0;
  const hasBursts = difficulty.bursts && difficulty.bursts.length > 0;

  if (!timingPoints || timingPoints.length === 0 || (!hasNotes && !hasSections && !hasBursts)) {
    return { difficulty, stats: { notesChanged: 0, sectionsChanged: 0, totalMovement: 0, maxMovement: 0, avgMovement: 0 } };
  }

  let notesChanged = 0;
  let sectionsChanged = 0;
  let totalMovement = 0;
  let maxMovement = 0;

  const updatedDifficulty = { ...difficulty };

  if (hasNotes) {
    updatedDifficulty.composedNotes = difficulty.composedNotes!.map(note => {
      const snapped = resnapNote({ ...note }, timingPoints, snapInterval);
      const movement = Math.abs(snapped.startTime - note.startTime);
      if (movement > NOTE_TIME_EPSILON) {
        notesChanged++;
        totalMovement += movement;
        if (movement > maxMovement) maxMovement = movement;
      }

      if (note.type === 'hold') {
        const endMovement = Math.abs(snapped.endTime! - note.endTime!);
        if (endMovement > NOTE_TIME_EPSILON) {
          totalMovement += endMovement;
          if (endMovement > maxMovement) maxMovement = endMovement;
        }
      }

      return snapped;
    });
  }

  if (hasBursts) {
    updatedDifficulty.bursts = difficulty.bursts!.map(burst => {
      const snapped = resnapBurst({ ...burst }, timingPoints, snapInterval);
      const movement = Math.max(Math.abs(snapped.startTime - burst.startTime), Math.abs(snapped.endTime - burst.endTime));
      if (movement > NOTE_TIME_EPSILON) {
        notesChanged++;
        totalMovement += movement;
        if (movement > maxMovement) maxMovement = movement;
      }
      return snapped;
    });
  }

  if (hasSections) {
    updatedDifficulty.typingSections = difficulty.typingSections!.map(section => {
      const snapped = resnapTypingSection({ ...section }, timingPoints, snapInterval);
      const startMovement = Math.abs(snapped.startTime - section.startTime);
      const endMovement = Math.abs(snapped.endTime - section.endTime);

      if (startMovement > NOTE_TIME_EPSILON || endMovement > NOTE_TIME_EPSILON) {
        sectionsChanged++;
        totalMovement += startMovement + endMovement;
        const maxSectionMovement = Math.max(startMovement, endMovement);
        if (maxSectionMovement > maxMovement) maxMovement = maxSectionMovement;
      }

      return snapped;
    });
  }

  const totalChanges = notesChanged + sectionsChanged;
  const avgMovement = totalChanges > 0 ? totalMovement / totalChanges : 0;
  return { difficulty: updatedDifficulty, stats: { notesChanged, sectionsChanged, totalMovement, maxMovement, avgMovement } };
}

// Moving a timing point takes the notes along: each keeps its beat position relative to its point
// The position is read from `before` and put back from the same index in `after`
// Nothing is resnapped, since that would round other divisors wrong
// `after` must be `before` mapped by index, never re-sorted or resized
function retimeToTimingPoints(time: number, before: readonly TimingGrid[], after: readonly TimingGrid[]): number {
  const old = findActiveTimingPoint(before, time);
  if (!old) return time;
  const next = after[before.indexOf(old)];
  if (!next || (next.time === old.time && next.bpm === old.bpm)) return time;
  return next.time + (time - old.time) * (getBeatDuration(next) / getBeatDuration(old));
}

// Retimes everything in a difficulty, with each end following its own timing section
// An end is never left before its start, and unchanged objects stay the same objects
function retimeDifficulty<D extends TimedContent>(
  difficulty: D, before: readonly TimingGrid[] | null | undefined, after: readonly TimingGrid[] | null | undefined
): D {
  if (!before?.length || !after?.length || before.length !== after.length) return difficulty;
  const retime = (t: number): number => retimeToTimingPoints(t, before, after);
  const retimeSpan = <T extends Span>(obj: T): T => {
    const startTime = retime(obj.startTime);
    const endTime = typeof obj.endTime === 'number' ? Math.max(startTime, retime(obj.endTime)) : obj.endTime;
    if (startTime === obj.startTime && endTime === obj.endTime) return obj;
    const moved = { ...obj, startTime };
    if (typeof obj.endTime === 'number') moved.endTime = endTime;
    return moved;
  };
  const out: D = { ...difficulty };
  for (const key of ['composedNotes', 'typingSections', 'bursts'] as const) {
    if (Array.isArray(difficulty[key])) (out as Record<string, unknown>)[key] = (difficulty[key] as Span[]).map(retimeSpan);
  }
  return out;
}

// A difficulty with its timing points replaced and its notes moved along with them
function withTimingPoints<D extends TimedContent & Pick<EditorDifficulty, 'timingPoints'>>(difficulty: D, nextPoints: TimingPoint[]): D {
  return {
    ...retimeDifficulty(difficulty, difficulty.timingPoints || [], nextPoints),
    timingPoints: nextPoints
  };
}

const sameTimeSignature = (a: TimingPoint['timeSignature'], b: TimingPoint['timeSignature']): boolean =>
  (a?.[0] ?? 4) === (b?.[0] ?? 4) && (a?.[1] ?? 4) === (b?.[1] ?? 4);

// Whether two difficulties have the same timing: the same points, to the ms
function sameTiming(a: readonly TimingPoint[] = [], b: readonly TimingPoint[] = []): boolean {
  return a.length === b.length && a.every((p, i) =>
    Math.round(p.time * 1000) === Math.round(b[i].time * 1000) &&
    p.bpm === b[i].bpm &&
    sameTimeSignature(p.timeSignature, b[i].timeSignature));
}

// Applies an offset or BPM edit (`transform`, a map by index) to every difficulty on the same song
// whose points matched the open one's, since other difficulties don't line up one to one
// Each keeps its own point ids and takes its notes along
export function retimeMapset(mapData: EditorMapData, transform: (points: TimingPoint[]) => TimingPoint[]): EditorMapData {
  const currentId = mapData.currentDifficulty;
  const current = mapData.difficulties[currentId];
  const before = current.timingPoints || [];
  const after = transform(before);
  const difficulties: Record<string, EditorDifficulty> = {};
  for (const [id, diff] of Object.entries(mapData.difficulties)) {
    if (id === currentId) {
      difficulties[id] = withTimingPoints(diff, after);
    } else if (sameSong(mapData, current, diff) && after.length === before.length && sameTiming(diff.timingPoints, before)) {
      const own = diff.timingPoints!.map((p, i) => ({
        ...p, time: after[i].time, bpm: after[i].bpm, timeSignature: after[i].timeSignature
      }));
      difficulties[id] = withTimingPoints(diff, own);
    } else {
      difficulties[id] = diff;
    }
  }
  return { ...mapData, difficulties };
}
