import type { EditorDifficulty, EditorMapData } from '../../core/systems/editor/editorDocument';

type DifficultyPatch = Partial<EditorDifficulty> | null | undefined | false;

// Merges `patch(openDifficulty)` into the open difficulty
// Does nothing when no difficulty is open or the patch returns nothing
export const patchOpenDifficulty = (patch: (difficulty: EditorDifficulty) => DifficultyPatch) =>
  (prev: EditorMapData): EditorMapData => {
    const difficulty = prev.difficulties?.[prev.currentDifficulty];
    const changes = difficulty && patch(difficulty);
    if (!changes) return prev;
    return { ...prev, difficulties: { ...prev.difficulties, [prev.currentDifficulty]: { ...difficulty, ...changes } } };
  };
