// How the song select list moves

import { animateValue } from '../../../lib/utils/ui/animateValue';

// Where a centred card sits on screen: 53% of the way down, a little below the actual centre
const LIST_CENTER_FRACTION = 0.53;

const SCROLL_DURATION_MS = 200;

// How far the centring line is from the top of the list area
export const offsetFromListTop = (listY: number): number =>
  window.innerHeight * LIST_CENTER_FRACTION - listY;

// The minimum is negative so the first card can sit on the centring line
export const scrollBounds = (totalHeight: number, listY: number): { minScroll: number; maxScroll: number } => {
  const offset = offsetFromListTop(listY);
  return { minScroll: -offset, maxScroll: Math.max(0, totalHeight - offset) };
};

// Only one animation may drive the scroll position, so a new one replaces the old one
// Otherwise they'd fight every frame, for example while an arrow key is held
let cancelRunning: (() => void) | null = null;

// Stops the running scroll animation, for when the player takes over the scroll
export const cancelScrollAnimation = (): void => {
  cancelRunning?.();
  cancelRunning = null;
};

export const animateScrollTo = (from: number, to: number, setScrollOffset: (value: number) => void, onDone?: () => void): (() => void) => {
  cancelScrollAnimation();
  const cancel = animateValue({
    from, to, duration: SCROLL_DURATION_MS, onStep: setScrollOffset,
    onDone: () => {
      if (cancelRunning === cancel) cancelRunning = null;
      onDone?.();
    }
  });
  cancelRunning = cancel;
  return cancel;
};

// Centres the whole list when there's no selected card, for example when a search hid it
// A list too tall to centre starts at the top
export const centredListScroll = (totalHeight: number, listY: number): number =>
  Math.min(0, totalHeight / 2 - offsetFromListTop(listY));

// Overscroll resistance, used by both the list and the leaderboard
export const rubberBand = (value: number, min: number, max: number, maxOverscroll: number, strength = 0.5): number => {
  const damped = (overscroll: number) =>
    maxOverscroll * (1 - Math.exp(-overscroll / maxOverscroll * strength));

  if (value < min) return min - damped(min - value);
  if (value > max) return max + damped(value - max);
  return value;
};
