import { DEFAULT_COLOR_SKIN } from '../../constants/defaultColorSkin';
import type { ColorSkin, RgbaColor } from '../../constants/defaultColorSkin';
import { rgbToHex, rgbaToCss } from './colorUtils';
import settingsManager from '../managers/settingsManager';

export type KeyState = 'normal' | 'hover' | 'pressed';

export interface KeyStyle {
  fillColor: string;
  borderColor: string;
  borderWidth: number;
  textColor: string;
  fontSize: number;
}

let currentSkin: ColorSkin | null = null;

// Cached until refreshColorSkin() rereads the setting
export const getColorSkin = (): ColorSkin => {
  if (currentSkin) return currentSkin;
  try {
    currentSkin = { ...DEFAULT_COLOR_SKIN, ...settingsManager.get('skin', 'customColors') };
  } catch (error) {
    // We can't read settings (no localStorage), so use the defaults
    console.error(error);
    currentSkin = { ...DEFAULT_COLOR_SKIN };
  }
  return currentSkin;
};

export const refreshColorSkin = (): ColorSkin => {
  currentSkin = null;
  return getColorSkin();
};

export const rgbaToHex = (rgba: RgbaColor): string => rgbToHex(rgba.r, rgba.g, rgba.b);

const STATE_COLORS = {
  pressed: ['keyPressedColor', 'keyLabelPressedColor'],
  hover: ['keyHoverColor', 'keyLabelHoverColor'],
  normal: ['keyColor', 'keyLabelColor'],
} as const satisfies Record<KeyState, readonly [keyof ColorSkin, keyof ColorSkin]>;

// The colour skin is merged over the defaults, so every colour is always set
export const getKeyStyle = (state: KeyState = 'normal'): KeyStyle => {
  const skin = getColorSkin();
  const [fill, text] = STATE_COLORS[state];
  return {
    fillColor: rgbaToCss(skin[fill]),
    borderColor: rgbaToCss(skin.keyBorderColor),
    borderWidth: skin.keyBorderThickness,
    textColor: rgbaToCss(skin[text]),
    fontSize: skin.keyLabelSize + (state === 'pressed' ? 2 : 0),
  };
};
