import { useEffect, useRef } from 'react';
import { claimVisibility } from '../../core/managers/visibilityOwner';
import type { VisibilityHandler } from '../../core/managers/visibilityOwner';

// Owns the tab's hide/show while mounted, claimed once so mount order decides who's on top
export function useVisibilityOwner(key: string, handler: VisibilityHandler): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => claimVisibility(key, hidden => handlerRef.current(hidden)), [key]);
}
