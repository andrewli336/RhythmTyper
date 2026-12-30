// The Keyboard Lock API (Chromium only), which only works in the game's own fullscreen
// It keeps the browser from leaving fullscreen on Escape, and during play from acting on
// keys like Tab or Windows too

import { isFullscreen } from './fullscreen';

// lib.dom doesn't declare it
interface KeyboardLock {
  lock?: (keyCodes?: string[]) => Promise<void>;
}

let playing = false;

export const isPlayLocked = (): boolean => playing;

// The browser drops the lock when you leave fullscreen, so call this every time you go back in
export function syncKeyboardLock(): void {
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  if (!keyboard?.lock || !isFullscreen()) return;
  keyboard.lock(playing ? undefined : ['Escape']).catch(error => console.warn(error));
}

// Swaps one lock for the other without unlocking, or an Escape that leaves the play would
// leave fullscreen too
export function setPlayLock(on: boolean): void {
  playing = on;
  syncKeyboardLock();
}
