import { useCallback } from 'react';
import { useSettingsCategories } from '../useSetting';
import type { SelectionScope } from './selectionScope';

// Typing on the selection screen: printable keys go into the search, Escape, Enter and
// Backspace edit it, and the random-selection keybind picks a map
export const useSelectionKeyDown = ({
  isVisible, focusedInput, setFocusedInput, setSearchQuery, setHoveredElement,
  pickRandomMap
}: SelectionScope & { pickRandomMap: () => void }): ((e: KeyboardEvent) => void) => {
  const settings = useSettingsCategories('keybinds');

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!isVisible) return;

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const escapeKey = settings.keybinds.escape;
    const selectKey = settings.keybinds.select;
    const randomKey = settings.keybinds.randomSelection;

    if (focusedInput === 'search') {
      if (e.key === escapeKey) {
        setFocusedInput(null);
        setSearchQuery('');
      } else if (e.key === 'Enter') {
        setFocusedInput(null);
      } else if (e.key === 'Backspace') {
        setSearchQuery(prev => prev.slice(0, -1));
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        setSearchQuery(prev => prev + e.key);
      }
      e.preventDefault();
    } else {
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey &&
          e.key !== selectKey && e.key !== randomKey && e.key !== escapeKey) {
        setFocusedInput('search');
        setSearchQuery(e.key);
        e.preventDefault();
        return;
      }

      if (e.key === randomKey) {
        e.preventDefault();
        setHoveredElement('random');
        pickRandomMap();
      }
    }
  }, [isVisible, focusedInput, pickRandomMap, setFocusedInput, setSearchQuery, setHoveredElement, settings.keybinds.escape, settings.keybinds.select, settings.keybinds.randomSelection]);

  return handleKeyDown;
};
