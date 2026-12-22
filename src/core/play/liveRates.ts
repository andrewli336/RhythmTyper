// The viewSpeed.ts helpers at the current audio rate, for renderers and hooks
// The rules modules take the rate as an argument instead

import { audioManager } from '../managers/audioManager';
import {
  getNativePlaybackRate as nativeAt,
  getViewSpeed as viewSpeedAt,
} from '../systems/gameplay/viewSpeed';

export { getPauseAdjustedAge } from '../systems/gameplay/viewSpeed';

type RateState = Parameters<typeof nativeAt>[0];

export const getNativePlaybackRate = (engineState: RateState): number => nativeAt(engineState, audioManager.getPlaybackRate());

export const getViewSpeed = (engineState: RateState): number => viewSpeedAt(engineState, audioManager.getPlaybackRate());
