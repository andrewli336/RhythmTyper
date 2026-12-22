// Browser back and forward
// The stack works out which entry to show, and this writes no screen state

import { useEffect, useRef } from 'react';
import { canLeaveNow } from '../../core/navigation/navigationGuard';
import navigationStack from '../../core/navigation/navigationStack';
import { restoreScrollWhenReady } from '../../lib/utils/ui/scrollPositionManager';
import type { RefObject } from 'react';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';

interface UseUrlRoutingOptions {
  setMapInfoData: (data: NavigationParams | null) => void;
  applyTransition: (from: Screen, to: Screen) => void;
  currentScreenRef: RefObject<Screen>;
}

export function useUrlRouting({ setMapInfoData, applyTransition, currentScreenRef }: UseUrlRoutingOptions): void {
  const handlers = useRef<UseUrlRoutingOptions | null>(null);
  handlers.current = { setMapInfoData, applyTransition, currentScreenRef };

  useEffect(() => {
    navigationStack.init();
  }, []);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      // The guard is passed in, so the stack can check whether it should skip the prompt
      // before anything asks the player
      const entry = navigationStack.handlePopState(event, canLeaveNow);
      if (!entry) return;

      const { setMapInfoData: setInfo, applyTransition: transition, currentScreenRef: fromRef } = handlers.current!;
      const params = entry.params || null;

      if (entry.screen === 'mapInfo') {
        // Put the held payload back, since nulling it made the deep-link effect refetch and flash
        setInfo(params?.map ? params : null);
      }

      // The same side effects as navigating forward (stops hold loops, unmuffles the menu)
      transition(fromRef.current, entry.screen);

      // Every entry has its own scroll
      const saved = entry.view?.scrollY;
      if (saved) restoreScrollWhenReady(saved as number);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}
