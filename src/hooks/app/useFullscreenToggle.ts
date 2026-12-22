import { useState, useEffect } from 'react';
import { isFullscreen as isFullscreenNow, onFullscreenChange, requestFullscreen, exitFullscreen } from '../../lib/utils/ui/fullscreen';
import { audioManager } from '../../core/managers/audioManager';
import { isCanvasInputFocused } from '../../lib/utils/ui/canvasInputFocus';

let requestPending = false;

// A keyboard press doesn't play a button sound, and if a keyboard request is
// already pending, a second one is dropped
async function toggleFullscreen(fromKeyboard = false): Promise<void> {
  if (!fromKeyboard) audioManager.playButtonsound();

  try {
    if (document.fullscreenElement) {
      await exitFullscreen();
      return;
    }
    if (fromKeyboard && requestPending) return;
    requestPending = true;
    try {
      await requestFullscreen(document.documentElement);
    } finally {
      requestPending = false;
    }
  } catch {
    // Permission errors are expected when the request came from the keyboard
  }
}

interface UseFullscreenToggleResult {
  isFullscreen: boolean;
  toggleFullscreen: (fromKeyboard?: boolean) => Promise<void>;
}

// Toggles fullscreen on `fullscreenKey` and leaves it on Escape, ignoring keys typed into inputs
export function useFullscreenToggle(fullscreenKey: string, keybindEnabled = true): UseFullscreenToggleResult {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const checkFullscreenState = () => setIsFullscreen(isFullscreenNow());
    checkFullscreenState();
    return onFullscreenChange(checkFullscreenState);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      const isTypingInInput = activeElement && (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        (activeElement as HTMLElement).isContentEditable
      );

      if ((isTypingInInput || isCanvasInputFocused()) && e.key !== 'Escape') {
        return;
      }

      // Escape only exits fullscreen (browsers don't let you enter it with Escape)
      const isToggleKey = keybindEnabled && e.key.toLowerCase() === fullscreenKey.toLowerCase();
      if (isToggleKey || (e.key === 'Escape' && document.fullscreenElement)) {
        e.preventDefault();
        void toggleFullscreen(true);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [fullscreenKey, keybindEnabled]);

  return { isFullscreen, toggleFullscreen };
}
