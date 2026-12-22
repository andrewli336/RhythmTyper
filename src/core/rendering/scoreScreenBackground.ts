// The results screen's background, video and overlay, never dimmer than the minimum opacity

import { easeOutCubic } from '../../lib/utils/ui/animateValue';

export const SCORE_SCREEN_ENTRANCE_MS = 800;

// Counting the overlay
const SCORE_SCREEN_MIN_BACKGROUND_OPACITY = 0.3;

const SCORE_SCREEN_OVERLAY_OPACITY = 0.4;

// The entrance's eased progress, 0..1 (0 while it isn't shown)
export function scoreScreenProgress(shownAt: number | null, now: number): number {
  if (shownAt === null) return 0;
  return easeOutCubic(Math.min(Math.max((now - shownAt) / SCORE_SCREEN_ENTRANCE_MS, 0), 1));
}

export function scoreScreenBackground({ imageOpacity, videoOpacity, progress }: {
  imageOpacity: number; videoOpacity: number; progress: number;
}): { imageOpacity: number; videoOpacity: number; overlayOpacity: number } {
  // The overlay lets (1 - its opacity) of whatever's under it show through
  const minUnderOverlay = SCORE_SCREEN_MIN_BACKGROUND_OPACITY / (1 - SCORE_SCREEN_OVERLAY_OPACITY);
  const target = Math.max(imageOpacity, videoOpacity, minUnderOverlay);
  return {
    imageOpacity: imageOpacity + (target - imageOpacity) * progress,
    videoOpacity: videoOpacity * (1 - progress),
    overlayOpacity: SCORE_SCREEN_OVERLAY_OPACITY * progress
  };
}
