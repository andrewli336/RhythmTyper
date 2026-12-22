// The open canvas dropdown, which takes every click while it's open

import { LANGUAGE_OPTIONS } from '../../../../constants/uiConstants';
import { audioManager } from '../../../managers/audioManager';
import { isInsideDropdown, getDropdownItemAt } from '../../../rendering/canvasDropdown';
import { getSortedDifficultyItems } from '../setup/difficultySortHelpers';
import type { Point } from '../../../../constants/ui/editorElements';
import type { EditorDifficulty, EditorMapData, SetMapData } from '../editorDocument';
import type { EditorRef } from '../editorState';
import type { OpenDropdownRequest } from '../setup/difficultyClickHelpers';
import type { StarRatings } from '../setup/difficultySortHelpers';

// In the order they're drawn
export function editorDropdownItems(
  openDropdown: Pick<OpenDropdownRequest, 'type'>, difficulties: Record<string, EditorDifficulty> | null | undefined, starRatings: StarRatings | null | undefined
): readonly { value: string; label: string }[] {
  return openDropdown.type === 'difficulty'
    ? getSortedDifficultyItems(difficulties, starRatings)
    : LANGUAGE_OPTIONS;
}

// True if a dropdown was open, which uses up the click (inside picks, outside closes)
export function handleDropdownClick(coords: Point, {
  editorRef, openDropdown, mapData, starRatings,
  switchDifficulty, setMapData, setOpenDropdown,
}: {
  editorRef: EditorRef;
  openDropdown: OpenDropdownRequest | null;
  mapData: EditorMapData;
  starRatings: StarRatings | null | undefined;
  switchDifficulty: (difficultyId: string) => void;
  setMapData: SetMapData;
  setOpenDropdown: (dropdown: OpenDropdownRequest | null) => void;
}): boolean {
  const info = editorRef.current.dropdown.info;
  if (!openDropdown || !info) return false;

  if (!isInsideDropdown(coords, info)) {
    setOpenDropdown(null);
    return true;
  }

  const clickedItem = getDropdownItemAt(coords, info, editorDropdownItems(openDropdown, mapData.difficulties, starRatings));
  if (clickedItem) {
    audioManager.playButtonsound();
    if (openDropdown.type === 'difficulty') {
      switchDifficulty(clickedItem.value);
    } else if (openDropdown.type === 'language') {
      setMapData(prev => ({
        ...prev,
        metadata: {
          ...prev.metadata,
          language: clickedItem.value
        }
      }));
    }
    setOpenDropdown(null);
  }
  return true;
}
