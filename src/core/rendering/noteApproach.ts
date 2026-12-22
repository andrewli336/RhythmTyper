// The note approach and fade maths, shared by gameplay and the editor's compose view

import settingsManager from "../managers/settingsManager";
import { applyOffset } from "../systems/timing/timingOffset";
import { applyApproachEasing, STEPPED_EASING } from "../systems/notes/approachEasing";
import { resolveBeatGrid, steppedBeatProgress } from "../systems/notes/beatGrid";
import { isPointNote } from '../../../shared/noteKinds';
import type { BeatGrid } from "../systems/notes/beatGrid";
import type { NoteWithMetadata } from "../systems/gameplay/noteStatus";
import type { TimingPoint } from "../../types/notes";

export type TapApproach =
  | { shouldShow: false }
  | { shouldShow: true; size: number; opacity: number };

export type HoldPhase = 'beforeApproach' | 'approach' | 'approachRelease' | 'hold' | 'holdRelease' | 'afterRelease';

// A visible hold's two shapes, as scales of its key
// With reverse approach a negative innerRadius is the radius of a mask
export interface HoldApproachProps {
  shouldShow: true;
  outerRadius: number;
  innerRadius: number;
  opacity: number;
  phase: HoldPhase;
  hiddenOuter: number;
  hiddenInner: number;
}

export type HoldApproach = { shouldShow: false } | HoldApproachProps;

interface TapApproachArgs {
  note: Pick<NoteWithMetadata, 'startTime' | 'placedAt' | 'hitTime'>;
  currentTime: number;
  approachTime?: number;
  audioOffset?: number;
  reverseApproach?: boolean;
  playbackRate?: number;
  beatGrid?: BeatGrid | null;
  ignoreHidden?: boolean;
}

interface HoldApproachArgs {
  note: Pick<NoteWithMetadata, 'startTime' | 'endTime' | 'placedAt' | 'actualHitTime' | 'releaseTime' | 'releasedWithMiss'>;
  currentTime: number;
  approachTime?: number;
  audioOffset?: number;
  reverseApproach?: boolean;
  isActive?: boolean;
  playbackRate?: number;
  beatGrid?: BeatGrid | null;
}

// The easing curve for the approach circle's size (not for opacity or the Hidden fade)
const getApproachEasing = () => settingsManager.get('visual.approachEasing');

export const getNoteFadeDuration = () => settingsManager.get('visual.noteFadeDuration');

// Back easing can overshoot past the key, so radii that must be real are kept at 0 or more
// skinHoldApproach does the same for a hold's outer ring
const floorRadius = (v: number) => Math.max(0, v);

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// Stepped ("Metronome") easing locks onto the song's beat grid when there's timing data
const easeProgress = (elapsed: number, approachTime: number, now: number, beatGrid: BeatGrid | null) => {
  const easingId = getApproachEasing();
  if (easingId === STEPPED_EASING && beatGrid) {
    return steppedBeatProgress(elapsed, approachTime, now - beatGrid.anchor, beatGrid.stepSeconds);
  }
  return applyApproachEasing(elapsed / approachTime, easingId);
};

// Renderers call this once per frame, since resolveBeatGrid re-sorts the timing points
export const resolveApproachBeatGrid = (timingPoints: readonly TimingPoint[] | null | undefined, atTime: number, approachTime: number): BeatGrid | null => (
  getApproachEasing() === STEPPED_EASING
    ? resolveBeatGrid(timingPoints, atTime, approachTime)
    : null
);

