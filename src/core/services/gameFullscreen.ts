// The game's own fullscreen, which the top bar's button and the fullscreen keys share

import { exitFullscreen, isFullscreen, onFullscreenChange, requestFullscreen } from '../../lib/utils/ui/fullscreen';
import settingsManager from '../managers/settingsManager';
import { desktop } from './desktop';

const browserFullscreen = window.matchMedia('(display-mode: fullscreen)');

// Who made the page fullscreen: the game, or the browser (or desktop app's window), which
// the game can't undo
export function fullscreenOwner(): 'game' | 'browser' | null {
  if (isFullscreen()) return 'game';
  // Electron doesn't set the display mode, so go by the window's size
  const windowFillsScreen = !!desktop && window.outerWidth >= screen.width && window.outerHeight >= screen.height;
  return browserFullscreen.matches || windowFillsScreen ? 'browser' : null;
}

// Subscribes to changes of the owner, returning an unsubscribe function
export function onFullscreenOwnerChange(handler: () => void): () => void {
  const offChange = onFullscreenChange(handler);
  browserFullscreen.addEventListener('change', handler);
  window.addEventListener('resize', handler);
  return () => {
    offChange();
    browserFullscreen.removeEventListener('change', handler);
    window.removeEventListener('resize', handler);
  };
}

let pending = false;

// A second toggle is dropped while the browser is still switching
export async function toggleFullscreen(): Promise<void> {
  if (pending) return;
  pending = true;
  try {
    await (isFullscreen() ? exitFullscreen() : requestFullscreen());
  } catch {
    // The browser said no, so nothing changes
  } finally {
    pending = false;
  }
}

// F11 always toggles (useFullscreenKeys), so a keybind set to it doesn't count
export const isFullscreenKeybind = (event: KeyboardEvent): boolean =>
  event.key !== 'F11' && event.key.toLowerCase() === settingsManager.get('keybinds.fullscreen').toLowerCase();
