// Turns a run's inputs into judgments
// Live keyboard and touch input is handled here and settles through the PlaySession
// Replay and autoplay inputs are fed in by the PlaySession itself

import { useEffect, useCallback, useState } from 'react';
import { recordInput as recordInputUtil } from '../../core/systems/gameplay/inputHandlers';
import { PlaySession } from '../../core/play/playSession';
import { failRun, endRun } from '../../core/play/runEnd';
import { useKeyboardInput } from './useKeyboardInput';
import { useFlagMonitor } from './useFlagMonitor';
import { useTouchInput } from './input/useTouchInput';
import type { RefObject } from 'react';
import type { EngineRef, EngineTime } from '../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../core/services/gameplaySession';
import type { CustomKeysConfig } from '../../core/systems/gameplay/mapDerivedData';
import type { InputType } from '../../core/systems/gameplay/inputHandlers';
import type { JudgingProps } from '../../core/play/playSession';
import type { StateSetter, VideoRef } from '../../core/play/pauseHandlers';
import type { MapNote, MapTypingSection } from '../../types/notes';
import type { SkinContextValue } from '../useSkin';
import type { RecordInput } from './useKeyboardInput';
import type { UseGameplayActionsResult } from './useGameplayActions';
import type { UseGameplayFlowResult } from './useGameplayFlow';
import type { UseJudgmentEffectsResult, TimedHitTiming } from './useJudgmentEffects';

// What the pipeline reads from the run around it
export interface InputPipelineEnv {
  isReplayMode: boolean;
  replayData: JudgingProps['replayData'];
  notes: MapNote[];
  typingSections: MapTypingSection[];
  difficulty: JudgingProps['difficulty'];
  skinContext: SkinContextValue;
  testMode: boolean;
  getUnifiedGameTime: () => number;
  customKeysConfig: CustomKeysConfig | null | undefined;
  activeSession: GameplaySession;
  setLastHitTiming: (timing: TimedHitTiming | null) => void;
  touchscreenInput: boolean;
  isPreparing: boolean;
  lastGameplayObjectTime: number;
  expectedTotalJudgments: number;
  saveScore: () => Promise<void>;
  setGameState: StateSetter<EngineTime>;
  videoRef: VideoRef;
  setVideoPlaying: (playing: boolean) => void;
}

interface UseInputPipelineOptions {
  engineRef: EngineRef;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  gameState: EngineTime;
  flow: UseGameplayFlowResult;
  actions: UseGameplayActionsResult;
  effects: Pick<UseJudgmentEffectsResult, 'fx'>;
  env: InputPipelineEnv;
}

interface UseInputPipelineResult {
  recordInput: RecordInput;
  playSession: PlaySession;
}

export function useInputPipeline({ engineRef, canvasRef, gameState, flow, actions, effects, env }: UseInputPipelineOptions): UseInputPipelineResult {
  const { fx } = effects;

  const recordInput = useCallback((key: string, type: InputType, timestampMilliseconds: number, actualChar: string | null = null) => {
    recordInputUtil({ key, type, timestampMilliseconds, actualChar, engineRef });
  }, [engineRef]);

  // One per mount, and it's told what's showing after every render
  const [session] = useState(() => new PlaySession({ engineRef, getUnifiedGameTime: env.getUnifiedGameTime }));
  useEffect(() => {
    session.update({
      judging: {
        difficulty: env.difficulty, typingSections: env.typingSections, fx,
        isReplayMode: env.isReplayMode, replayData: env.replayData
      },
      flow: {
        isPlaying: gameState.isPlaying,
        isPaused: gameState.isPaused,
        showPauseMenu: flow.showPauseMenu,
        showFailMenu: flow.showFailMenu,
        showScoreScreen: flow.showScoreScreen,
        ready: !env.isPreparing && flow.started,
      },
      run: {
        testMode: env.testMode,
        lastGameplayObjectTime: env.lastGameplayObjectTime,
        expectedTotalJudgments: env.expectedTotalJudgments,
        room: env.activeSession,
        notes: env.notes,
        onFail: () => failRun({
          engine: engineRef.current, send: flow.send, skinContext: env.skinContext,
          setGameState: env.setGameState, videoRef: env.videoRef, setVideoPlaying: env.setVideoPlaying,
          setFailAnimation: flow.setFailAnimation,
        }),
        onMapEnd: () => endRun({
          engine: engineRef.current, send: flow.send, expectedTotalJudgments: env.expectedTotalJudgments,
          saveScore: env.saveScore, testMode: env.testMode, skinContext: env.skinContext,
        }),
      },
    });
  });

  // On unmount, autoplay lets go of its keys and the replay feed stops
  useEffect(() => () => session.dispose(), [session]);

  useFlagMonitor(engineRef);

  useKeyboardInput({
    gameState, showPauseMenu: flow.showPauseMenu, showScoreScreen: flow.showScoreScreen,
    showFailMenu: flow.showFailMenu, isReplayMode: env.isReplayMode,
    testMode: env.testMode, engineRef,
    pauseGame: actions.pauseGame,
    handleResume: actions.handleResume, handleRetry: actions.handleRetry,
    handleBackToMenu: actions.handleBackToMenu, handleSkipIntro: actions.handleSkipIntro,
    fx, recordInput, pauseMenuIndex: flow.pauseMenuIndex,
    setPauseMenuIndex: flow.setPauseMenuIndex, setFailAnimation: flow.setFailAnimation,
    setShowPauseTooltip: flow.setShowPauseTooltip,
    setPauseTooltipTriggered: flow.setPauseTooltipTriggered, difficulty: env.difficulty,
    customKeysConfig: env.customKeysConfig, session: env.activeSession,
    playSession: session
  });

  // Touch/click on the keyboard keys (experimental)
  useTouchInput(canvasRef, env.touchscreenInput);

  return {
    recordInput,
    playSession: session
  };
}
