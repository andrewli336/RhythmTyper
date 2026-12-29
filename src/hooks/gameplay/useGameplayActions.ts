// The player's actions in a run (pause, resume, retry, quit, skip intro), passed through to
// the core handlers

import { useCallback } from 'react';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { pauseGame as pauseGameUtil, handleResume as handleResumeUtil } from '../../core/play/pauseHandlers';
import { handleRetry as handleRetryUtil } from '../../core/play/retryHandler';
import { handleBackToMenu as handleBackToMenuUtil } from '../../core/play/menuHandler';
import { handleSkipIntro as handleSkipIntroUtil } from '../../core/play/skipIntroHandler';
import type { EngineRef, EngineTime } from '../../core/systems/gameplay/engineState';
import type { GameplayConfig } from '../../core/systems/gameplay/gameplayConfig';
import type { GameplaySession } from '../../core/services/gameplaySession';
import type { StateSetter } from '../../core/play/pauseHandlers';
import type { MapNote, MapTypingSection, TimingPoint } from '../../types/notes';
import type { SkinContextValue } from '../useSkin';
import type { UseGameplayFlowResult } from './useGameplayFlow';
import type { UseGameplayMediaResult } from './useGameplayMedia';
import type { TimedHitTiming } from './useJudgmentEffects';

type QuitSelection = Parameters<typeof handleBackToMenuUtil>[0]['selectedMap'];

// What the actions read from the run around them
interface GameplayActionsEnv {
  skinContext: SkinContextValue;
  getElapsedTime: () => number;
  notes: MapNote[];
  typingSections: MapTypingSection[];
  timingPoints: TimingPoint[];
  audioBuffer: AudioBuffer | null | undefined;
  // Where the video sits on the song clock, in seconds (loadedAssets.videoStartTime)
  videoStartTime: number;
  testMode: boolean;
  isReplayMode: boolean;
  onRetry: (() => void) | null | undefined;
  gameplayConfig: GameplayConfig;
  selectedMap: QuitSelection;
  activeSession: GameplaySession;
  setLastHitTiming: (timing: TimedHitTiming | null) => void;
  setGameState: StateSetter<EngineTime>;
  setIsPreparing: (preparing: boolean) => void;
  setRetryCount: StateSetter<number>;
}

interface UseGameplayActionsOptions {
  engineRef: EngineRef;
  flow: UseGameplayFlowResult;
  media: UseGameplayMediaResult;
  env: GameplayActionsEnv;
}

export interface UseGameplayActionsResult {
  pauseGame: () => void;
  handleResume: (playSound?: boolean) => void;
  handleRetry: (playSound?: boolean) => void;
  handleBackToMenu: (playSound?: boolean) => void;
  handleSkipIntro: () => void;
}

export function useGameplayActions({ engineRef, flow, media, env }: UseGameplayActionsOptions): UseGameplayActionsResult {
  const pauseGame = useCallback(() => {
    pauseGameUtil({
      engineRef, videoRef: media.videoRef, send: flow.send,
      showPauseTooltip: flow.showPauseTooltip,
      setShowPauseTooltip: flow.setShowPauseTooltip,
      setPauseMenuIndex: flow.setPauseMenuIndex,
      setPauseTooltipTriggered: flow.setPauseTooltipTriggered,
      setVideoPlaying: media.setVideoPlaying, getElapsedTime: env.getElapsedTime,
      hasCooldown: !env.isReplayMode && !env.testMode && !modsManager.isModActive('autoplay')
    });
  }, [engineRef, media.videoRef, media.setVideoPlaying, flow.showPauseTooltip, flow.setShowPauseTooltip,
      flow.send, flow.setPauseMenuIndex, flow.setPauseTooltipTriggered, env.getElapsedTime,
      env.isReplayMode, env.testMode]);

  const handleResume = useCallback((playSound = true) => {
    handleResumeUtil({
      playSound, engineRef, videoRef: media.videoRef, videoOpacity: media.videoOpacity,
      videoStartTime: env.videoStartTime, skinContext: env.skinContext, send: flow.send,
      setVideoPlaying: media.setVideoPlaying
    }).catch((error) => console.error(error));
  }, [engineRef, media.videoRef, media.videoOpacity, env.videoStartTime, media.setVideoPlaying,
      env.skinContext, flow.send]);

  const { setLastHitTiming } = env;
  const handleRetry = useCallback((playSound = true) => {
    // An old UR bar timing would draw a ghost tick on the next run
    setLastHitTiming(null);
    handleRetryUtil({
      playSound,
      engineRef,
      notes: env.notes,
      typingSections: env.typingSections,
      timingPoints: env.timingPoints,
      audioBuffer: env.audioBuffer,
      modsManager,
      skinContext: env.skinContext,
      videoElement: media.videoElement,
      testMode: env.testMode,
      onRetry: env.onRetry,
      config: env.gameplayConfig,
      send: flow.send,
      setIsPreparing: env.setIsPreparing,
      setRetryCount: env.setRetryCount,
      setGameState: env.setGameState,
      ...flow.retrySetters,
      ...media.retrySetters
    }).catch((error) => console.error(error));
  }, [
    engineRef,
    env.notes,
    env.typingSections,
    env.timingPoints,
    env.audioBuffer,
    env.skinContext,
    media.videoElement,
    env.testMode,
    env.onRetry,
    env.gameplayConfig,
    // State setters and memoized setter bundles, which are all stable
    setLastHitTiming,
    flow.send,
    env.setIsPreparing,
    env.setRetryCount,
    env.setGameState,
    flow.retrySetters,
    media.retrySetters
  ]);

  const handleBackToMenu = useCallback((playSound = true) => {
    handleBackToMenuUtil({
      playSound, skinContext: env.skinContext, engineRef, selectedMap: env.selectedMap,
      testMode: env.testMode, send: flow.send,
      setScoreScreenAnimation: flow.setScoreScreenAnimation,
      setFailAnimation: flow.setFailAnimation, onQuit: env.activeSession.onQuit
    });
  }, [engineRef, env.skinContext, env.selectedMap, env.testMode, env.activeSession,
      flow.send, flow.setScoreScreenAnimation, flow.setFailAnimation]);

  const handleSkipIntro = useCallback(() => {
    handleSkipIntroUtil(engineRef);
  }, [engineRef]);

  return { pauseGame, handleResume, handleRetry, handleBackToMenu, handleSkipIntro };
}
