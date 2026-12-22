// Skip intro and break periods, worked out from the notes alone

import { isPointNote } from '../../../../shared/noteKinds';
import type { TypingSection } from '../../../../shared/types';

interface TimedObject {
  type?: string;
  startTime: number;
  endTime?: number;
}

// A gap with room for the break overlay
// Whether it actually shows depends on the rate, see isBreakAtRate
export interface Break {
  startTime: number;
  endTime: number;
  nextNoteTime: number;
  gapDuration: number;
}

type SkipIntroAnimation = 'hidden' | 'animating-in' | 'visible' | 'animating-out';

export interface SkipIntroState {
  shouldShowSkip: boolean;
  isBreakActive: boolean;
  skipTarget: number;
  firstNoteTime: number;
  animationState: SkipIntroAnimation;
  // Above 0 after a manual skip
  skipFadeStart: number;
}

interface SkipIntroData {
  shouldShowSkip: boolean;
  firstNoteTime: number;
  skipTarget: number;
}

// Skip shows when the first object is more than 4s in, and jumps to 3s before it
export function calculateSkipIntroData(
  notes: TimedObject[] | null | undefined, typingSections: TimedObject[] | null | undefined
): SkipIntroData {
  let first = Infinity;
  for (const note of notes ?? []) {
    if ((isPointNote(note) || note.type === 'hold') && note.startTime < first) first = note.startTime;
  }
  for (const section of typingSections ?? []) {
    if (section.startTime < first) first = section.startTime;
  }
  if (first === Infinity) return { shouldShowSkip: false, firstNoteTime: 0, skipTarget: 0 };
  return { shouldShowSkip: first > 4, firstNoteTime: first, skipTarget: Math.max(0, first - 3) };
}

// For the first start and retries alike, with bursts counting like typing sections
export function startingSkipIntroState(
  notes: TimedObject[], typingSections: TimedObject[], bursts: readonly TimedObject[] = []
): SkipIntroState {
  const skipData = calculateSkipIntroData(notes, bursts.length > 0 ? [...typingSections, ...bursts] : typingSections);
  return {
    shouldShowSkip: skipData.shouldShowSkip,
    isBreakActive: skipData.shouldShowSkip,
    skipTarget: skipData.skipTarget,
    firstNoteTime: skipData.firstNoteTime,
    animationState: skipData.shouldShowSkip ? 'animating-in' : 'hidden',
    skipFadeStart: 0
  };
}

export function calculateAllBreaks(notes: readonly TimedObject[], typingSections: readonly TypingSection[]): Break[] {
  const breaks: Break[] = [];
  const gameplaySegments: { startTime: number; endTime: number; type?: string }[] = [];

  notes.forEach(note => {
    if (isPointNote(note)) {
      gameplaySegments.push({
        startTime: note.startTime, endTime: note.startTime, type: note.type
      });
    } else if (note.type === 'hold') {
      gameplaySegments.push({
        startTime: note.startTime,
        endTime: note.endTime!,
        type: 'hold'
      });
    }
  });

  typingSections.forEach(section => {
    gameplaySegments.push({
      startTime: section.startTime,
      endTime: section.endTime,
      type: 'typing'
    });
  });

  gameplaySegments.sort((a, b) => a.startTime - b.startTime);

  // A gap starts where everything so far has ended, so a short note inside a long hold
  // doesn't open a break while the hold is still held
  let coveredUntil = -Infinity;
  for (let i = 0; i < gameplaySegments.length - 1; i++) {
    coveredUntil = Math.max(coveredUntil, gameplaySegments[i].endTime);
    const gapStart = coveredUntil;
    const gapEnd = gameplaySegments[i + 1].startTime;
    const gapDuration = gapEnd - gapStart;

    // Keeps every gap with room for the break UI and leaves the rate check to isBreakAtRate,
    // since the live audio rate here would still be the previous play's
    const breakStart = gapStart + 1.5;
    const breakEnd = gapEnd - 3.0;

    if (breakEnd > breakStart) {
      breaks.push({
        startTime: breakStart, endTime: breakEnd, nextNoteTime: gapEnd, gapDuration
      });
    }
  }

  return breaks;
}

// Takes the play's native rate, not the live audio rate, which the watch speed slider changes
export function isBreakAtRate(brk: Break, playbackRate: number | null | undefined): boolean {
  return brk.gapDuration / (playbackRate || 1) > 5.0;
}
