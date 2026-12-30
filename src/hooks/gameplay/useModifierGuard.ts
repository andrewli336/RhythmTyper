// Stops stray Ctrl, Alt, Tab or Windows key presses from leaving a play
// Their default actions are cancelled during play, and the keyboard is locked while
// gameplay is fullscreen, but never in editor test-play

import { useEffect } from 'react';
import { suppressDuringPlay, isActivePlay } from '../../core/systems/gameplay/modifierGuard';
import { setPlayLock } from '../../lib/utils/ui/keyboardLock';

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
    if (testMode) return;
    setPlayLock(true);
    return () => setPlayLock(false);
  }, [testMode]);
}
