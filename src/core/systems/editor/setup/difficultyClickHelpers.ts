// What the difficulty row's controls do, keyed by their scene id (setupTabScene)
import { pickFile } from '../../../../lib/utils/pickFile';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import { getSortedDifficultyItems } from './difficultySortHelpers';
import { centredScrollOffset } from '../../../rendering/canvasDropdown';
import type { StarRatings } from './difficultySortHelpers';
import type { EditorMapData } from '../editorDocument';

// A canvas dropdown being opened: what kind it is and where it hangs
export interface OpenDropdownRequest {
  type: string;
  x: number;
  y: number;
  width: number;
}

// The name dialog's kinds and modes (useEditorDialogs)
type OpenNameDialog = (kind: 'difficulty' | 'bookmark', mode: 'create' | 'rename', fields?: { text?: string; time?: number; targetId?: string }) => void;

export interface DifficultyActionContext {
  mapData: EditorMapData;
  starRatings: StarRatings | null | undefined;
  setOpenDropdown: (dropdown: OpenDropdownRequest | null) => void;
  setDropdownScrollOffset: (offset: number) => void;
  openNameDialog: OpenNameDialog;
  deleteDifficulty: () => void;
  // The imported file is untrusted JSON, and the handler validates it
  handleImportDifficulty?: ((importedData: unknown) => void) | null;
}

type DifficultyAction = (ctx: DifficultyActionContext) => void;

function openDifficultySelector({ mapData, starRatings, setOpenDropdown, setDropdownScrollOffset }: DifficultyActionContext): void {
  setOpenDropdown({
    type: 'difficulty',
    x: UI_ELEMENTS.difficultySelector.x,
    y: UI_ELEMENTS.difficultySelector.y + UI_ELEMENTS.difficultySelector.height,
    width: UI_ELEMENTS.difficultySelector.width
  });

  // Scrolls the dropdown so the selected difficulty is in the middle
  const sortedDiffs = getSortedDifficultyItems(mapData.difficulties, starRatings);
  const selectedIndex = sortedDiffs.findIndex(d => d.value === mapData.currentDifficulty);
  setDropdownScrollOffset(centredScrollOffset(sortedDiffs.length, selectedIndex, true));
}

function importDifficulty({ handleImportDifficulty }: DifficultyActionContext): void {
  pickFile('.json,application/json').then(async (file) => {
    if (!file) return;
    try {
      const importedData: unknown = JSON.parse(await file.text());
      if (handleImportDifficulty) handleImportDifficulty(importedData);
    } catch (error) {
      console.error(error);
      alert('Failed to import difficulty file. Please ensure it\'s a valid JSON file.');
    }
  }).catch((error) => console.error(error));
}

export const DIFFICULTY_ACTIONS: Record<string, DifficultyAction> = {
  'difficulty-selector': openDifficultySelector,
  'difficulty-create': ({ openNameDialog }) => openNameDialog('difficulty', 'create'),
  'difficulty-rename': ({ mapData, openNameDialog }) => openNameDialog('difficulty', 'rename', {
    text: mapData.difficulties[mapData.currentDifficulty].name,
  }),
  // The scene only enables Delete when there's another difficulty to fall back on
  'difficulty-delete': ({ deleteDifficulty }) => deleteDifficulty(),
  'difficulty-import': importDifficulty,
};
