import { useCallback } from 'react';
import { importMapFile, openMapperProfile, startGame } from './selectionActions';
import { SORT_OPTIONS, BOARD_SORT_OPTIONS } from '../../ui/features/selection/selectionConstants';
import { replayLastMouseMove } from './lastMouse';
import { canvasPoint } from './canvasPoint';
import type { SelectionMap, SelectionScope } from './selectionScope';

// What a left click on the selection canvas does, by the element under it
export const useSelectionClick = ({
  canvas, canvasRef, getElementAtPosition, keyboardModalOpen, showMods, setShowMods,
  focusedInput, setFocusedInput, showSortDropdown, setShowSortDropdown,
  showCollectionDropdown, setShowCollectionDropdown, collections, setSortBy,
  setSelectedCollection, leaderboardScores, boardQuery, setLeaderboardMode,
  setLeaderboardSort, showBoardSortDropdown, setShowBoardSortDropdown, setBoardModsOnly,
  setSelectedScore, setShowScoreOverlay, mapById, filteredMaps, selectedMap,
  selectedMapId, selectedDifficulty, selectDifficulty, isDifficultyReadyToPlay,
  setUploadedMapId, pickRandomMap, selectAndPlayMap, scrollToMap, onSelectMap, onNavigate,
  handleNavigation, onMapDownloaded, backgroundImage, isVisible, error, getMapId
}: SelectionScope & { pickRandomMap: () => void }): ((e: MouseEvent) => void) => {
  const handleClick = useCallback((e: MouseEvent) => {
    if (!canvas) return;

    if (keyboardModalOpen || showMods) return;

    // Hit-test right away so we use the current scroll, not an old hover state
    const { x, y } = canvasPoint(canvas, e);
    const clickedElement = getElementAtPosition(x, y);

    // Up here because most of the branches below return early
    const isBoardSortClick = typeof clickedElement === 'string' && clickedElement.startsWith('board-sort-');
    if (showBoardSortDropdown && !isBoardSortClick) {
      setShowBoardSortDropdown(false);
    }

    if (clickedElement === 'home') {
      handleNavigation('menu');
      return;
    }

    if (clickedElement === 'mods') {
      setShowMods(true);
      return;
    }

    if (clickedElement === 'random') {
      pickRandomMap();
      return;
    }

    if (clickedElement === 'uploadRtm') {
      void importMapFile({ setUploadedMapId, onMapDownloaded });
      return;
    }

    if (clickedElement === 'search') {
      setFocusedInput('search');
      return;
    }

    if (focusedInput === 'search') {
      setFocusedInput(null);
    }

    if (clickedElement === 'leaderboard-global') {
      setLeaderboardMode('global');
      return;
    }

    if (clickedElement === 'leaderboard-local') {
      setLeaderboardMode('local');
      return;
    }

    if (clickedElement === 'board-mods-toggle') {
      setBoardModsOnly(on => !on);
      return;
    }

    if (clickedElement === 'board-sort-dropdown') {
      setShowBoardSortDropdown(!showBoardSortDropdown);
      setShowSortDropdown(false);
      setShowCollectionDropdown(false);
      return;
    }

    if (typeof clickedElement === 'string' && clickedElement.startsWith('board-sort-option-')) {
      const option = BOARD_SORT_OPTIONS[parseInt(clickedElement.split('-')[3])];
      if (option) setLeaderboardSort(option.value);
      setShowBoardSortDropdown(false);
      return;
    }

    if (typeof clickedElement === 'string' && clickedElement.startsWith('leaderboard-')) {
      const scoreIndex = parseInt(clickedElement.split('-')[1]);
      const score = leaderboardScores[scoreIndex];
      if (score) {
        setSelectedScore(score);
        setShowScoreOverlay(true);
      }
      return;
    }

    if (clickedElement === 'mapper') {
      void openMapperProfile(selectedMap, onNavigate);
      return;
    }

    if (clickedElement === 'sort-dropdown') {
      setShowSortDropdown(!showSortDropdown);
      setShowCollectionDropdown(false);
      return;
    }

    if (typeof clickedElement === 'string' && clickedElement.startsWith('sort-option-')) {
      const optionIndex = parseInt(clickedElement.split('-')[2]);
      const selectedOption = SORT_OPTIONS[optionIndex];
      if (selectedOption) {
        setSortBy(selectedOption.value);
        setShowSortDropdown(false);
      }
      return;
    }

    if (clickedElement === 'collection-dropdown') {
      setShowCollectionDropdown(!showCollectionDropdown);
      setShowSortDropdown(false);
      return;
    }

    if (typeof clickedElement === 'string' && clickedElement.startsWith('collection-option-')) {
      const optionIndex = parseInt(clickedElement.split('-')[2]);
      const collectionOptions = [{ id: null, name: 'None' }, ...collections];
      const selectedOption = collectionOptions[optionIndex];
      if (selectedOption !== undefined) {
        setSelectedCollection(selectedOption.id);
        setShowCollectionDropdown(false);
      }
      return;
    }

    // Not allowed while it isn't visible, since we're already moving to somewhere else
    const enterGame = (map: SelectionMap | undefined, diffIndex: number, diffId: string | null | undefined = null) => isVisible && startGame({
      map, diffIndex, diffId,
      onSelectMap, backgroundImage, leaderboardScores, boardQuery, handleNavigation
    });

    if (typeof clickedElement === 'string' && clickedElement.startsWith('map-')) {
      const filteredIndex = parseInt(clickedElement.split('-')[1]);
      const clickedMap = filteredMaps[filteredIndex];

      if (!clickedMap) return;

      const clickedId = getMapId(clickedMap);
      const clicked = mapById.get(clickedId);

      if (clickedMap._isDifficultyEntry) {
        const diffIndex = clickedMap._difficultyIndex!;

        if (clickedId === selectedMapId && selectedDifficulty === diffIndex && isDifficultyReadyToPlay) {
          // A difficulty card spreads the whole map, and its difficulty is _selectedDifficulty
          enterGame(clicked, diffIndex,
            (clickedMap._selectedDifficulty || clickedMap.difficulties?.[diffIndex])?.diffId);
        } else {
          selectAndPlayMap(clicked, {
            difficultyIndex: diffIndex,
            diffId: (clickedMap._selectedDifficulty || clickedMap.difficulties?.[diffIndex])?.diffId
          });
          scrollToMap(clickedId, diffIndex);
        }

        return;
      } else {
        selectAndPlayMap(clicked, { forceReplay: clickedId !== selectedMapId, withScroll: true });
      }
    }

    if (typeof clickedElement === 'string' && clickedElement.startsWith('difficulty-')) {
      const [, filteredIdx, diffIndex] = clickedElement.split('-').map(Number);
      const clickedMap = filteredMaps[filteredIdx];
      if (!clickedMap) return;
      const mapId = getMapId(clickedMap);

      if (selectedDifficulty === diffIndex) {
        enterGame(mapById.get(mapId), diffIndex, clickedMap.difficulties?.[diffIndex]?.diffId);
      } else {
        selectDifficulty(diffIndex);
        scrollToMap(mapId, diffIndex);

        setTimeout(() => replayLastMouseMove(canvasRef.current), 0);
      }
    }

    if (clickedElement === 'retry-button' && error) {
      window.location.reload();
    }

    if (typeof clickedElement === 'object' && clickedElement?.type === 'no-maps-browse-button') {
      handleNavigation('browse');
    }

    if (showSortDropdown && !(typeof clickedElement === 'string' && clickedElement.startsWith('sort-'))) {
      setShowSortDropdown(false);
    }
    if (showCollectionDropdown && !(typeof clickedElement === 'string' && clickedElement.startsWith('collection-'))) {
      setShowCollectionDropdown(false);
    }
  }, [canvas, getElementAtPosition, onNavigate, mapById, filteredMaps, selectAndPlayMap, onSelectMap, keyboardModalOpen, showSortDropdown, showCollectionDropdown, collections, showMods, leaderboardScores, boardQuery, selectedMap, selectedMapId, pickRandomMap, selectDifficulty, selectedDifficulty, isDifficultyReadyToPlay, handleNavigation, focusedInput, onMapDownloaded, backgroundImage, scrollToMap, getMapId, error, canvasRef, isVisible, setShowMods, setFocusedInput, setLeaderboardMode, setLeaderboardSort, showBoardSortDropdown, setShowBoardSortDropdown, setBoardModsOnly, setSelectedScore, setShowScoreOverlay, setShowSortDropdown, setShowCollectionDropdown, setSelectedCollection, setSortBy, setUploadedMapId]);

  return handleClick;
};
