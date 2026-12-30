import { useEffect } from 'react';
import { fullscreenOwner, isFullscreenKeybind, toggleFullscreen } from '../../core/services/gameFullscreen';
import { onFullscreenChange } from '../../lib/utils/ui/fullscreen';
import { isPlayLocked, syncKeyboardLock } from '../../lib/utils/ui/keyboardLock';

const isTyping = (): boolean => {
  const element = document.activeElement as HTMLElement | null;
  return !!element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable);
};

// The fullscreen keys: F11 and Escape on every screen, and the keybind where `keybindEnabled`
export function useFullscreenKeys(keybindEnabled: boolean): void {
  useEffect(() => {
    syncKeyboardLock();
    return onFullscreenChange(syncKeyboardLock);
  }, []);

  useEffect(() => {
    const handleF11 = (e: KeyboardEvent) => {
      // Only the browser can leave its own fullscreen
      if (fullscreenOwner() === 'browser') return;
      e.preventDefault();
      if (!e.repeat) void toggleFullscreen();
    };

    // Escape leaves fullscreen only when nothing else used it, which is known once every
    // other handler has run
    const handleEscape = (e: KeyboardEvent) => {
      if (e.repeat || isPlayLocked()) return;
      setTimeout(() => {
        if (!e.defaultPrevented && fullscreenOwner() === 'game') void toggleFullscreen();
      }, 0);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') handleF11(e);
      else if (e.key === 'Escape') handleEscape(e);
    };

    // Capture, because popups stop the keys they handle from going further
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  useEffect(() => {
    if (!keybindEnabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || isTyping() || !isFullscreenKeybind(e)) return;
      e.preventDefault();
      void toggleFullscreen();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keybindEnabled]);
}
