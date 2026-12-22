// How a difficulty's key mode is shown (the count itself is in core/systems/maps/keyMode.ts)
import { COLORS } from './uiConstants';

// One colour for the 30 keys, and another for anything past them
export const keyModeColor = (keyCount: number): string => keyCount > 30 ? COLORS.keyModeExtended : COLORS.keyMode30;
export const KEY_MODE_TEXT_COLOR = COLORS.keyModeText;
