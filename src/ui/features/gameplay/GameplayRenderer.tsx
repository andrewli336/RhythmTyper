// A single play, wiring the engine, its hooks and the canvas overlays together
import { useState, useRef, useMemo, useEffect } from "react";
import { loadSkinHitsounds } from "../../../core/managers/skinAudio";
import { COLORS } from '../../../constants/uiConstants';
import { createGameplayConfig } from "../../../core/play/liveGameplayConfig";
import { getNoteFadeDuration } from '../../../core/rendering/noteApproach';
import { createEngineState } from "../../../core/systems/gameplay/engineState";
import { buildCustomKeysConfig } from "../../../core/systems/gameplay/mapDerivedData";
import { useSkin } from '../../../hooks/useSkin';
import { useSettingsCategories } from '../../../hooks/useSetting';
import { useGameplayMedia } from '../../../hooks/gameplay/useGameplayMedia';
import { useGameplayFlow } from '../../../hooks/gameplay/useGameplayFlow';
import { useGameplayActions } from '../../../hooks/gameplay/useGameplayActions';
import { useScoreSubmission } from '../../../hooks/gameplay/useScoreSubmission';
import { useRetryBoard } from '../../../hooks/gameplay/useRetryBoard';
import { useJudgmentEffects } from '../../../hooks/gameplay/useJudgmentEffects';
import { useOnTimeHitsounds } from '../../../hooks/gameplay/useOnTimeHitsounds';
import { useModifierGuard } from '../../../hooks/gameplay/useModifierGuard';
import { useInputPipeline } from '../../../hooks/gameplay/useInputPipeline';
import { useRenderLoop } from '../../../hooks/gameplay/useRenderLoop';
import { useGameStateExport } from '../../../hooks/gameplay/useGameStateExport';
import { useReplayModsRestore } from '../../../hooks/gameplay/useReplayModsRestore';
import { GameplayLayers } from './GameplayLayers';
import { useCursorVisibility } from '../../../hooks/gameplay/useCursorVisibility';
import { useGameplayInitialization } from '../../../hooks/gameplay/useGameplayInitialization';
import { useGameTiming } from '../../../hooks/gameplay/useGameTiming';
import { useNotesInitialization } from '../../../hooks/gameplay/useNotesInitialization';
import { useGameplayEventHandlers } from '../../../hooks/gameplay/useGameplayEventHandlers';
import { useAttemptTracking } from '../../../hooks/gameplay/useAttemptTracking';
import { useMirroredGameState } from '../../../hooks/gameplay/useMirroredGameState';
import { useActiveOnlineOffset } from '../../../hooks/gameplay/useActiveOnlineOffset';
import { useGameplayCanvasContext } from '../../../hooks/gameplay/useGameplayCanvasContext';
import { useGameplayDifficulty } from '../../../hooks/gameplay/useGameplayDifficulty';
import type { Engine, EngineRef } from '../../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../../core/services/gameplaySession';
import type { GameplayConfig } from '../../../core/systems/gameplay/gameplayConfig';
import type { GameAssets } from '../../../core/systems/maps/assetPreloader';
import type { DifficultyMeta, LibraryMap } from '../../../core/systems/maps/mapParts';
import type { ComputedKeyboard } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { GameCanvasContext } from '../../../core/rendering/simpleCanvasSetup';
import type { InputPipelineEnv } from '../../../hooks/gameplay/useInputPipeline';
import type { LoadedDifficulty } from '../../../core/systems/maps/mapParts';
import type { ReplayData } from '../../../core/navigation/startReplay';
import type { GameplayDifficulty } from '../../../hooks/gameplay/useGameplayDifficulty';
import type { OnGameEnd } from '../../../hooks/gameplay/useScoreSubmission';
import type { RetryBoardSelection, UseRetryBoardOptions } from '../../../hooks/gameplay/useRetryBoard';
import type { TimedHitTiming } from '../../../hooks/gameplay/useJudgmentEffects';

// The map and difficulty, plus song select's board when it came from there
export interface GameplaySelection extends RetryBoardSelection {
  map: LibraryMap & { id?: string };
  difficulty: DifficultyMeta & { id?: string };
}

interface GameplayRendererProps {
  selectedMap: GameplaySelection | null | undefined;
  loadedAssets: GameAssets | null | undefined;
  onRetry?: (() => void) | null;
  startTime?: number;
  replayData?: ReplayData | null;
  editorPlaybackRate?: number;
  editorPreservePitch?: boolean;
  session: GameplaySession;
  config?: GameplayConfig | null;
  onGameEnd?: OnGameEnd | null;
  reloadBoard?: UseRetryBoardOptions['reloadBoard'];
}

