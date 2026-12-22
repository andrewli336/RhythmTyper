// Checks a map's hitsounds are loaded, and loads the hold loops if a note needs one
import { getHitsoundBasename, isNumberedHitsoundBasename, HOLD_LOOP_SOUNDS } from '../../../constants/hitsoundConstants';
import { hasTapHitsound } from '../../../../shared/noteKinds';
import type { HitsoundManager } from '../hitsoundManager';
import type { MapNote } from '../../../types/notes';

export async function preloadMapHitsounds(m: HitsoundManager, notes: readonly MapNote[] | null | undefined) {
  if (!notes || notes.length === 0) return;

  const requiredHitsounds = new Set<string>();
  let needsHoldLoops = false;
  const addEnabled = (sampleSet: string | undefined, sounds: Record<string, boolean>, index: number | undefined) => {
    Object.entries(sounds).forEach(([hitsoundType, enabled]) => {
      if (enabled) requiredHitsounds.add(getHitsoundBasename(sampleSet!, hitsoundType, index));
    });
  };

  notes.forEach(note => {
    if (note.hitsound) {
      const { sampleSet } = note.hitsound;

      if (hasTapHitsound(note) && note.hitsound.sounds) {
        addEnabled(sampleSet, note.hitsound.sounds, note.hitsound.index);
      } else if (note.type === 'hold') {
        if (note.hitsound.start && note.hitsound.start.sounds) {
          addEnabled(sampleSet, note.hitsound.start.sounds, note.hitsound.start.index ?? note.hitsound.index);
        }
        if (note.hitsound.end && note.hitsound.end.sounds) {
          addEnabled(sampleSet, note.hitsound.end.sounds, note.hitsound.end.index ?? note.hitsound.index);
        }
        if (note.hitsound.hold && note.hitsound.hold.loop) {
          const loopType = note.hitsound.hold.loop;
          if (loopType !== HOLD_LOOP_SOUNDS.SILENT
              && !m.holdLoopSounds.has(loopType) && !m.defaultHoldLoops.has(loopType)) {
            needsHoldLoops = true;
          }
        }
      }
    }
  });

  if (needsHoldLoops && !m._preloadingLoops) {
    m._preloadingLoops = true;
    try {
      await m.loadHoldLoopSounds();
    } catch (error) {
      console.error(error);
    }
    m._preloadingLoops = false;
  }

  const missingHitsounds: string[] = [];
  requiredHitsounds.forEach(basename => {
    // Numbered files only ever come from the map
    if (isNumberedHitsoundBasename(basename)) {
      if (!m.customHitsounds.has(basename)) missingHitsounds.push(basename);
      return;
    }
    if (!m.defaultHitsounds.has(basename) && !m.customHitsounds.has(basename)) {
      missingHitsounds.push(basename);
    }
  });

  if (missingHitsounds.length > 0) {
    console.warn(`Hitsounds required by this map are unavailable: ${missingHitsounds.join(', ')}`);
  }
}
