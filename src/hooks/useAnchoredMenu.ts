import { useState, useCallback, useRef } from 'react';
import type { RefObject } from 'react';

export interface AnchoredMenuPosition { x: number; y: number }

interface UseAnchoredMenuResult<A extends HTMLElement = HTMLElement> {
  menu: AnchoredMenuPosition | null;
  anchorRef: RefObject<A | null>;
  openAt: (e: { clientX: number; clientY: number }) => void;
  close: () => void;
}

// Context menu state, with coordinates relative to anchorRef's element
// It's for menus placed with position:absolute inside a position:relative anchor, so they
// scroll with the content
export function useAnchoredMenu<A extends HTMLElement = HTMLElement>(): UseAnchoredMenuResult<A> {
  const [menu, setMenu] = useState<AnchoredMenuPosition | null>(null);
  const anchorRef = useRef<A>(null);

  const openAt = useCallback((e: { clientX: number; clientY: number }) => {
    const rect = anchorRef.current!.getBoundingClientRect();
    setMenu({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }, []);

  const close = useCallback(() => setMenu(null), []);

  return { menu, anchorRef, openAt, close };
}
