// Autoplay's perfect inputs, one step per frame
// Each play gets one autoplay that a pause only holds in place
// A new one would start from 0 and press every note already passed at once

import { offsetSeconds } from '../systems/timing/timingOffset';
import { createTypingState } from '../systems/gameplay/typingSystem';
import { countedNotes } from '../systems/notes/blocks';
import { isPointNote } from '../../../shared/noteKinds';
import { burstCount, burstKeys } from '../../../shared/bursts';
import { audioManager } from '../managers/audioManager';
import { judgmentOffsetMs, judgmentTime, releaseLagMs } from './gameClocks';
import type { EngineRef } from '../systems/gameplay/engineState';
import type { GameplayBurst } from '../systems/gameplay/burstTracker';
import type { InputType } from '../systems/gameplay/inputHandlers';
import type { MapNote, MapTypingSection } from '../../types/notes';

interface BurstPress {
  key: string;
  time: number;
}

// timestamp is in seconds on the judgment clock
type SimulateInput = (key: string, type: InputType, timestamp: number, actualChar?: string | null) => void;

export interface Autoplay {
  step(): void;
  // Lets go of every key, and the next step presses the holds still due again
  pause(): void;
  stop(): void;
}

// A release due at `time` (raw clock), judged at `timestamp`
interface ScheduledRelease {
  key: string;
  time: number;
  timestamp: number;
}

// Stays this far away from a note on the key, so a burst press never takes a note's press
const BURST_CLEARANCE = 0.15;

// A burst's presses spread evenly, each on whichever key is furthest from a note, so autoplay's
// mashing never hits a real note early
function burstPresses(burst: GameplayBurst, notes: readonly MapNote[]): BurstPress[] {
  const keys = burstKeys(burst);
  const count = burstCount(burst);
  const step = (burst.endTime - burst.startTime) / (count + 1);
  const gapOn = (key: string, t: number): number => notes.reduce((gap, n) => (n.key === key ? Math.min(gap, Math.abs(n.startTime - t)) : gap), Infinity);
  const presses: BurstPress[] = [];
  for (let i = 0; i < count; i++) {
    const time = burst.startTime + (i + 1) * step;
    const ranked = keys.map((key, j) => ({ key, gap: Math.min(gapOn(key, time), BURST_CLEARANCE), turn: (j - i % keys.length + keys.length) % keys.length }))
      .sort((a, b) => b.gap - a.gap || a.turn - b.turn);
    presses.push({ key: ranked[0].key, time });
  }
  return presses;
}

