import { audioManager } from '../../managers/audioManager';
import { timelineWindowAt } from '../../systems/editor/timeline/timelineLayout';

// Shared by the renderer and hit-testing, so they never drift apart
export const getTimelineWindow = (audioState: { duration?: number } | null | undefined, timelineZoom = 1) => {
  const duration = audioState?.duration || 0;
  const currentTime = audioManager.getCurrentTime() || 0;
  return timelineWindowAt(currentTime, duration, timelineZoom);
};