// `ignoreHidden` is for editor hit-testing, where a note Hidden faded out stays selectable
export const calculateTapNoteApproach = ({
  note, currentTime, approachTime = 1.0, audioOffset = 0, reverseApproach = false,
  playbackRate = 1.0, beatGrid = null, ignoreHidden = false
}: TapApproachArgs): TapApproach => {
  const hiddenOn = !ignoreHidden && settingsManager.get('visual.hiddenApproach');
  const { startTime, placedAt, hitTime } = note;
  const now = applyOffset(currentTime, audioOffset, playbackRate);
  const timeDiff = startTime - now;

  // Fade durations scale with playbackRate (real time to audio time)
  const fadeDuration = getNoteFadeDuration() * playbackRate;
  if (timeDiff > approachTime || timeDiff < -fadeDuration) {
    return { shouldShow: false };
  }

  // Don't show the approach circle for notes you just placed (unless you're scrubbing back)
  if (placedAt && (Date.now() - placedAt < 2000) && timeDiff > approachTime * 0.8) {
    return { shouldShow: false };
  }

  let size: number, opacity: number;
  if (hitTime !== undefined && hitTime < startTime) {
    size = 1.0;
    opacity = 1.0 - Math.min(1.0, (now - hitTime) / fadeDuration);
  } else if (timeDiff > 0) {
    const elapsed = approachTime - timeDiff;
    // The size follows the eased curve; opacity and the Hidden fade stay linear
    const easedProgress = easeProgress(elapsed, approachTime, now, beatGrid);
    const startScale = settingsManager.get('visual.approachCircleStartScale');
    size = reverseApproach ? easedProgress : startScale - ((startScale - 1.0) * easedProgress);
    opacity = Math.min(1.0, elapsed / (settingsManager.get('visual.noteFadeInDuration') * playbackRate));
    if (hiddenOn) {
      opacity *= Math.max(0, 1 - (elapsed / approachTime) / settingsManager.get('visual.hiddenFadePoint'));
    }
  } else {
    // With Hidden, only once the note was hit, or the circle appears out of nowhere
    if (hiddenOn && hitTime === undefined) {
      return { shouldShow: false };
    }
    size = 1.0;
    opacity = 1.0 - Math.min(1.0, Math.abs(timeDiff) / fadeDuration);
  }

  return {
    shouldShow: true,
    size: floorRadius(size),
    opacity: clamp01(opacity)
  };
};

// The Hidden fade, from 0 to 1, for one of a hold's shapes
// It's measured in scale rather than time, since the two shapes move differently
// It's the tap fade rewritten for scale, so don't try to merge the two
const hiddenShapeFade = (scale: number, fadePoint: number, startScale: number, reverse: boolean) => {
  if (reverse) return clamp01(1 - scale / fadePoint);

  const fadeScale = startScale * (1 - fadePoint) + fadePoint;
  const span = startScale - fadeScale;   // === fadePoint * (startScale - 1)
  // A zero span (startScale 1.0) would give NaN
  if (span <= 0) return 1;

  return clamp01((scale - fadeScale) / span);
};

