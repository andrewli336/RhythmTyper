import { useCallback } from 'react';
import { deleteMap } from './selectionActions';
import { randomPool, nextRandomHistory } from '../../ui/features/selection/selectionHelpers';
import { useElementAtPosition } from './useElementAtPosition';
import { usePointerInput } from './usePointerInput';
import { useSelectionClick } from './useSelectionClick';
import { useSelectionKeyDown } from './useSelectionKeyDown';
import type { ElementAtPosition } from './useElementAtPosition';
import type { PointerHandlers } from './usePointerInput';
import type { SelectionScope } from './selectionScope';

export interface SelectionEventHandlers extends PointerHandlers {
  getElementAtPosition: ElementAtPosition;
  handleClick: (e: MouseEvent) => void;
  handleKeyDown: (e: KeyboardEvent) => void;
  handleDeleteMap: () => void;
}

// The selection canvas's input handlers, put together from the hit-test, pointer, click and
// key hooks
export const useEventHandlers = (state: SelectionScope): SelectionEventHandlers => {
  const {
    filteredMaps, mapById, maps, setMaps, selectedMapId, setSelectedMapId,
    randomHistory, setRandomHistory, selectAndPlayMap, getMapId,
    contextMenu, setContextMenu, onMapDeleted
  } = state;

  const getElementAtPosition = useElementAtPosition(state);
  const pointerHandlers = usePointerInput({ ...state, getElementAtPosition });

  const pickRandomMap = useCallback(() => {
    if (filteredMaps.length === 0) return;

    const { pool, historyExhausted } = randomPool(filteredMaps, selectedMapId, randomHistory);
    if (historyExhausted) setRandomHistory([]);
    if (pool.length === 0) return;

    const card = pool[Math.floor(Math.random() * pool.length)];
    const picked = mapById.get(getMapId(card));
    if (!picked) return;

    selectAndPlayMap(picked, { withScroll: true });

    setRandomHistory(prev => nextRandomHistory(prev, getMapId(picked), filteredMaps.length));
  }, [filteredMaps, mapById, selectedMapId, randomHistory, setRandomHistory, selectAndPlayMap, getMapId]);

  const handleClick = useSelectionClick({ ...state, getElementAtPosition, pickRandomMap });
  const handleKeyDown = useSelectionKeyDown({ ...state, pickRandomMap });

  const handleDeleteMap = useCallback(() => {
    if (!contextMenu?.map) return;

    const map = contextMenu.map;
    setContextMenu(null);

    deleteMap({
      map, maps, selectedMapId,
      setMaps, setSelectedMapId, onMapDeleted
    });
  }, [contextMenu, maps, selectedMapId, setMaps, setSelectedMapId, onMapDeleted, setContextMenu]);

  return { getElementAtPosition, ...pointerHandlers, handleClick, handleKeyDown, handleDeleteMap };
};
