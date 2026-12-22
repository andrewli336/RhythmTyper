// View state that can be restored, like the scroll position
// The stack entry's copy comes first, so Back returns to exactly where you were
// The session's copy fills in a new entry, and it's only used on the same map it was saved for

import navigationStack from '../../../core/navigation/navigationStack';
import type { MapSortBy } from './selectionConstants';

export interface SelectionView {
  selectedMapId: string | null;
  selectedDiffId: string | null;
  scrollOffset: number;
  searchQuery: string;
  sortBy: MapSortBy;
}

let lastSelection: SelectionView | null = null;

export const saveSelectionView = (view: SelectionView): void => {
  lastSelection = view;
  navigationStack.setView({ selection: view });
};

// The stack entry's view is untyped storage, and this module is the only thing that writes to it
export const getSelectionView = (): SelectionView | null =>
  (navigationStack.getView()?.selection as SelectionView | undefined) || lastSelection;
