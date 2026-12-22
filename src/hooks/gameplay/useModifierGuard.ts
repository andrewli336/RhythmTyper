// Stops stray Ctrl, Alt, Tab or Windows key presses from leaving a play
// Their default actions are cancelled during play, and the keyboard is locked while
// gameplay is fullscreen, but never in editor test-play

import { useEffect } from 'react';
import { suppressDuringPlay, isActivePlay } from '../../core/systems/gameplay/modifierGuard';

// The Keyboard Lock API, which lib.dom doesn't declare
interface KeyboardLock {
  lock?: (keyCodes?: string[]) => Promise<void>;
  unlock: () => void;
}

interface UseModifierGuardOptions {
  started: boolean;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  testMode: boolean;
}

export function useModifierGuard({ started, showPauseMenu, showFailMenu, showScoreScreen, testMode }: UseModifierGuardOptions): void {
  const active = !testMode && isActivePlay({ started, showPauseMenu, showFailMenu, showScoreScreen });

  useEffect(() => {
    if (!active) return;
    const cancel = (event: KeyboardEvent) => {
      if (suppressDuringPlay(event)) event.preventDefault();
    };
    window.addEventListener('keydown', cancel, true);
    window.addEventListener('keyup', cancel, true);
    return () => {
      window.removeEventListener('keydown', cancel, true);
      window.removeEventListener('keyup', cancel, true);
    };
  }, [active]);

  useEffect(() => {
    const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
    if (testMode || !keyboard?.lock) return;
    // The browser drops the lock when you leave fullscreen, so take it every time you go back in
    const sync = () => {
      if (document.fullscreenElement) keyboard.lock!().catch(error => console.warn(error));
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      keyboard.unlock();
    };
  }, [testMode]);
}
