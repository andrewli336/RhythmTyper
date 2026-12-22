import { createDefaultLayers } from '../compose/layerHelpers';
import { withEditorAudio } from '../editorFiles';
import { withoutBlock } from '../../notes/blocks';
import { kindOf } from '../../../../../shared/noteKinds';
import { burstKeys } from '../../../../../shared/bursts';
import { CUSTOM_OPTIONS, isCustomKeyNote } from './customOptions';
import type { MapNote } from '../../../../types/notes';
import type { CustomOptionFlag } from './customOptions';
import { updateOpenDifficulty } from '../editorDocument';
import type { EditorBurst, EditorDifficulty, EditorMapData } from '../editorDocument';

type MapUpdate = (prev: EditorMapData) => EditorMapData;

export const toggleExplicit: MapUpdate = (prev) => ({
  ...prev,
  metadata: { ...prev.metadata, explicit: !prev.metadata.explicit }
});

export const toggleLayers: MapUpdate = (prev) => updateOpenDifficulty(prev, diff => ({
  ...diff,
  layersEnabled: !diff.layersEnabled,
  layers: diff.layers?.length ? diff.layers : createDefaultLayers(),
}));

// Turning Custom off turns every option off with it
// It also removes every note only Custom allows, including bursts, blocks and catch ends on holds
export const toggleCustomKeys: MapUpdate = (prev) => updateOpenDifficulty(prev, diff => {
  if (!diff.customKeysEnabled) return { ...diff, customKeysEnabled: true, numberRowEnabled: true };
  const updatedDiff: EditorDifficulty = { ...diff, customKeysEnabled: false };
  for (const option of CUSTOM_OPTIONS) updatedDiff[option.flag] = false;
  const composedNotes = (diff.composedNotes || []).filter(n => !isCustomKeyNote(n) && !kindOf(n)?.custom);
  return { ...updatedDiff, composedNotes: composedNotes.map(withoutCustomParts), bursts: [] };
});

const withoutCustomParts = (note: MapNote): MapNote => {
  if (note.block === undefined && !note.catchStart && !note.catchEnd) return note;
  const { catchStart: _start, catchEnd: _end, ...rest } = withoutBlock(note);
  return rest;
};

// One Custom option by its flag; turning it off removes the notes it `strips`
export const toggleCustomOption = (flag: CustomOptionFlag): MapUpdate => (prev) => updateOpenDifficulty(prev, diff => {
  const strips = CUSTOM_OPTIONS.find(o => o.flag === flag)?.strips;
  const updatedDiff = { ...diff, [flag]: !diff[flag] };
  if (!diff[flag] || !strips) return updatedDiff;
  return {
    ...updatedDiff,
    composedNotes: (diff.composedNotes || []).filter(n => !strips(n)),
    ...(diff.bursts ? { bursts: withoutKeys(diff.bursts, strips) } : {}),
  };
});

// Takes the stripped keys out of each burst and drops any burst left with none
// A key left on a burst would turn the option back on at upload and on the next load
function withoutKeys(bursts: EditorBurst[], strips: (note: { key: string }) => boolean): EditorBurst[] {
  const kept: EditorBurst[] = [];
  for (const burst of bursts) {
    const keys = burstKeys(burst);
    const left = keys.filter(key => !strips({ key }));
    if (left.length === keys.length) kept.push(burst);
    else if (left.length > 0) kept.push({ ...burst, key: left[0], keys: left });
  }
  return kept;
}

// Set on the song the open difficulty plays, its own or else the mapset's, and stored in ms
export const setPreviewTime = (currentTimeSeconds: number): MapUpdate => (prev) =>
  withEditorAudio(prev, { previewTime: Math.round(currentTimeSeconds * 1000) });

export const playPreviewTime = (previewTimeMs: number, audioManager: { seekTo: (time: number) => unknown; isPlaying: boolean; play: () => unknown }): void => {
  audioManager.seekTo(previewTimeMs / 1000);
  if (!audioManager.isPlaying) audioManager.play();
};
