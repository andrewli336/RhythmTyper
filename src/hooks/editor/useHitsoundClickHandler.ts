import { useCallback } from 'react';
import { getHitsoundElementAt } from "../../core/systems/editor/compose/hitsoundPanel";
import { SAMPLE_SETS, VOLUME_STEP, isHoldHitsound } from '../../constants/hitsoundConstants';
import { applyHitsoundToSelectedNotes } from '../../core/systems/editor/notes/noteCreationHelpers';
import { CANVAS_WIDTH } from '../../constants/uiConstants';
import hitsoundManager from '../../core/managers/hitsoundManager';
import type { Point } from '../../constants/ui/editorElements';
import type { EditorAudioState, Selection, SetMapData, StateSetter } from '../../core/systems/editor/editorDocument';
import type { HitsoundPart, NoteHitsound } from '../../types/notes';

interface HitsoundClickHandlerOptions {
  editorHitsound: NoteHitsound | null;
  selectedNotes: Selection;
  setEditorHitsound: StateSetter<NoteHitsound | null>;
  setDefaultHitsound: StateSetter<NoteHitsound>;
  setMapData: SetMapData;
}

// A hold hitsound's start, hold or end, looked up by the name the panel gives it
type HitsoundSection = HitsoundPart & { sampleSet?: string; loop?: string };
type SectionedHitsound = NoteHitsound & Record<string, HitsoundSection | undefined>;

export const useHitsoundClickHandler = ({
  editorHitsound, selectedNotes, setEditorHitsound, setDefaultHitsound, setMapData,
}: HitsoundClickHandlerOptions) => {
  const handleHitsoundClick = useCallback((coords: Point, audioState: Pick<EditorAudioState, 'duration'>) => {
    if (!editorHitsound || audioState.duration <= 0) return false;
    const sections = editorHitsound as SectionedHitsound;

    // The panel edits the selected notes' hitsound, or the next note's if nothing is selected
    const commit = (newHitsound: NoteHitsound) => {
      setEditorHitsound(newHitsound);
      if (selectedNotes.size === 0) setDefaultHitsound(newHitsound);
      else setMapData(prev => applyHitsoundToSelectedNotes(prev, selectedNotes, newHitsound));
    };

    const isHoldNote = isHoldHitsound(editorHitsound);
    const hitsoundElement = getHitsoundElementAt(coords.x, coords.y, CANVAS_WIDTH, isHoldNote);

    if (!hitsoundElement) return false;

    if (hitsoundElement.type === 'sampleSet') {
      const sets = Object.values(SAMPLE_SETS);
      const currentIndex = sets.indexOf(editorHitsound.sampleSet as typeof sets[number]);
      const nextIndex = (currentIndex + 1) % sets.length;
      const newSampleSet = sets[nextIndex];

      let newHitsound: NoteHitsound = { ...editorHitsound, sampleSet: newSampleSet };
      if (isHoldNote && newHitsound.hold) {
        newHitsound = {
          ...newHitsound,
          hold: { ...newHitsound.hold, loop: newSampleSet }
        };
      }

      commit(newHitsound);
      return true;
    }

    if (hitsoundElement.type === 'volumeSlider') {
      // Any drag already ended on mouseup, so this sets the value once from the drawn width
      const clickPercent = Math.max(0, Math.min(1, hitsoundElement.x / hitsoundElement.width));
      const rawVolume = Math.round(clickPercent * 100);
      const snappedVolume = Math.round(rawVolume / VOLUME_STEP) * VOLUME_STEP;

      let newHitsound: NoteHitsound;
      if (isHoldNote && hitsoundElement.section) {
        newHitsound = {
          ...editorHitsound,
          [hitsoundElement.section]: {
            ...sections[hitsoundElement.section],
            volume: snappedVolume
          }
        };
      } else {
        newHitsound = { ...editorHitsound, volume: snappedVolume };
      }

      commit(newHitsound);
      return true;
    }

    if (hitsoundElement.type === 'hitsound') {
      let newHitsound: NoteHitsound | undefined;
      if (isHoldNote && hitsoundElement.section && hitsoundElement.section !== 'hold') {
        newHitsound = {
          ...editorHitsound,
          [hitsoundElement.section]: {
            ...sections[hitsoundElement.section],
            sounds: {
              ...sections[hitsoundElement.section]!.sounds,
              [hitsoundElement.hitsound]: !sections[hitsoundElement.section]!.sounds![hitsoundElement.hitsound]
            }
          }
        };
      } else if (editorHitsound.sounds) {
        newHitsound = {
          ...editorHitsound,
          sounds: {
            ...editorHitsound.sounds,
            [hitsoundElement.hitsound]: !editorHitsound.sounds[hitsoundElement.hitsound]
          }
        };
      }

      if (newHitsound) {
        const isEnabling = isHoldNote && hitsoundElement.section && hitsoundElement.section !== 'hold'
          ? !sections[hitsoundElement.section]!.sounds![hitsoundElement.hitsound]
          : !editorHitsound.sounds![hitsoundElement.hitsound];

        if (isEnabling && hitsoundManager.audioContext) {
          const inSection = isHoldNote && !!hitsoundElement.section;
          const section = inSection ? sections[hitsoundElement.section!] : undefined;
          const sampleSet = (inSection && section?.sampleSet) || editorHitsound.sampleSet;
          const volume = (inSection ? section?.volume : editorHitsound.volume) || 100;
          const index = inSection ? section?.index ?? editorHitsound.index : editorHitsound.index;
          hitsoundManager.playHitsound(sampleSet!, hitsoundElement.hitsound, volume, 0, { index });
        }

        commit(newHitsound);
      }
      return true;
    }

    return false;
  }, [editorHitsound, selectedNotes, setEditorHitsound,
      setDefaultHitsound, setMapData]);

  return { handleHitsoundClick };
};

export type HitsoundClickHandler = ReturnType<typeof useHitsoundClickHandler>;
