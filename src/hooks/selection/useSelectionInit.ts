import { useMemo, useRef } from 'react';
import { getSelectionView } from '../../ui/features/selection/selectionView';

// Song select's start-up flags
// They're in refs so they never cause renders, inside a stable object so effects can depend on it
type SelectionStart = 'pending' | 'applied' | 'menu';

interface InitState {
  selection: SelectionStart;
  scroll: 'pending' | 'restored' | 'set';
  springBackChecked: boolean;
  handledBrowseNav: string | null;
}

export interface SelectionInit {
  readonly selectionApplied: boolean;
  readonly fromMenu: boolean;
  markSelectionApplied(source?: string): void;
  readonly needsInitialScroll: boolean;
  markScrollSet(): void;
  shouldSkipSpringBack(): boolean;
  claimBrowseNav(navId: string): boolean;
  resetBrowseNav(): void;
}

export const useSelectionInit = (): SelectionInit => {
  const stateRef = useRef<InitState | null>(null);
  if (stateRef.current === null) {
    stateRef.current = {
      selection: 'pending',
      // A restored scroll offset is already right, and anything else has to be worked out
      scroll: getSelectionView()?.scrollOffset !== undefined ? 'restored' : 'pending',
      springBackChecked: false,
      handledBrowseNav: null
    };
  }
  const state = stateRef.current;

  return useMemo(() => ({
    get selectionApplied() { return state.selection !== 'pending'; },
    get fromMenu() { return state.selection === 'menu'; },
    markSelectionApplied(source) {
      state.selection = source === 'menu' ? 'menu' : 'applied';
    },

    get needsInitialScroll() { return state.scroll === 'pending'; },
    markScrollSet() { state.scroll = 'set'; },

    // A restored scroll was saved with other filters, so skip the first spring-back check
    shouldSkipSpringBack() {
      if (state.scroll !== 'restored' || state.springBackChecked) return false;
      state.springBackChecked = true;
      return true;
    },

    claimBrowseNav(navId) {
      if (state.handledBrowseNav === navId) return false;
      state.handledBrowseNav = navId;
      return true;
    },
    resetBrowseNav() { state.handledBrowseNav = null; }
  }), [state]);
};
