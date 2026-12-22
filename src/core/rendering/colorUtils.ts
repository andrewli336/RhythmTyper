import type { RgbaColor } from '../../constants/defaultColorSkin';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const HEX = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i;

// Null when `hex` isn't six hex digits (with or without '#'), so the caller picks a fallback
export const hexToRgb = (hex: string | null | undefined): RgbColor | null => {
  const match = HEX.exec(hex ?? '');
  if (!match) return null;

  return {
    r: parseInt(match[1], 16),
    g: parseInt(match[2], 16),
    b: parseInt(match[3], 16)
  };
};

export const hexToRgba = (hex: string | null | undefined, alpha = 1): string | null => {
  const rgb = hexToRgb(hex);
  return rgb && `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
};

export const rgbToHex = (r: number, g: number, b: number): string => {
  const channel = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
};

// A string passes through as-is (skins may already hold one), anything unparseable is null
export function rgbaToCss(rgba: RgbaColor | string): string;
export function rgbaToCss(rgba: RgbaColor | string | null | undefined): string | null;
export function rgbaToCss(rgba: RgbaColor | string | null | undefined): string | null {
  if (typeof rgba === 'string') return rgba;
  if (rgba && rgba.r !== undefined) {
    return `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${rgba.a})`;
  }
  return null;
}

const SHORT_HEX = /^#([a-f\d]{3,4})$/i;

// Takes `#rgb`, `#rrggbb`, `#rrggbbaa` (alpha replaced) and `rgb()`/`rgba()`, else unchanged
export const colorWithAlpha = (color: string, alpha: number): string => {
  if (color.startsWith('#')) {
    const short = SHORT_HEX.exec(color);
    const hex = short
      ? [...short[1].slice(0, 3)].map((c) => c + c).join('')
      : color.slice(0, 7);
    return hexToRgba(hex, alpha) ?? color;
  }
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (match) return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
  return color;
};
