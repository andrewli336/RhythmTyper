// How a modal closes: Escape, or a click on its backdrop
import { useEffect, useRef, type MouseEvent } from 'react';
import settingsManager from '../core/managers/settingsManager';
import { audioManager } from '../core/managers/audioManager';

// Every open modal, oldest first, and only the last one answers Escape
const openModals: symbol[] = [];

const modalStack = {
  open(): symbol {
    const token = Symbol('modal');
    openModals.push(token);
    return token;
  },
  close(token: symbol): void {
    const index = openModals.indexOf(token);
    if (index !== -1) openModals.splice(index, 1);
  },
  isTop(token: symbol): boolean {
    return openModals[openModals.length - 1] === token;
  },
};

interface EscapeKeyEvent {
  key: string;
  isComposing: boolean;
  target: EventTarget | null;
}

const isTextField = (target: EventTarget | null): boolean =>
  typeof HTMLElement !== 'undefined' && target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'TEXTAREA' ||
    (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'checkbox'));

// The escape keybind doesn't count while typing, since it may be a printable key
// Escape during an IME composition cancels the composition instead
function isCloseKey(event: EscapeKeyEvent, escapeKeybind: string): boolean {
  if (event.isComposing) return false;
  if (event.key === 'Escape') return true;
  return escapeKeybind !== '' && event.key === escapeKeybind && !isTextField(event.target);
}

// Escape closes the top open modal and is swallowed in the capture phase
// So song select's back, a screen's hotkeys and inputs never see it, even when onEscape
// does nothing
export function useEscapeToClose(isOpen: boolean, onEscape: (event: KeyboardEvent) => void): void {
  // Through a ref, so a new callback each render doesn't reopen the modal at the top of the stack
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!isOpen) return undefined;
    const token = modalStack.open();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!modalStack.isTop(token)) return;
      if (!isCloseKey(event, settingsManager.get('keybinds.escape'))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      // Swallow repeats so a held key doesn't close the next modal down too
      if (!event.repeat) onEscapeRef.current(event);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      modalStack.close(token);
    };
  }, [isOpen]);
}

export interface BackdropHandlers {
  onMouseDown: (e: MouseEvent<HTMLElement>) => void;
  onMouseUp: (e: MouseEvent<HTMLElement>) => void;
}

// Escape and backdrop dismissal
// The backdrop needs both the press and the release on it, because `click` fires on the
// common ancestor, so a drag out of a field would close the dialog
export function useModalDismiss(isOpen: boolean, onClose: () => void, canDismiss = true): BackdropHandlers {
  const pressStartedOnBackdrop = useRef(false);
  useEscapeToClose(isOpen, () => { if (canDismiss) onClose(); });

  return {
    onMouseDown: (e) => {
      pressStartedOnBackdrop.current = e.target === e.currentTarget;
    },
    onMouseUp: (e) => {
      const dismiss = pressStartedOnBackdrop.current && e.target === e.currentTarget && canDismiss;
      pressStartedOnBackdrop.current = false;
      if (dismiss) {
        audioManager.playButtonsound();
        onClose();
      }
    },
  };
}
