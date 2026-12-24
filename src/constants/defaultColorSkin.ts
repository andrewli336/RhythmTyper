// The default colour skin, also what a custom skin falls back to for missing colours

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

type RelativeSnapMode = 'nearest' | 'forward' | 'global';

// Hex colours for each snap divisor, along with the two snap colouring options
export interface SnapColors {
  [divisor: number]: string;
  holdNoteSnapColoringEnabled: boolean;
  relativeSnapMode: RelativeSnapMode;
}

export interface ColorSkin {
  keyColor: RgbaColor;
  keyBorderColor: RgbaColor;
  keyBorderThickness: number;
  keyPressedColor: RgbaColor;
  keyHoverColor: RgbaColor;
  keyLabelEnabled: boolean;
  keyLabelColor: RgbaColor;
  keyLabelSize: number;
  keyLabelPressedColor: RgbaColor;
  keyLabelHoverColor: RgbaColor;
  approachCircleColor: RgbaColor;
  approachCircleThickness: number;
  holdNoteColor: RgbaColor;
  holdNoteBorderColor: RgbaColor;
  holdNoteActiveColor: RgbaColor;
  holdNoteOpacity: number;
  holdNoteThickness: number;
  simultaneousNotesEnabled: boolean;
  ignoreSimultaneousForHoldNotes: boolean;
  simultaneousNoteColor: RgbaColor;
  simultaneousNoteGlowColor: RgbaColor;
  snapColoringEnabled: boolean;
  snapColors: SnapColors;
}

export const DEFAULT_COLOR_SKIN: ColorSkin = {
  // Key Colors
  keyColor: { r: 31, g: 31, b: 51, a: 1 }, // #1f1f33 - Darker, more refined base
  keyBorderColor: { r: 71, g: 71, b: 91, a: 1 }, // #47475b - Subtle border
  keyBorderThickness: 2,
  keyPressedColor: { r: 59, g: 130, b: 246, a: 1 }, // #3b82f6 - Bright blue when pressed (also drives the press glow)
  keyHoverColor: { r: 41, g: 41, b: 61, a: 1 }, // #29293d - Subtle hover

  // Key Labels
  keyLabelEnabled: true,
  keyLabelColor: { r: 226, g: 232, b: 240, a: 1 }, // #e2e8f0 - Softer white
  keyLabelSize: 28,
  keyLabelPressedColor: { r: 255, g: 255, b: 255, a: 1 }, // Pure white when pressed
  keyLabelHoverColor: { r: 147, g: 197, b: 253, a: 1 }, // #93c5fd - Light blue on hover

  // Approach Circles (Tap Notes) - Bright Cyan
  approachCircleColor: { r: 0, g: 217, b: 255, a: 1 }, // #00d9ff - Bright cyan
  approachCircleThickness: 5,

  // Hold Notes - White
  holdNoteColor: { r: 255, g: 255, b: 255, a: 1 }, // #ffffff - White fill
  holdNoteBorderColor: { r: 255, g: 255, b: 255, a: 1 }, // #ffffff - White border
  holdNoteActiveColor: { r: 148, g: 189, b: 255, a: 1 }, // #94bdff - Light blue while held
  holdNoteOpacity: 0.5, // Hold fill opacity
  holdNoteThickness: 5,

  // Simultaneous Notes (notes that hit at the same time on different keys)
  simultaneousNotesEnabled: true,
  ignoreSimultaneousForHoldNotes: false, // Leaves holds, and taps alongside them, out of simultaneity
  simultaneousNoteColor: { r: 255, g: 255, b: 255, a: 1 }, // #ffffff - White
  simultaneousNoteGlowColor: { r: 255, g: 255, b: 255, a: 1 }, // #ffffff - White glow

  // Snap Coloring (colors notes by their rhythm snap divisor)
  snapColoringEnabled: true,
  snapColors: {
    1: '#ff4444',   // 1/1 - Red
    2: '#6666ff',   // 1/2 - Blue (brighter)
    3: '#cc44cc',   // 1/3 - Purple
    4: '#ffff44',   // 1/4 - Yellow
    6: '#cc44cc',   // 1/6 - Purple (same as 1/3)
    8: '#ff8844',   // 1/8 - Orange
    12: '#44ffff',  // 1/12 - Cyan
    16: '#44ff44',  // 1/16 - Green
    holdNoteSnapColoringEnabled: true,
    relativeSnapMode: 'nearest',     // 'nearest' | 'forward' | 'global'
  }
};
