// Everything that judges a live run, using the live clocks
// React passes what it's showing through `update()` every render, so an input never acts
// on an old render

import { audioManager } from '../managers/audioManager';
import settingsManager from '../managers/settingsManager';
import { modsManager } from '../systems/mods/modsSystem';
import { createJudge } from '../systems/gameplay/judge';
import { toInputMs } from '../systems/timing/timingOffset';
import { advanceBreakSection, advanceSkipIntro } from '../systems/gameplay/breakAnimations';
import { drainDueInputs, replayReleaseLagMs } from '../systems/gameplay/replayInput';
import { computeLiveScoreV2 } from '../systems/scoring/scoreV2';
import { judgmentTime, visualTime, releaseLagMs } from './gameClocks';
import { getNativePlaybackRate } from './liveRates';
import { createAutoplay, type Autoplay } from './autoplay';
import { frameStamp } from './inputStamp';
import type { FrameStamp } from './inputStamp';
import type { EngineRef, EngineRunState } from '../systems/gameplay/engineState';
import type { Judge, JudgeOptions } from '../systems/gameplay/judge';
import type { JudgmentFx } from '../systems/gameplay/judgmentFx';
import type { InputType, RecordedInput } from '../systems/gameplay/inputHandlers';
import type { SettleInput } from '../systems/gameplay/replayHandlers';
import type { MapNote, MapTypingSection } from '../../types/notes';
import type { LiveChannel } from '../services/gameplaySession';

// A copy of localDatabase's ReplayRecord, since core/play can't import it
// Imported replays might not have actualChar
interface SessionReplay {
  inputs?: (Omit<RecordedInput, 'actualChar'> & { actualChar?: string | null })[];
  metadata?: { releaseOffset?: unknown } | null;
}

// What the judge is built from, rebuilt when any of these change
export interface JudgingProps {
  difficulty?: JudgeOptions['difficulty'];
  typingSections?: readonly MapTypingSection[];
  fx?: JudgmentFx;
  isReplayMode?: boolean;
  replayData?: SessionReplay | null;
}

// What React is showing
interface FlowProps {
  isPlaying?: boolean;
  isPaused?: boolean;
  showPauseMenu?: boolean;
  showFailMenu?: boolean;
  showScoreScreen?: boolean;
  ready?: boolean;
}

// What advance() reads and calls back to
interface RunProps {
  notes?: MapNote[];
  testMode?: boolean;
  lastGameplayObjectTime?: number;
  onFail?: (() => void) | null;
  onMapEnd?: (() => void) | null;
  room?: { live: LiveChannel | null } | null;
  expectedTotalJudgments?: number;
}

interface ReplayPump {
  pump(): void;
  stop(): void;
}

const sameList = (a: readonly unknown[], b: readonly unknown[] | null): boolean => !!b && a.length === b.length && a.every((v, i) => v === b[i]);

export class PlaySession {
  engineRef: EngineRef;
  getUnifiedGameTime: () => number;
  props: JudgingProps = {};
  flow: FlowProps = {};
  run: RunProps = {};
  judge: Judge | null = null;
  autoplay: Autoplay | null = null;
  autoplayKey: unknown[] | null = null;
  // The pause or fail menu is open, so autoplay holds where it is and plays nothing
  autoplayHeld = false;
  replayPump: ReplayPump | null = null;
  replayKey: unknown[] | null = null;
  // The last frame we judged, which live inputs are never stamped before
  lastFrame: FrameStamp | null = null;

  // getUnifiedGameTime: the current song time, in seconds
  constructor({ engineRef, getUnifiedGameTime }: { engineRef: EngineRef; getUnifiedGameTime: () => number }) {
    this.engineRef = engineRef;
    this.getUnifiedGameTime = getUnifiedGameTime;
  }

  // Judging checks and the run's end use the engine's phase rather than `flow`, which lags a render
  update({ judging, flow, run }: { judging: JudgingProps; flow: FlowProps; run: RunProps }): void {
    // Stop a restarting autoplay or replay first, while it has the old flow and judge, so autoplay
    // releases its held keys in the play it was in
    const autoplayKey = [flow.isPlaying, run.notes, judging.typingSections];
    const autoplayChanged = !sameList(autoplayKey, this.autoplayKey);
    const autoplayHeld = !!(flow.isPaused || flow.showPauseMenu || flow.showFailMenu);
    if (autoplayChanged) this._stopAutoplay();
    else if (autoplayHeld && !this.autoplayHeld) this.autoplay?.pause();
    this.autoplayHeld = autoplayHeld;
    const replayKey = [judging.isReplayMode, judging.replayData?.inputs, judging.replayData?.metadata, flow.isPlaying];
    const replayChanged = !sameList(replayKey, this.replayKey);
    if (replayChanged) this._stopReplay();

    this.flow = flow;
    this.run = run;
    const changed = (Object.keys(judging) as (keyof JudgingProps)[]).some(k => judging[k] !== this.props[k]);
    this.props = judging;
    if (changed || !this.judge) this.judge = this._createJudge();

    if (autoplayChanged) {
      this.autoplayKey = autoplayKey;
      this._startAutoplay();
    }
    if (replayChanged) {
      this.replayKey = replayKey;
      this._startReplay();
    }
  }

