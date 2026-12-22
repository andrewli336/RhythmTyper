// Song select's keys: select plays the difficulty, up and down step through difficulties
// and roll on into the next map, and left and right jump between mapsets

import { useEffect } from 'react';
import { startGame } from './selectionActions';
import { useSettingsCategories } from '../useSetting';
import type { ListEntry } from './useMapSorting';
import type { SelectionScope } from './selectionScope';

// A key aimed at a form control is left to it
// Otherwise the arrow keys' preventDefault would stop an overlay's slider and change the
// song behind it
const isFormControl = (target: EventTarget | null): boolean => !!target && (
  ['INPUT', 'TEXTAREA', 'SELECT'].includes((target as HTMLElement).tagName) || (target as HTMLElement).isContentEditable
);

export const useSelectionShortcuts = ({
  focusedInput,
  maps,
  filteredMaps,
  selectedMap,
  selectedMapId,
  selectedRenderDifficulty,
  selectedDifficulty,
  isDifficultyReadyToPlay,
  backgroundImage,
  isVisible,
  leaderboardScores,
  boardQuery,

  selectDifficulty,
  selectAndPlayMap,
  scrollToMap,
  onSelectMap,
  handleNavigation,

  getMapId
}: SelectionScope): void => {
  const settings = useSettingsCategories('keybinds');

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (!isVisible) return;
      if (focusedInput === 'search') return;
      if (isFormControl(e.target)) return;

      const selectKey = settings.keybinds.select;

      if (e.key === selectKey) {
        e.preventDefault();
        // The same launch as clicking the selected difficulty
        if (isDifficultyReadyToPlay) {
          startGame({
            map: selectedMap,
            diffIndex: selectedDifficulty,
            diffId: selectedRenderDifficulty?.diffId ?? null,
            onSelectMap, backgroundImage, leaderboardScores, boardQuery, handleNavigation
          });
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [
    focusedInput,
    selectedMap,
    selectedRenderDifficulty,
    onSelectMap,
    isDifficultyReadyToPlay,
    selectedDifficulty,
    backgroundImage,
    handleNavigation,
    settings.keybinds.select,
    isVisible,
    leaderboardScores,
    boardQuery
  ]);

  useEffect(() => {
    const handleArrowKeys = (e: KeyboardEvent) => {
      if (!isVisible) return;
      if (focusedInput === 'search') return;
      if (isFormControl(e.target)) return;

      const isVertical = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      const isHorizontal = e.key === 'ArrowRight' || e.key === 'ArrowLeft';
      if (!isVertical && !isHorizontal) return;

      e.preventDefault();
      if (filteredMaps.length === 0) return;
      const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';

      // Sorting by difficulty lists one row per difficulty, the others one per mapset
      const inDifficultyMode = filteredMaps[0]._isDifficultyEntry;

      const moveToCard = (card: ListEntry) => {
        const target = maps.find(b => getMapId(b) === getMapId(card));
        if (!target) return;
        selectAndPlayMap(target, {
          difficultyIndex: card._difficultyIndex,
          diffId: card._selectedDifficulty?.diffId
        });
        scrollToMap(getMapId(target), card._difficultyIndex);
      };

      // `last` is the map's last difficulty as drawn, found by id, since the target is the
      // loader's copy
      const moveToMapset = (row: ListEntry, { last = false }: { last?: boolean } = {}) => {
        const target = maps.find(b => getMapId(b) === getMapId(row));
        if (!target?.difficulties?.length) return;
        const difficultyIndex = last ? target.difficulties.length - 1 : 0;
        selectAndPlayMap(target, last
          ? { difficultyIndex, diffId: row.difficulties?.[difficultyIndex]?.diffId }
          : undefined);
        scrollToMap(getMapId(target), difficultyIndex);
      };

      const current = inDifficultyMode
        ? filteredMaps.findIndex(b =>
          getMapId(b) === selectedMapId && b._difficultyIndex === selectedDifficulty)
        : filteredMaps.findIndex(b => getMapId(b) === selectedMapId);

      // Nothing's selected, or a search or collection hid it, so come in from the far end
      if (!selectedMap || current === -1) {
        const row = filteredMaps[forward ? 0 : filteredMaps.length - 1];
        if (inDifficultyMode) moveToCard(row);
        else moveToMapset(row, { last: e.key === 'ArrowUp' });
        return;
      }

      if (isHorizontal) {
        const step = forward ? 1 : -1;
        if (inDifficultyMode) {
          for (let i = current + step; i >= 0 && i < filteredMaps.length; i += step) {
            if (getMapId(filteredMaps[i]) !== selectedMapId) {
              moveToCard(filteredMaps[i]);
              return;
            }
          }
        } else {
          const row = filteredMaps[current + step];
          if (row) moveToMapset(row);
        }
        return;
      }

      if (inDifficultyMode) {
        const row = filteredMaps[current + (forward ? 1 : -1)];
        if (row) moveToCard(row);
        return;
      }

      const difficultyCount = selectedMap.difficulties?.length || 0;
      const nextDiff = selectedDifficulty + (forward ? 1 : -1);
      if (nextDiff >= 0 && nextDiff < difficultyCount) {
        selectDifficulty(nextDiff);
        scrollToMap(selectedMapId, nextDiff);
        return;
      }
      const row = filteredMaps[current + (forward ? 1 : -1)];
      if (row) moveToMapset(row, { last: !forward });
    };

    window.addEventListener('keydown', handleArrowKeys);
    return () => window.removeEventListener('keydown', handleArrowKeys);
  }, [
    focusedInput,
    maps,
    filteredMaps,
    selectedMap,
    selectedMapId,
    selectedDifficulty,
    selectDifficulty,
    selectAndPlayMap,
    scrollToMap,
    getMapId,
    isVisible
  ]);
};
