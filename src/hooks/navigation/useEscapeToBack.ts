import { useEffect } from 'react';
import settingsManager from '../../core/managers/settingsManager';

// The escape keybind acts as the screen's Back button, running `before` first
export function useEscapeToBack(goBack: () => void, before?: () => void): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== settingsManager.get('keybinds.escape')) return;
      event.preventDefault();
      if (before) before();
      goBack();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goBack, before]);
}
