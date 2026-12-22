// Navigation with music transitions, URL updates and the navigation stack

import { useCallback } from 'react';
import navigationStack, { parentOf } from '../../core/navigation/navigationStack';
import { canLeaveNow } from '../../core/navigation/navigationGuard';
import { applyNavigationScroll } from '../../core/navigation/screenTransition';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';

export type NavigateTo = (screen: Screen, data?: NavigationParams | null, options?: { replace?: boolean }) => void;

// Where Back goes when there's nothing to pop, if it isn't the screen's parent
interface BackFallback {
  screen?: Screen;
  params?: NavigationParams | null;
}

export type GoBack = (fallback?: BackFallback) => void;

interface UseNavigationOptions {
  currentScreen: Screen;
  setMapInfoData: (data: NavigationParams) => void;
  setReplayData: (data: null) => void;
  clearMessages: () => void;
  applyTransition: (from: Screen, to: Screen) => void;
}

interface UseNavigationResult {
  navigateTo: NavigateTo;
  goBack: GoBack;
}

export function useNavigation({
  currentScreen, setMapInfoData, setReplayData, clearMessages, applyTransition
}: UseNavigationOptions): UseNavigationResult {
  const navigateTo = useCallback<NavigateTo>((screen, data = null, { replace = false } = {}) => {
    clearMessages();

    // Save the scroll BEFORE scrolling to the top, or Back takes you to the top
    navigationStack.setView({ scrollY: window.scrollY });

    applyNavigationScroll();
    applyTransition(currentScreen, screen);

    // One push, one URL (so one Back undoes one navigation)
    if (replace) navigationStack.replace(screen, data);
    else navigationStack.push(screen, data);

    if (screen !== 'loading' && screen !== 'game') {
      setReplayData(null);
    }

    if (screen === 'mapInfo' && data) {
      setMapInfoData(data);
    }
  }, [currentScreen, clearMessages, applyTransition, setMapInfoData, setReplayData]);

  // The one Back action, which pops the stack
  // When the page was opened from a link, there's nothing to pop, so it goes to the parent
  // screen or `fallback` instead
  const goBack = useCallback<GoBack>((fallback) => {
    // Ask before moving, since refusing after a browser back would mean undoing it
    if (!canLeaveNow()) return;

    if (navigationStack.back()) return;

    const entry = navigationStack.current();
    const screen = fallback?.screen || parentOf(entry?.screen) || 'menu';
    navigateTo(screen, fallback?.params || null, { replace: true });
  }, [navigateTo]);

  return { navigateTo, goBack };
}
