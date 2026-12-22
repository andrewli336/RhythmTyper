// The interface's whole palette, which fills index.css's variables
// Every colour is the player's background or accent mixed with white or black,
// so any pair of colours looks consistent
import { hexToRgb, rgbToHex } from './colorUtils';
import type { RgbColor } from './colorUtils';

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };
const GRAY = { r: 176, g: 176, b: 176 };
const DIM = { r: 102, g: 102, b: 102 };

// The text is white, so a brighter background keeps its hue and is darkened to this
const MAX_BACKGROUND_CHANNEL = 64;

const mix = (a: RgbColor, b: RgbColor, t: number): RgbColor => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
const hex = (c: RgbColor) => rgbToHex(c.r, c.g, c.b);
const rgba = (c: RgbColor, alpha: number) => `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha})`;

const darkEnough = (c: RgbColor): RgbColor => {
  const brightest = Math.max(c.r, c.g, c.b);
  if (brightest <= MAX_BACKGROUND_CHANNEL) return c;
  const k = MAX_BACKGROUND_CHANNEL / brightest;
  return { r: c.r * k, g: c.g * k, b: c.b * k };
};

export const DEFAULT_THEME_BACKGROUND = '#1a1a2e';
export const DEFAULT_THEME_ACCENT = '#6366f1';

// Keys are the CSS variables' camelCase names (bgPrimary is --bg-primary)
export function deriveTheme(background: string | null | undefined, accent: string | null | undefined) {
  const bg = darkEnough((hexToRgb(background) ?? hexToRgb(DEFAULT_THEME_BACKGROUND))!);
  const ac = (hexToRgb(accent) ?? hexToRgb(DEFAULT_THEME_ACCENT))!;
  const lift = (t: number) => hex(mix(bg, WHITE, t));
  const sink = (t: number) => hex(mix(bg, BLACK, t));

  return {
    bgPrimary: hex(bg),
    bgSecondary: lift(0.07),
    bgTertiary: lift(0.1),
    bgPure: sink(0.5),
    bgGradientStart: hex(bg),
    bgGradientEnd: sink(0.55),

    bgPanel: lift(0.07),
    bgPanelHover: lift(0.13),
    bgModal: lift(0.05),
    bgForm: lift(0.05),

    textPrimary: '#ffffff',
    textSecondary: hex(mix(WHITE, ac, 0.12)),
    textMuted: hex(mix(GRAY, ac, 0.3)),
    textDim: hex(mix(DIM, ac, 0.25)),

    accentPrimary: hex(ac),
    accentPrimaryHover: hex(mix(ac, WHITE, 0.25)),
    accentPrimaryDark: hex(mix(ac, BLACK, 0.15)),

    borderPrimary: lift(0.18),
    borderSecondary: lift(0.1),
    borderSubtle: 'rgba(255, 255, 255, 0.1)',
    borderAccent: rgba(ac, 0.3),
  };
}
