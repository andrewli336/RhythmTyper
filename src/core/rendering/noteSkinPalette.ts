// What a skin says a note's colours are, while noteColorManager.ts decides when each applies

import { DEFAULT_COLOR_SKIN } from '../../constants/defaultColorSkin';
import { getColorSkin } from './colorSkinManager';
import { rgbaToCss } from './colorUtils';
import type { SkinColors, SkinParser, SkinSource } from './skinParser';

export interface NoteSkinColors {
  skinColors: SkinColors;
  skinParser: SkinParser | null;
}

export function isDefaultSkin(skinColors: SkinColors | null | undefined): boolean {
  return !skinColors || Object.keys(skinColors).length === 0;
}

// An RGBA alpha of 0 is ignored, so it's drawn opaque
export function getSimultaneousColor(skinColors: SkinColors | null | undefined): string {
  const simColor = skinColors?.simultaneousNoteColor || getColorSkin().simultaneousNoteColor || DEFAULT_COLOR_SKIN.simultaneousNoteColor;
  if (typeof simColor === 'string') return simColor;
  if (simColor.r !== undefined) return `rgba(${simColor.r}, ${simColor.g}, ${simColor.b}, ${simColor.a || 1})`;
  return 'rgba(255, 215, 0, 1)';
}

// The skin colours notes are drawn with: an .rts skin's, the custom skin's settings, or none
export function noteSkinColors(skinContext: SkinSource | null | undefined): NoteSkinColors {
  const activeSkin = skinContext?.activeSkin;
  if (activeSkin?.type === 'rts') return { skinColors: activeSkin.colors || {}, skinParser: activeSkin.parser || null };
  if (activeSkin?.type === 'custom') return { skinColors: skinContext!.customColors || {}, skinParser: null };
  return { skinColors: {}, skinParser: null };
}

export function isSimultaneousEnabled(skinColors: SkinColors | null | undefined): boolean {
  return (skinColors?.simultaneousNotesEnabled ?? getColorSkin().simultaneousNotesEnabled ?? DEFAULT_COLOR_SKIN.simultaneousNotesEnabled) === true;
}

export function getTapSkinColor(key: string | null | undefined, skinColors: SkinColors | null | undefined, skinParser: SkinParser | null | undefined): string | null {
  const keyLower = key?.toLowerCase();

  // Priority 1: Per-key approach circles
  if (keyLower && skinColors?.keyApproachCircles?.[keyLower]) {
    return skinColors.keyApproachCircles[keyLower];
  }

  // Priority 2: RTS parser per-key colors
  if (keyLower && skinParser) {
    const parserColor = skinParser.getKeyApproachCircleColor(keyLower);
    if (parserColor) return parserColor;
  }

  // Priority 3: General approach circle color
  if (skinColors?.approachCircle) {
    return skinColors.approachCircle;
  }
  if (skinColors?.approachCircleColor) {
    return rgbaToCss(skinColors.approachCircleColor);
  }

  return null;
}

export function getHoldSkinColor(key: string | null | undefined, skinColors: SkinColors | null | undefined, skinParser: SkinParser | null | undefined, isActive = false): string | null {
  const keyLower = key?.toLowerCase();

  // Priority 1: Per-key hold notes
  if (keyLower && skinColors?.keyHoldNotes?.[keyLower]) {
    if (isActive && skinColors?.keyHoldNotesActive?.[keyLower]) {
      return skinColors.keyHoldNotesActive[keyLower];
    }
    return skinColors.keyHoldNotes[keyLower];
  }

  // Priority 2: Per-key approach circles (fallback)
  if (keyLower && skinColors?.keyApproachCircles?.[keyLower]) {
    return skinColors.keyApproachCircles[keyLower];
  }

  // Priority 3: RTS parser per-key colors
  if (keyLower && skinParser) {
    const parserColor = skinParser.getKeyApproachCircleColor(keyLower);
    if (parserColor) return parserColor;
  }

  // Priority 4: General hold note colors
  if (isActive && skinColors?.holdNoteActive) {
    return skinColors.holdNoteActive;
  }
  if (isActive && skinColors?.holdNoteActiveColor) {
    return rgbaToCss(skinColors.holdNoteActiveColor);
  }
  if (skinColors?.holdNote) {
    return skinColors.holdNote;
  }
  if (skinColors?.holdNoteColor) {
    return rgbaToCss(skinColors.holdNoteColor);
  }
  if (skinColors?.holdNoteBorderColor) {
    return rgbaToCss(skinColors.holdNoteBorderColor);
  }

  return null;
}

export function getHoldOpacity(skinColors: SkinColors | null | undefined): number {
  return skinColors?.holdNoteOpacity ?? getColorSkin().holdNoteOpacity ?? 0.6;
}

export function getApproachThickness(skinColors: SkinColors | null | undefined): number {
  return skinColors?.approachCircleThickness ||
         getColorSkin().approachCircleThickness ||
         DEFAULT_COLOR_SKIN.approachCircleThickness;
}
