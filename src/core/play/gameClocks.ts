// The offset each gameplay clock runs on
// Replays run the judgment and visual clocks at 0, since their recorded times already include
// the offsets, and run the release clock at the play's saved release offset

import settingsManager from '../managers/settingsManager';
import { audioManager } from '../managers/audioManager';
import { applyOffset, releaseLagMsAt } from '../systems/timing/timingOffset';
import { getAudioOffsetMs, getReleaseLatencyMs } from './onlineOffset';
import { replayReleaseLagMs } from '../systems/gameplay/replayInput';

interface ClockOptions {
  isReplayMode?: boolean;
  rate?: number;
}

// The judgment clock: when notes are judged and typing input windows open
export const judgmentOffsetMs = ({ isReplayMode = false }: ClockOptions = {}): number =>
  isReplayMode ? 0 : getAudioOffsetMs();

// How far the release clock lags the judgment clock, in whole ms of song time
export const releaseLagMs = ({ isReplayMode = false, replayMetadata, rate = audioManager.getPlaybackRate() }: ClockOptions & {
  replayMetadata?: Parameters<typeof replayReleaseLagMs>[0];
} = {}): number =>
  isReplayMode ? replayReleaseLagMs(replayMetadata, rate) : releaseLagMsAt(getReleaseLatencyMs(), rate);

// The visual clock: where approach circles and typing text get drawn
export const visualOffsetMs = ({ isReplayMode = false }: ClockOptions = {}): number =>
  isReplayMode ? 0 : getAudioOffsetMs() + settingsManager.get('timing.visualOffset');

// A raw audio time (seconds) on the judgment clock
export const judgmentTime = (raw: number, { isReplayMode = false, rate = audioManager.getPlaybackRate() }: ClockOptions = {}): number =>
  applyOffset(raw, judgmentOffsetMs({ isReplayMode }), rate);

// A raw audio time on the visual clock (see judgmentTime)
export const visualTime = (raw: number, { isReplayMode = false, rate = audioManager.getPlaybackRate() }: ClockOptions = {}): number =>
  applyOffset(raw, visualOffsetMs({ isReplayMode }), rate);
