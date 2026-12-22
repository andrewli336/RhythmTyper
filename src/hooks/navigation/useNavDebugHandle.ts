import { useEffect } from 'react';
import navigationStack from '../../core/navigation/navigationStack';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';

declare global {
  interface Window {
    __nav?: {
      screen: Screen;
      readonly path: string;
      readonly historyLength: number;
      readonly depth: number;
      readonly canGoBack: boolean;
      readonly stackScreens: (Screen | undefined)[];
      readonly transient: Screen | null;
    };
  }
}

// For verification scripts, since the canvas screens have no DOM to check
export function useNavDebugHandle(currentScreen: Screen, navigationData: NavigationParams | null): void {
  useEffect(() => {
    // Getters, because replaceParams rewrites the URL without changing React state
    window.__nav = {
      screen: currentScreen,
      get path() { return window.location.pathname + window.location.search; },
      get historyLength() { return window.history.length; },
      get depth() { return navigationStack.depth(); },
      get canGoBack() { return navigationStack.canGoBack(); },
      get stackScreens() { return navigationStack.screens(); },
      get transient() { return navigationStack.isTransient(); }
    };
  }, [currentScreen, navigationData]);
}
