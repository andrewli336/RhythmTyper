// The editor timeline's visible window, which the renderer, bookmark hit-test and seeking must
// all read from here, or a seek lands somewhere other than where you clicked

// In seconds
export interface TimelineWindow {
  startTime: number;
  endTime: number;
  visibleDuration: number;
}

// In seconds, where zoom 1 shows the whole song and above 1 centres on the playhead
export function timelineWindowAt(currentTime: number, duration: number, zoom = 1): TimelineWindow {
  const visibleDuration = duration / zoom;
  let startTime: number, endTime: number;

  if (zoom > 1) {
    const halfVisible = visibleDuration / 2;
    startTime = currentTime - halfVisible;
    endTime = currentTime + halfVisible;
    if (startTime < 0) {
      startTime = 0;
      endTime = Math.min(visibleDuration, duration);
    } else if (endTime > duration) {
      endTime = duration;
      startTime = Math.max(0, endTime - visibleDuration);
    }
  } else {
    startTime = 0;
    endTime = duration;
  }

  return { startTime, endTime, visibleDuration };
}

// The timeline's key badges, whose ring is drawn inside them; a hold's bar and a block's fill
// are the badge's width minus the ring on each side
export interface ChordLabelMetrics {
  size: number;
  gap: number;
  pad?: number;
  ring: number;
}

export const CHORD_LABEL: ChordLabelMetrics = { size: 24, gap: 2, pad: 3, ring: 2.5 };
