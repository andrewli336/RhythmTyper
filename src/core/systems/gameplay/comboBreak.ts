// Pass the combo from just before the miss, not the 0 after it or one read before several misses

import { COMBO_BREAK_THRESHOLD } from '../../../constants/gameplayConstants';

export const breaksCombo = (comboBefore: number): boolean => comboBefore >= COMBO_BREAK_THRESHOLD;