  // One autoplay per play from the start of the song, which pausing only holds
  _startAutoplay(): void {
    if (!modsManager.isModActive('autoplay') || !this.flow.isPlaying) return;
    this.autoplay = createAutoplay({
      notes: this.run.notes || [],
      typingSections: this.props.typingSections || [],
      engineRef: this.engineRef,
      simulateInput: (...args: Parameters<PlaySession['simulateInput']>) => this.simulateInput(...args),
      getUnifiedGameTime: this.getUnifiedGameTime,
    });
  }

  _stopAutoplay(): void {
    this.autoplay?.stop();
    this.autoplay = null;
  }

  // Feeds the replay's inputs in saved order, which is the order they were judged in
  _startReplay(): void {
    const { isReplayMode, replayData } = this.props;
    const inputs = replayData?.inputs;
    if (!isReplayMode || !inputs || !this.flow.isPlaying) return;
    const metadata = replayData!.metadata;
    const pump = () => {
      const state = this._state();
      // Releases play when they arrived, the play's release offset after their timestamp
      const lag = replayReleaseLagMs(metadata, getNativePlaybackRate(state));
      const { due, nextCursor } = drainDueInputs(inputs, state.replay.index, this.getUnifiedGameTime(), lag);
      state.replay.index = nextCursor;
      // actualChar is for typing sections (special characters like "/")
      for (const input of due) this.simulateInput(input.key, input.type, input.timestamp / 1000, input.actualChar);
    };
    // The render loop doesn't run in a background tab, so an interval keeps feeding inputs there
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const onVisibility = () => {
      if (intervalId) clearInterval(intervalId);
      intervalId = document.hidden ? setInterval(pump, 16) : null;
    };
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
    this.replayPump = {
      pump,
      stop: () => {
        if (intervalId) clearInterval(intervalId);
        document.removeEventListener('visibilitychange', onVisibility);
      },
    };
  }

  _stopReplay(): void {
    this.replayPump?.stop();
    this.replayPump = null;
  }

  // On unmount, stop autoplay and the replay
  dispose(): void {
    this._stopAutoplay();
    this._stopReplay();
    this.autoplayKey = null;
    this.replayKey = null;
  }

  // One frame: feed in due inputs (replay, autoplay), judge, then update the run
  step(): void {
    this.replayPump?.pump();
    if (!this.autoplayHeld) this.autoplay?.step();
    this.frame();
    this.advance();
  }

  _state(): EngineRunState {
    return this.engineRef.current.state;
  }

  _releaseLagMs(): number {
    const { isReplayMode, replayData } = this.props;
    // Replays judge at offset 0 with their saved release offset, at the play's rate, not the watch speed
    return releaseLagMs({
      isReplayMode,
      replayMetadata: replayData?.metadata,
      rate: isReplayMode ? getNativePlaybackRate(this._state()) : audioManager.getPlaybackRate(),
    });
  }

  _createJudge(): Judge {
    const { difficulty, typingSections = [], fx, isReplayMode } = this.props;
    return createJudge({
      engineRef: this.engineRef,
      difficulty,
      typingSections,
      modsManager,
      fx,
      replay: !!isReplayMode,
      nativeRate: () => getNativePlaybackRate(this._state()),
      // The visual clock (offset 0 in replays; autoplay uses its real visual time)
      drawTime: () => visualTime(this._state().time.currentTime, { isReplayMode }),
      releaseLagMs: () => this._releaseLagMs(),
      // Keys are held on the viewer's layout, the same as in live play
      layoutId: () => settingsManager.get('keyboard.layout'),
      isRunning: () => !!this.flow.isPlaying && !this.flow.isPaused,
      canSettle: (input) => this._canSettle(input),
      // Typing sections check the engine, not React's copy, which lags a render behind
      canType: () => {
        const time = this._state().time;
        const { phase } = this.engineRef.current;
        return !modsManager.isModActive('autoplay') && time.isPlaying && !time.isPaused
          && (phase === 'playing' || phase === 'results');
      },
      isAutoplay: () => modsManager.isModActive('autoplay'),
      isTouchscreen: () => !!this._state().gameplayConfig?.touchscreenInput,
      inputOptions: () => ({
        keyPressAnimation: settingsManager.get('visual.keyPressAnimation'),
        playTypeSound: () => fx!.typingSound('typesound'),
      }),
    });
  }