export function createAutoplay({ notes, typingSections, engineRef, simulateInput, getUnifiedGameTime }: {
  notes: MapNote[];
  typingSections: readonly MapTypingSection[];
  engineRef: EngineRef;
  simulateInput: SimulateInput;
  getUnifiedGameTime: () => number;
}): Autoplay {
  // From 0, not the current time, so a note right at the start still gets played
  let previousTime = 0;
  const activeHolds = new Set<MapNote>();
  // Holds a pause let go of, pressed again on the first step after it
  const pausedHolds = new Set<MapNote>();
  const playedNotes = countedNotes(notes); // One key is enough for a block
  // A held key sets off a mine, so a tap is held for 50ms, or half the gap to the next mine
  // on its key when that's closer
  const mineTimes = new Map<string, number[]>();
  for (const note of notes) {
    if (note.type === 'mine') mineTimes.set(note.key, [...(mineTimes.get(note.key) || []), note.startTime]);
  }
  const tapHold = (note: MapNote): number => {
    const next = (mineTimes.get(note.key) || []).filter(t => t > note.startTime).reduce((a, b) => Math.min(a, b), Infinity);
    return Math.min(0.05, (next - note.startTime) / 2);
  };
  // Every burst's presses in time order, each going down and straight back up
  const presses = engineRef.current.state.noteManager.bursts.list()
    .flatMap(burst => burstPresses(burst, playedNotes))
    .sort((a, b) => a.time - b.time);
  let nextPress = 0;
  const typingStates = new Map<string, { lastIndex: number }>();
  const processedNotes = new Set<string>();
  // Scheduled key releases: id -> { key, time (raw clock), timestamp (judged) }
  const scheduledReleases = new Map<string, ScheduledRelease>();

  const autoplayLoop = () => {
    const currentTime = getUnifiedGameTime();

    // Each input's raw time is the note's time plus the offset, so its judged time is on the note
    // Hold releases use the release clock, since that's the clock miss detection ends holds on
    const playbackRate = audioManager.getPlaybackRate();
    const scaledOffset = offsetSeconds(judgmentOffsetMs(), playbackRate);
    const scaledReleaseOffset = scaledOffset + releaseLagMs({ rate: playbackRate }) / 1000;
    const judgedNow = currentTime - scaledOffset;

    pausedHolds.forEach(note => {
      if (currentTime < note.endTime! + scaledReleaseOffset) {
        // Stamped at its start, so the press can't take another note on the same key
        simulateInput(note.key, 'keydown', note.startTime);
        activeHolds.add(note);
      }
    });
    pausedHolds.clear();

    scheduledReleases.forEach((release, releaseKey) => {
      if (currentTime >= release.time) {
        simulateInput(release.key, 'keyup', release.timestamp);
        scheduledReleases.delete(releaseKey);
      }
    });

    playedNotes.forEach(note => {
      const noteId = `${note.key}_${note.startTime}_${note.type}`;

      if (isPointNote(note)) {
        const triggerTime = note.startTime + scaledOffset;

        if (previousTime < triggerTime && currentTime >= triggerTime && !processedNotes.has(noteId)) {
          processedNotes.add(noteId);
          const inputTimestamp = note.startTime;
          simulateInput(note.key, 'keydown', inputTimestamp);
          // Released by the frame loop (not setTimeout), up to 50ms later
          const hold = tapHold(note);
          scheduledReleases.set(`tap_${noteId}`, {
            key: note.key,
            time: triggerTime + hold,
            timestamp: inputTimestamp + hold
          });
        }
      } else if (note.type === 'hold') {
        const holdStartId = `${noteId}_start`;
        const holdEndId = `${noteId}_end`;

        const triggerStartTime = note.startTime + scaledOffset;
        const triggerEndTime = note.endTime! + scaledReleaseOffset;

        if (previousTime < triggerStartTime && currentTime >= triggerStartTime && !processedNotes.has(holdStartId)) {
          processedNotes.add(holdStartId);
          simulateInput(note.key, 'keydown', note.startTime);
          activeHolds.add(note);
        }

        if (previousTime < triggerEndTime && currentTime >= triggerEndTime && activeHolds.has(note) && !processedNotes.has(holdEndId)) {
          processedNotes.add(holdEndId);
          simulateInput(note.key, 'keyup', note.endTime!);
          activeHolds.delete(note);
        }
      }
    });

    // Pressed when the judged time reaches it, and released straight away (nothing judges the release)
    while (nextPress < presses.length && judgedNow >= presses[nextPress].time) {
      const { key, time } = presses[nextPress++];
      if (time < judgedNow - 0.5) continue; // Way in the past (a seek), so don't mash them all at once
      simulateInput(key, 'keydown', time);
      simulateInput(key, 'keyup', time + 0.001);
    }

    // On the judgment clock, like the typing section lifecycle that ends the section
    const activeSection = typingSections.find(s => judgedNow >= s.startTime && judgedNow < s.endTime);
    if (activeSection) {
      const sectionId = `${activeSection.startTime}_${activeSection.endTime}`;

      // At least 8 characters per second
      const duration = activeSection.endTime - activeSection.startTime;
      const minCharsPerSecond = activeSection.text!.length / duration;
      const charsPerSecond = Math.max(minCharsPerSecond, 8);

      if (!typingStates.has(sectionId)) {
        // Resuming after a pause, so keep the engine's typing state
        const existingTypingState = engineRef.current.state.activeTypingState;
        const isResumingSection = existingTypingState &&
                                   engineRef.current.state.currentTypingSectionId === sectionId;

        // currentIndex is the next character to type
        typingStates.set(sectionId, { lastIndex: isResumingSection ? existingTypingState.currentIndex - 1 : -1 });

        if (!isResumingSection) {
          engineRef.current.state.activeTypingState = createTypingState(activeSection);
          engineRef.current.state.currentTypingSectionId = sectionId;
        }
      }
      const state = typingStates.get(sectionId)!;

      const elapsed = judgedNow - activeSection.startTime;
      const expectedIndex = Math.floor(elapsed * charsPerSecond);

      while (state.lastIndex < expectedIndex && state.lastIndex + 1 < activeSection.text!.length) {
        state.lastIndex++;
        const char = activeSection.text![state.lastIndex];
        simulateInput(char.toLowerCase(), 'keydown', judgedNow, char);
        scheduledReleases.set(`typing_${sectionId}_${state.lastIndex}`, {
          key: char.toLowerCase(),
          time: currentTime + 0.05,
          timestamp: judgedNow + 0.05
        });
      }
    }
    // A section's END is left to its lifecycle, as in manual play, so the fade-out can snapshot it

    previousTime = currentTime;
  };

  // Lets go of every key that's held right now, and returns the holds it let go of
  const releaseAll = (): MapNote[] => {
    const releasedAt = judgmentTime(getUnifiedGameTime()) - releaseLagMs() / 1000;
    const holds = [...activeHolds];
    holds.forEach(note => simulateInput(note.key, 'keyup', releasedAt));
    activeHolds.clear();
    // Taps and typed characters that are still down would stay lit through the pause
    scheduledReleases.forEach(release => simulateInput(release.key, 'keyup', Math.min(release.timestamp, releasedAt)));
    scheduledReleases.clear();
    return holds;
  };

  const pause = () => {
    releaseAll().forEach(note => pausedHolds.add(note));
  };

  const stop = () => {
    releaseAll();
    pausedHolds.clear();
  };

  return { step: autoplayLoop, pause, stop };
}
