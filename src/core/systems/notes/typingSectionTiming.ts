// When a typing section is active (judgment clock) and visible (visual clock), and its opacity

import { applyOffset } from "../timing/timingOffset";
import type { TypingSection } from '../../../../shared/types';

// currentTime MUST be on the judgment clock, since this decides when a section swallows keystrokes
export const findActiveTypingSection = <S extends TypingSection>(
  typingSections: readonly S[], currentTime: number
): S | undefined =>
  typingSections.find(section => currentTime >= section.startTime && currentTime < section.endTime);

// For drawing, on the visual clock, picking the section closest to active when fades overlap
export const findVisibleTypingSection = <S extends TypingSection>(
  typingSections: readonly S[], currentTime: number, fadeDuration: number, offsetMs = 0, playbackRate = 1.0
): S | null => {
  const adjustedCurrentTime = applyOffset(currentTime, offsetMs, playbackRate);

  let bestMatch: S | null = null;
  let bestDistance = Infinity;

  for (const section of typingSections) {
    const visibleStart = section.startTime - fadeDuration;
    const visibleEnd = section.endTime + fadeDuration;

    if (adjustedCurrentTime >= visibleStart && adjustedCurrentTime < visibleEnd) {
      // Pick the section that's active right now if there is one
      if (adjustedCurrentTime >= section.startTime && adjustedCurrentTime < section.endTime) {
        return section;
      }
      // Otherwise pick the section closest to its active period
      const distance = adjustedCurrentTime < section.startTime
        ? section.startTime - adjustedCurrentTime
        : adjustedCurrentTime - section.endTime;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestMatch = section;
      }
    }
  }
  return bestMatch;
};

// currentTime should already be on the visual clock
export const calculateTypingTextOpacity = (section: TypingSection, currentTime: number, fadeDuration: number): number => {
  const { startTime, endTime } = section;

  if (fadeDuration === 0) {
    if (currentTime >= startTime && currentTime <= endTime) {
      return 1.0;
    }
    return 0.0;
  }

  const visibleStart = startTime - fadeDuration;
  const visibleEnd = endTime + fadeDuration;

  if (currentTime < visibleStart || currentTime >= visibleEnd) {
    return 0.0;
  }

  if (currentTime < startTime) {
    const fadeProgress = (currentTime - visibleStart) / fadeDuration;
    return Math.max(0, Math.min(1, fadeProgress));
  }

  if (currentTime > endTime) {
    const fadeProgress = (visibleEnd - currentTime) / fadeDuration;
    return Math.max(0, Math.min(1, fadeProgress));
  }

  return 1.0;
};

// The progress bar doesn't fade in, but fades out with the text's opacity so the two go together
export const calculateTypingProgressBarOpacity = (section: TypingSection, currentTime: number, fadeDuration: number): number => {
  if (currentTime < section.startTime) {
    return 0.0;
  }
  return calculateTypingTextOpacity(section, currentTime, fadeDuration);
};
