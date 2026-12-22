import { useEffect } from 'react';
import navigationStack from '../../core/navigation/navigationStack';

// Remembers scroll on the current entry, written continuously because a browser Back has no "before"
export function useScrollMemory(): void {
  useEffect(() => {
    let frame: number | null = null;
    const onScroll = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        navigationStack.setView({ scrollY: window.scrollY });
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);
}
