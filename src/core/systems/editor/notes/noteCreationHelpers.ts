// Helpers for making notes and hitsounds in the editor

import { createDefaultTapHitsound, createDefaultHoldHitsound, isHoldHitsound } from '../../../../constants/hitsoundConstants';
import { DEFAULT_LAYER_ID } from '../compose/layerHelpers';
import { generateUniqueId } from '../../../../lib/utils/idGenerator';
import { isPointNote } from '../../../../../shared/noteKinds';
import type { NoteType } from '../../../../../shared/types';
import type { MapNote, NoteHitsound } from '../../../../types/notes';
import { updateOpenDifficulty } from '../editorDocument';
import type { EditorDifficulty, EditorMapData, ObjectId } from '../editorDocument';

type MaybeHitsound = NoteHitsound | null | undefined;

// A hitsound's custom `index` is kept when a tap becomes a hold or back again
// It stays absent when there isn't one
const withIndex = (index: number | undefined): { index?: number } => (index ? { index } : {});

export function createTapHitsoundFromDefault(defaultHitsound: MaybeHitsound): NoteHitsound {
  if (!defaultHitsound) {
    return createDefaultTapHitsound();
  }

  if (defaultHitsound.volume !== undefined) return defaultHitsound;

  if (defaultHitsound.start) {
    return {
      ...createDefaultTapHitsound(),
      volume: defaultHitsound.start.volume || 100,
      sampleSet: defaultHitsound.sampleSet || 'normal',
      sounds: defaultHitsound.start.sounds || createDefaultTapHitsound().sounds,
      ...withIndex(defaultHitsound.start.index ?? defaultHitsound.index)
    };
  }

  return createDefaultTapHitsound();
}

// The tap's volume and sounds become the start, with loop and end from a hold default
export function createHoldHitsoundFromTap(tapHitsound: MaybeHitsound, defaultHitsound: MaybeHitsound = null): NoteHitsound {
  if (!tapHitsound) {
    return defaultHitsound || createDefaultHoldHitsound();
  }
  const sampleSet = tapHitsound.sampleSet || 'normal';
  const baseHold = isHoldHitsound(defaultHitsound) ? defaultHitsound : createDefaultHoldHitsound(sampleSet);
  return {
    ...baseHold,
    ...withIndex(tapHitsound.index),
    start: {
      volume: tapHitsound.volume || 100,
      sounds: tapHitsound.sounds || createDefaultTapHitsound().sounds
    }
  };
}

export function createHitsoundForNoteType(noteType: NoteType, defaultHitsound: MaybeHitsound): NoteHitsound {
  // Every point note keeps a tap's shape (a mine plays nothing, but the panel can show it)
  return isPointNote({ type: noteType })
    ? createTapHitsoundFromDefault(defaultHitsound)
    : defaultHitsound || createDefaultHoldHitsound();
}

export function createNote({ key, startTime, endTime, type, hitsound, layer = DEFAULT_LAYER_ID }: {
  key: string; startTime: number; endTime?: number; type: NoteType; hitsound?: NoteHitsound; layer?: string;
}): MapNote & { id: string; placedAt: number; layer: string } {
  return {
    id: generateUniqueId(),
    key: key.toLowerCase(),
    startTime,
    endTime,
    type,
    placedAt: Date.now(),
    hitsound,
    layer
  };
}

export function addNoteToComposedNotes<D extends Pick<EditorDifficulty, 'composedNotes'>>(difficulty: D, newNote: MapNote): D {
  const composedNotes = [...(difficulty.composedNotes || []), newNote].sort((a, b) => a.startTime - b.startTime);
  return { ...difficulty, composedNotes };
}

// Holds get the full hitsound, and taps its start section when it's hold-shaped
export function applyHitsoundToSelectedNotes(prev: EditorMapData, selectedNotes: ReadonlySet<ObjectId>, newHitsound: NoteHitsound): EditorMapData {
  return updateOpenDifficulty(prev, difficulty => ({
    ...difficulty,
    composedNotes: difficulty.composedNotes!.map(note => {
      if (!selectedNotes.has(note.id)) return note;
      if (note.type === 'hold' || !isHoldHitsound(newHitsound)) return { ...note, hitsound: newHitsound };
      return {
        ...note,
        hitsound: {
          sampleSet: newHitsound.sampleSet,
          volume: newHitsound.start.volume,
          sounds: newHitsound.start.sounds,
          ...withIndex(newHitsound.start.index ?? newHitsound.index)
        }
      };
    }),
  }));
}
