// Plays hitsounds at each note's time in the song, plus the online offset, rather than when
// the press is judged
// The player's own latency offsets are deliberately left out, and only playEvent has side effects

import hitsoundManager from '../../managers/hitsoundManager';
import settingsManager from '../../managers/settingsManager';
import { countedNotes } from '../notes/blocks';
import { createDefaultTapHitsound, createDefaultHoldHitsound } from '../../../constants/hitsoundConstants';
import { hasTapHitsound } from '../../../../shared/noteKinds';
import type { MapNote } from '../../../types/notes';
import { bisect } from '../../../lib/utils/bisect';

// One sound a note makes, at its song time (seconds)
interface HitsoundEvent {
  note: MapNote;
  kind: 'start' | 'end' | 'tap';
  time: number;
}

// A scheduled source, and the context time after which there's no need to cancel it
export interface ScheduledSound {
  source: AudioBufferSourceNode;
  until: number;
}

// Only once the hitsounds have loaded; until then presses keep their fallback
export function onTimeHitsoundsActive(): boolean {
  return Boolean(settingsManager.get('audio.hitsoundsOnTime') && hitsoundManager.initialized);
}

// Every sound the notes make, in time order (seconds), with one sound per block
export function hitsoundEvents(notes: MapNote[] | null | undefined): HitsoundEvent[] {
  const events: HitsoundEvent[] = [];
  for (const note of countedNotes(notes || [])) {
    if (note.type === 'hold') {
      events.push({ note, kind: 'start', time: note.startTime });
      if (Number.isFinite(note.endTime)) events.push({ note, kind: 'end', time: note.endTime! });
    } else if (hasTapHitsound(note)) {
      events.push({ note, kind: 'tap', time: note.startTime });
    }
  }
  return events.sort((a, b) => a.time - b.time);
}

const firstAfter = (events: readonly HitsoundEvent[], t: number): number => bisect(events, event => event.time <= t);

// Events with from < time <= to, so back-to-back windows return each event exactly once
export function eventsInWindow(events: readonly HitsoundEvent[], from: number, to: number): HitsoundEvent[] {
  if (!(to > from)) return [];
  return events.slice(firstAfter(events, from), firstAfter(events, to));
}

export function contextTimeFor(songTime: number, songNow: number, ctxNow: number, rate = 1): number {
  return Math.max(ctxNow, ctxNow + (songTime - songNow) / (rate || 1));
}

// The holds that are sounding at time t
// Starting or restarting playback picks up their loop partway through
export function holdsSpanning(notes: MapNote[] | null | undefined, t: number): MapNote[] {
  return countedNotes(notes || []).filter(n => n.type === 'hold'
    && Number.isFinite(n.endTime) && n.startTime <= t && t < n.endTime!);
}

export function playHoldLoop(note: MapNote, from: number, until: number): ScheduledSound[] {
  if (!(until > from)) return [];
  const loop = hitsoundManager.playHoldNoteLoop(note.hitsound || createDefaultHoldHitsound(), from, until);
  return loop ? [{ source: loop.source, until }] : [];
}

// A hold's start also schedules its loop up to `loopUntil`
export function playEvent(event: HitsoundEvent, when: number, loopUntil: number | null = null): ScheduledSound[] {
  const { note, kind } = event;
  const oneShots = (sources: AudioBufferSourceNode[] | null | undefined): ScheduledSound[] => (sources || []).map(source => ({ source, until: when }));
  if (kind === 'tap') {
    return oneShots(hitsoundManager.playTapNote(note.hitsound || createDefaultTapHitsound(), when));
  }
  const hitsound = note.hitsound || createDefaultHoldHitsound();
  if (kind === 'end') return oneShots(hitsoundManager.playHoldNoteEnd(hitsound, when));
  const scheduled = oneShots(hitsoundManager.playHoldNoteStart(hitsound, when));
  if (loopUntil !== null) scheduled.push(...playHoldLoop(note, when, loopUntil));
  return scheduled;
}
