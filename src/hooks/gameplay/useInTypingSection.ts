// Whether playback is in a typing section, for React overlays
// It's polled because activeTypingState is set from many places, and a callback would miss
// a new one
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/managers/audioManager';
import { visualTime } from '../../core/play/gameClocks';
import type { MapTypingSection } from '../../types/notes';

const POLL_MS = 200;

// typingSections are in playback time, with mods applied
// leadInSeconds turns this true that much early, so a CSS fade of the same length finishes
// just as the section starts
export function useInTypingSection(
  typingSections: readonly MapTypingSection[],
  enabled: boolean,
  leadInSeconds = 0,
  isReplayMode = false,
): boolean {
  const [inSection, setInSection] = useState(false);

  useEffect(() => {
    if (!enabled || typingSections.length === 0) {
      setInSection(false);
      return;
    }
    const id = setInterval(() => {
      // The visual clock, since this has to agree with what's drawn, not the input window
      const t = visualTime(audioManager.getCurrentTime(), { isReplayMode });
      const active = typingSections.some(s => t >= s.startTime - leadInSeconds && t <= s.endTime);
      setInSection(prev => (prev === active ? prev : active)); // idle ticks don't re-render
    }, POLL_MS);
    return () => clearInterval(id);
  }, [enabled, typingSections, leadInSeconds, isReplayMode]);

  return inSection;
}
