import type { RegistryRect } from './elementRegistry';

// Clipped to the scroll area, or null when it's out of view
// A hidden full-size row would steal clicks from the title and back button, because the
// registry checks the last rect first
export function visibleRowRect(x: number, y: number, w: number, h: number, clipTop: number, clipBottom: number): RegistryRect | null {
  const top = Math.max(y, clipTop);
  const bottom = Math.min(y + h, clipBottom);
  if (bottom <= top) return null;
  return { x, y: top, w, h: bottom - top };
}
