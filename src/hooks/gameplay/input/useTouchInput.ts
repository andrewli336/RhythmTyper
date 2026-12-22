// Experimental: tapping keys on the screen sends fake keyboard events

import { useEffect } from 'react';
import { getKeyBounds, getSupportedKeys } from '../../../core/systems/keyboard/keyboardLayoutHelpers';
import { isInsideElement } from '../../../core/rendering/canvasUtility';
import { getGameCoords } from '../../../core/rendering/simpleCanvasSetup';
import type { RefObject } from 'react';

const dispatchKey = (type: 'keydown' | 'keyup', key: string) => {
  window.dispatchEvent(new KeyboardEvent(type, { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true }));
};

export const useTouchInput = (canvasRef: RefObject<HTMLCanvasElement | null>, enabled: boolean): void => {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;

    // pointerId -> the key it's holding, or null while it's off the keyboard
    const pointers = new Map<number, string | null>();

    const keyAt = (e: PointerEvent) => {
      const coords = getGameCoords(e, canvas);
      return getSupportedKeys().find(key => {
        const bounds = getKeyBounds(key);
        return bounds && isInsideElement(coords, bounds);
      }) ?? null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      e.preventDefault();
      const key = keyAt(e);
      if (!key) return;
      pointers.set(e.pointerId, key);
      dispatchKey('keydown', key);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const key = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (key) dispatchKey('keyup', key);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const currentKey = pointers.get(e.pointerId);
      const newKey = keyAt(e);
      if (newKey === currentKey) return;
      if (currentKey) dispatchKey('keyup', currentKey);
      // null when it's off the keyboard, so the pointer can slide back onto a key
      pointers.set(e.pointerId, newKey);
      if (newKey) dispatchKey('keydown', newKey);
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointercancel', handlePointerUp);
    canvas.addEventListener('pointerleave', handlePointerUp);
    canvas.style.touchAction = 'none';

    return () => {
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointercancel', handlePointerUp);
      canvas.removeEventListener('pointerleave', handlePointerUp);
      canvas.style.touchAction = '';
    };
  }, [enabled, canvasRef]);
};