  // Misses only count while playing
  // Never during a retry, whose clock is stale, and never in the fail menu
  // In the pause menu, only a key release that Resume judges counts
  _canSettle(input?: SettleInput): boolean {
    const { isPlaying, isPaused } = this.flow;
    if (!isPlaying || isPaused) return false;
    const { phase } = this.engineRef.current;
    return phase === 'playing' || phase === 'results' || (phase === 'paused' && !!input?.heldBack);
  }

  // Settles any misses that are due by a live input's timestamp
  settleAt(input: SettleInput): void {
    this.judge?.settleAt(input);
  }

  // Updates typing sections up to right before a live keystroke
  typeAt(input: { judgedAt: number }): void {
    this.judge?.typeAt(input);
  }

  // An input from a replay or autoplay, `timestamp` in seconds
  simulateInput(key: string, type: InputType, timestamp: number, actualChar: string | null = null): void {
    this.judge?.playInput({ key, type, timestamp, actualChar });
  }

  // Updates the run after judging: failing, the map ending, breaks, skip intro and the live score
  advance(): void {
    const engine = this.engineRef.current;
    const state = engine.state;
    const { isReplayMode } = this.props;
    const { showScoreScreen, showPauseMenu, ready } = this.flow;
    const { testMode, lastGameplayObjectTime, onFail, onMapEnd, room, expectedTotalJudgments } = this.run;
    if (!ready) return;

    // No failing in replays, test play or No Fail, and it fires once since onFail changes the phase
    if ((state.health <= 0 || engine.flags.failPending) && engine.phase === 'playing'
      && state.time.isPlaying
      && !modsManager.isModActive('no-fail') && !testMode && !isReplayMode) {
      engine.flags.failPending = false;
      onFail?.();
    }

    if (engine.phase === 'playing' && !audioManager.isPaused) {
      const playbackRate = audioManager.getPlaybackRate() || 1;
      const adjustedTime = judgmentTime(audioManager.getCurrentTime(), { isReplayMode, rate: playbackRate });
      // One second of real time after the last note
      if (adjustedTime >= lastGameplayObjectTime! + 1.0 * playbackRate) onMapEnd?.();
    }

    if (state.time.isPlaying && !state.time.isPaused && !showPauseMenu && !showScoreScreen
      && !state.skipIntroState.isBreakActive) {
      const playbackRate = audioManager.getPlaybackRate();
      advanceBreakSection(state, {
        adjustedTime: judgmentTime(state.time.currentTime, { isReplayMode, rate: playbackRate }),
        playbackRate,
        nativeRate: getNativePlaybackRate(state),
        now: Date.now()
      });
    }

    if (state.skipIntroState.isBreakActive) {
      advanceSkipIntro(state, judgmentTime(state.time.currentTime, { isReplayMode }));
    }

    // room.live.publish throttles this itself
    if (!showScoreScreen && room?.live) {
      const scoring = state.scoringState;
      const liveScore = Math.round(scoring.score * modsManager.getScoreMultiplier());
      const liveScoreV2 = room.live.scoreV2Enabled ? computeLiveScoreV2(scoring, expectedTotalJudgments) : 0;
      room.live.publish(liveScore, scoring.maxCombo, scoring.accuracy || 0, liveScoreV2);
    }
  }

  // Judges the frame, using whole milliseconds like the input timestamps do
  frame(): void {
    if (!this.judge) return;
    const perf = performance.now();
    const nowMs = toInputMs(judgmentTime(this.getUnifiedGameTime(), {
      isReplayMode: this.props.isReplayMode, rate: audioManager.getPlaybackRate(),
    }));
    // Only a frame that settles misses holds inputs back
    // During a retry's reload the clock still reads the old attempt's time, and holding a press
    // back to it would miss every note up to that point
    this.lastFrame = frameStamp(this._canSettle(), perf, nowMs);
    this.judge.frame({ now: nowMs / 1000, releaseNow: (nowMs - this._releaseLagMs()) / 1000 });
  }
}
