import settingsManager from "../core/managers/settingsManager";
import { UI_FONT } from '../constants/fonts';

export const getUIScale = (): number => settingsManager.get('ui.scale') || 1.0;

// Scales a value by ui.scale and rounds it
export const s = (value: number): number => Math.round(value * getUIScale());

// A canvas font string with the size scaled
export const sf = (size: number, font: string = UI_FONT, weight: string = ''): string =>
  weight ? `${weight} ${s(size)}px ${font}` : `${s(size)}px ${font}`;

export const getPanelYPosition = () => s(60);

export const getCardHeight = () => s(90);

export const getDifficultyHeight = () => Math.round(getCardHeight() * 0.5);