// Reverse grows the outer from 0 to 1.0, with a negative inner as a mask radius
export const calculateHoldNoteApproach = ({
  note, currentTime, approachTime = 1.0, audioOffset = 0, reverseApproach = false,
  isActive = false, playbackRate = 1.0, beatGrid = null
}: HoldApproachArgs): HoldApproach => {
  const { startTime, endTime, placedAt, actualHitTime, releaseTime, releasedWithMiss } = note;
  const now = applyOffset(currentTime, audioOffset, playbackRate);

  // releaseTime is on the visual clock, and only a good early release ends the note there
  const wasReleasedEarly = releaseTime !== undefined && releaseTime < endTime!;
  const goodEarlyRelease = wasReleasedEarly && !releasedWithMiss;
  const releaseEnd = goodEarlyRelease ? releaseTime! : endTime!;
  const approachStart = startTime - approachTime;
  const releaseStart = releaseEnd - approachTime;
  // The fade starts the moment the note ends, so nothing sits at the final radius
  const fadeOutDuration = getNoteFadeDuration() * playbackRate;

  // Normal mode shows the note one approachTime early so it can fade in
  const earliestShowTime = reverseApproach ? approachStart : approachStart - approachTime;
  if (now < earliestShowTime || now > releaseEnd + fadeOutDuration) {
    return { shouldShow: false };
  }

  // Don't show the approach circle for notes you just placed (unless you're scrubbing back)
  if (placedAt && (Date.now() - placedAt < 2000) && now < approachStart + (approachTime * 0.8)) {
    return { shouldShow: false };
  }

  // A hold missed on an early release stays dimmed from the release until it fades out
  const baseOpacity = releasedWithMiss ? 0.5 : 1.0;
  let opacity: number;
  if (now < startTime) {
    const fadeInDuration = settingsManager.get('visual.noteFadeInDuration') * playbackRate;
    opacity = now < approachStart ? 0.0
      : now < approachStart + fadeInDuration ? (now - approachStart) / fadeInDuration
      : 1.0;
  } else if (now <= endTime!) {
    opacity = releasedWithMiss && wasReleasedEarly && now >= releaseTime! ? 0.5 : 1.0;
  } else {
    const timeAfterEnd = now - releaseEnd;
    opacity = timeAfterEnd <= 0 ? baseOpacity
      : timeAfterEnd <= fadeOutDuration ? baseOpacity - (baseOpacity * (timeAfterEnd / fadeOutDuration))
      : 0.0;
  }

  const hiddenOn = settingsManager.get('visual.hiddenApproach');
  const startScale = settingsManager.get('visual.approachCircleStartScale');
  // Short holds can be approaching and releasing at the same time
  const releaseProgress = now >= releaseStart && now < releaseEnd
    ? easeProgress(now - releaseStart, approachTime, now, beatGrid)
    : null;
  const inRelease = releaseProgress !== null;
  let outerRadius: number, innerRadius: number, phase: HoldPhase;

  if (now < approachStart) {
    phase = 'beforeApproach';
    outerRadius = startScale;
    innerRadius = startScale;
  } else if (now < startTime && !(wasReleasedEarly && now >= releaseEnd)) {
    phase = inRelease ? 'approachRelease' : 'approach';
    const approachProgress = easeProgress(now - approachStart, approachTime, now, beatGrid);
    if (reverseApproach) {
      outerRadius = approachProgress;
      innerRadius = inRelease ? -releaseProgress! : 0.0;
    } else {
      // Check isActive first, since actualHitTime can lag a frame behind
      const wasHitEarly = (isActive && now < startTime) ||
                          (actualHitTime !== undefined && actualHitTime < startTime);
      outerRadius = inRelease ? startScale - (releaseProgress! * (startScale - 1.0)) : startScale;
      innerRadius = wasHitEarly ? 1.0 : floorRadius(startScale - ((startScale - 1.0) * approachProgress));
    }
  } else if (now < releaseEnd) {
    phase = 'hold';
    if (reverseApproach) {
      outerRadius = 1.0;
      // Negative means a mask radius (0 to -1, or past -1 with a curve that overshoots)
      innerRadius = inRelease ? -releaseProgress! : 0.0;
    } else {
      if (inRelease) phase = 'holdRelease';
      // A good early release snaps to 1.0; a missed one keeps shrinking
      outerRadius = !inRelease ? startScale
        : goodEarlyRelease ? 1.0
        : startScale - (releaseProgress! * (startScale - 1.0));
      innerRadius = 1.0; // The inner stays at key size and never shrinks below it
    }
  } else {
    phase = 'afterRelease';
    outerRadius = 1.0;
    innerRadius = 0.0;

    // With Hidden, only show it if the note was actually interacted with
    if (hiddenOn && releaseTime === undefined && actualHitTime === undefined) {
      return { shouldShow: false };
    }
  }

  // Hidden is applied here so everything that reads a hold's approach gets it
  // It's skipped after a release, so the hit feedback still flashes
  let hiddenOuter = 1;
  let hiddenInner = 1;
  if (hiddenOn && phase !== 'afterRelease') {
    const fadePoint = settingsManager.get('visual.hiddenFadePoint');
    hiddenOuter = hiddenShapeFade(outerRadius, fadePoint, startScale, reverseApproach);
    // innerRadius is negative in reverse mode, where it means a mask radius
    hiddenInner = hiddenShapeFade(Math.abs(innerRadius), fadePoint, startScale, reverseApproach);
  }

  return {
    shouldShow: true,
    outerRadius,
    innerRadius,
    opacity: clamp01(opacity),
    phase,
    hiddenOuter,
    hiddenInner
  };
};

// No beatGrid, since only .opacity gets read and easing only affects size
export const calculateConditionalKeyOpacity = (
  keyNotes: readonly NoteWithMetadata[], currentTime: number, approachTime: number, audioOffset: number,
  reverseApproach: boolean, playbackRate = 1.0
): number => {
  let closestNoteOpacity = 0;
  for (const note of keyNotes) {
    if (isPointNote(note)) {
      const circleProps = calculateTapNoteApproach({ note, currentTime, approachTime, audioOffset, reverseApproach, playbackRate });
      if (circleProps.shouldShow) closestNoteOpacity = Math.max(closestNoteOpacity, circleProps.opacity);
    } else if (note.type === 'hold') {
      const holdProps = calculateHoldNoteApproach({ note, currentTime, approachTime, audioOffset, reverseApproach, playbackRate });
      // The min picks whichever shape is moving, which equals the tap fade
      if (holdProps.shouldShow) closestNoteOpacity = Math.max(closestNoteOpacity, holdProps.opacity * Math.min(holdProps.hiddenOuter, holdProps.hiddenInner));
    }
  }
  return closestNoteOpacity;
};