function GameplayRenderer({ selectedMap, loadedAssets, onRetry, startTime = 0, replayData = null, editorPlaybackRate = 1.0, editorPreservePitch = false, session, config = null, onGameEnd = null, reloadBoard = null }: GameplayRendererProps) {
  // Values that change every frame live in engineRef
  // React state is only for UI that changes now and then, like pausing, the end and menus

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<GameCanvasContext>(null);
  const cachedKeyboardLayoutRef = useRef<ComputedKeyboard>(null);

  // The run's session rules
  const activeSession = session;
  // Editor test-play is part of the session, not its own prop
  const testMode = activeSession.mode === 'editorTest';

  // The run's mods and their values (see gameplayConfig.ts)
  // A replay gets them from the host, and live play uses the player's own
  const gameplayConfig = useMemo(
    () => config ?? createGameplayConfig({ replayMetadata: replayData?.metadata ?? null }),
    // A replay's data stays the same while mounted, and only a config from the host can change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config]);

  const engineRef = useRef<Engine | null>(null) as EngineRef;
  if (engineRef.current === null) {
    engineRef.current = createEngineState({ noteFadeDuration: getNoteFadeDuration });
    // Test-play starts at the editor's playhead
    // It's set once when created, because setting it every render rewound a paused clock
    if (testMode && startTime > 0) engineRef.current.state.time.currentTime = startTime;
  }
  // Everything that needs the run's OD, rate and mods reads them here, through resolveOD
  // That way judging, miss detection and the score screen agree
  engineRef.current.state.gameplayConfig = gameplayConfig;

  const skinContext = useSkin();
  // `background` is in here because useGameplayMedia reads it from this object
  const settings = useSettingsCategories('performance', 'keybinds', 'background');

  useEffect(() => {
    void loadSkinHitsounds(skinContext);
    // The context value is new every provider render, but the hitsounds only change with activeSkin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skinContext.activeSkin]);

  const isReplayMode = replayData !== null;

  useReplayModsRestore({ engineRef, isReplayMode, replayData });

  const [gameState, setGameState] = useMirroredGameState(engineRef);

  const [retryCount, setRetryCount] = useState(0);

  const {
    INITIAL_DELAY, getUnifiedGameTime, getVisualGameTime, getElapsedTime
  } = useGameTiming({ retryCount, engineRef });

  // Flow state: pause, fail and score menus, animations, and whether the score was submitted
  const flow = useGameplayFlow({ engineRef });
  const {
    showFailMenu, failAnimation,
    showScoreScreen,
    showPauseMenu
  } = flow;

  const [lastHitTiming, setLastHitTiming] = useState<TimedHitTiming | null>(null);

  const hasPreloadedAssets = !!loadedAssets?.audioBuffer;
  const [isPreparing, setIsPreparing] = useState(!hasPreloadedAssets);

  const { map, difficulty: selectedDifficulty } = selectedMap || {};
  const { audioBuffer, audioUrl, backgroundImage, videoElement: rawVideoElement, videoStartTime = 0, difficultyData } = loadedAssets || {};

  // The selection's difficulty is only a metadata row, without custom key flags or typing sections
  // loadedAssets.difficulty is that row merged with its data, so it's used first
  // That keeps a 40K map's number row in the layout and the typing sections in the pp inputs
  const difficulty: GameplayDifficulty | undefined = loadedAssets?.difficulty || selectedDifficulty;

  useActiveOnlineOffset({ testMode, isReplayMode, map });

  // The video and background media
  const media = useGameplayMedia({
    engineRef, rawVideoElement, backgroundImage, settings, retryCount,
    setIsPreparing
  });
  const {
    videoRef, videoElement, showVideo,
    videoPlaying, setVideoPlaying, videoOpacity,
    backgroundImageOpacity, videoReady
  } = media;

  useGameplayCanvasContext({ canvasRef, ctxRef, videoElement, settings });

  const {
    notes, bursts, typingSections, timingPoints,
    lastGameplayObjectTime, firstGameplayObjectTime, expectedTotalJudgments
  } = useGameplayDifficulty({ engineRef, difficultyData, difficulty, loadedAssets, gameplayConfig, isReplayMode, retryCount, testMode, startTime });

  useNotesInitialization({ notes, bursts, typingSections, testMode, startTime, engineRef });

  // audio.hitsoundsOnTime: plays every note's hitsound right at its song time
  useOnTimeHitsounds({ notes, engineRef, showPauseMenu, showFailMenu, failAnimation });

  // Stops a stray Ctrl, Alt, Tab or Windows key press from taking you out of the play
  useModifierGuard({ started: flow.started, showPauseMenu, showFailMenu, showScoreScreen, testMode });

  // The actions the player can take (pause, resume, retry, quit, skip)
  const actions = useGameplayActions({
    engineRef,
    flow,
    media,
    env: {
      skinContext, getElapsedTime, notes, typingSections, timingPoints, audioBuffer,
      videoStartTime, testMode, isReplayMode, onRetry, gameplayConfig, selectedMap, activeSession,
      setLastHitTiming, setGameState, setIsPreparing, setRetryCount
    }
  });
  const { pauseGame, handleSkipIntro } = actions;

  // Deliberately a new object every render, because things rely on it changing (mapDerivedData.ts)
  const customKeysConfig = buildCustomKeysConfig(map as Parameters<typeof buildCustomKeysConfig>[0], difficulty);

  // Everything that reacts to a judgment (hitsounds, popups, particles, hit and glow effects)
  const effects = useJudgmentEffects({ engineRef, skinContext, timingPoints, cachedKeyboardLayoutRef, setLastHitTiming });

  // Set up the audio and start the play
  useGameplayInitialization({
    audioBuffer, audioUrl, timingPoints, notes, typingSections, loadedAssets: loadedAssets!, difficulty,
    testMode, startTime, config: gameplayConfig, editorPlaybackRate, editorPreservePitch,
    isReplayMode, replayData, INITIAL_DELAY,
    send: flow.send, setGameState,
    engineRef, videoRef
  });

  // Builds the score when the run ends and hands it off through onGameEnd
  const { saveScore } = useScoreSubmission({
    engineRef, flow, attempt: retryCount, isReplayMode, difficulty, notes, typingSections,
    getElapsedTime, testMode, selectedMap, onGameEnd, activeSession
  });

  // The in-game board's rows, re-read after a retry so the play you just set shows up
  const leaderboardScores = useRetryBoard({ selectedMap, retryCount, reloadBoard });

  // Exposes getGameState for browser extensions and stream overlays
  useGameStateExport({ engineRef, map, difficulty, showPauseMenu, showScoreScreen, expectedTotalJudgments });

  // Input handling: live input, replay playback, autoplay and miss detection
  const pipeline = useInputPipeline({
    engineRef,
    canvasRef,
    gameState,
    flow,
    actions,
    effects,
    env: {
      isReplayMode,
      replayData: replayData as InputPipelineEnv['replayData'],
      notes,
      typingSections,
      difficulty,
      skinContext,
      testMode,
      getUnifiedGameTime,
      customKeysConfig,
      activeSession,
      setLastHitTiming,
      touchscreenInput: gameplayConfig.touchscreenInput,
      isPreparing,
      lastGameplayObjectTime,
      expectedTotalJudgments,
      // How the run ends (core/play/runEnd.ts)
      saveScore,
      setGameState,
      videoRef,
      setVideoPlaying,
    }
  });
  const { playSession } = pipeline;

  useGameplayEventHandlers({
    gameState, showPauseMenu, showFailMenu, showScoreScreen, pauseGame, handleSkipIntro,
    canvasRef, engineRef,
    fullscreenKeybind: settings.keybinds.fullscreen, session: activeSession
  });

  // Unfinished attempts still count toward playtime, finished ones when they're submitted
  useAttemptTracking({
    engineRef,
    attempt: retryCount,
    counted: !isReplayMode && !testMode,
    mapsetId: map?.mapsetId || map?.id,
    difficultyName: selectedDifficulty?.name,
    spanStartSec: firstGameplayObjectTime,
    spanEndSec: lastGameplayObjectTime,
    showFailMenu
  });

  // ScoreScreen handles its own hover since it has the buttons'
  // geometry, and a second listener here would fight it

  useCursorVisibility({
    canvasRef, showPauseMenu, showScoreScreen, showFailMenu, isPreparing,
    started: flow.started, touchscreenInput: gameplayConfig.touchscreenInput
  });

  // The render function, and its subscription to the canvas and GameLoop
  useRenderLoop({
    canvasRef,
    ctxRef,
    engineRef,
    playSession,
    rendererParams: {
      ctxRef, videoRef, canvasRef, engineRef,
      backgroundImage, backgroundImageOpacity, videoOpacity, videoReady,
      isPreparing, phase: flow.phase, started: flow.started,
      difficulty, map,
      showVideo, videoStartTime, videoPlaying,
      showPauseMenu, showFailMenu, showScoreScreen,
      typingSections, isReplayMode,
      getElapsedTime, INITIAL_DELAY, setVideoPlaying
    }
  });

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: getComputedStyle(document.documentElement).getPropertyValue('--bg-primary') || COLORS.background,
      overflow: 'hidden'
    }}>
      <canvas ref={canvasRef} style={{ userSelect: 'none' }} />

      <GameplayLayers
        engineRef={engineRef}
        canvasRef={canvasRef}
        cachedKeyboardLayoutRef={cachedKeyboardLayoutRef}
        flow={flow}
        actions={actions}
        activeSession={activeSession}
        testMode={testMode}
        gameState={gameState}
        isPreparing={isPreparing}
        retryCount={retryCount}
        lastHitTiming={lastHitTiming}
        map={map}
        difficulty={difficulty as LoadedDifficulty}
        notes={notes}
        leaderboardScores={leaderboardScores}
        typingSections={typingSections}
        timingPoints={timingPoints}
        customKeysConfig={customKeysConfig}
        isReplayMode={isReplayMode}
        replayData={replayData}
        expectedTotalJudgments={expectedTotalJudgments}
        lastGameplayObjectTime={lastGameplayObjectTime}
        getUnifiedGameTime={getUnifiedGameTime}
        getVisualGameTime={getVisualGameTime}
        getElapsedTime={getElapsedTime}
      />
    </div>
  );
}

export default GameplayRenderer;