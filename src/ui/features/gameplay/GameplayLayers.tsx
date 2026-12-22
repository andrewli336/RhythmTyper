// Every gameplay overlay
// It's not wrapped in React.memo, so it re-renders with GameplayRenderer and the
// per-render values and draw functions stay current

import { useState, useEffect, useCallback } from 'react';
import URBar from './URBar';
import { getViewSpeed } from '../../../core/play/liveRates';
import { UI_FONT } from '../../../constants/fonts';
import { modsManager } from '../../../core/systems/mods/modsSystem';
import settingsManager from '../../../core/managers/settingsManager';
import { getScoreData } from '../../../core/systems/scoring/rankingSystem';
import { calculateHitWindows } from '../../../../shared/scoring/odCalculations';
import { resolveOD } from '../../../core/systems/gameplay/gameplayConfig';
import { useSettingsCategories } from '../../../hooks/useSetting';
import { useSkin } from '../../../hooks/useSkin';
import { useInTypingSection } from '../../../hooks/gameplay/useInTypingSection';
import { FailMenu } from './FailMenu';
import { ScoreScreen } from './ScoreScreen';
import { PauseMenu, PauseTooltip } from './PauseMenu';
import { MapOffsetToast } from './MapOffsetToast';
import { PlaybackSpeedControls } from './PlaybackSpeedControls';
import { ParticleEffect, JudgmentPopups } from './VisualEffects';
import { GameHUD } from './GameHUD';
import { GameLeaderboard } from './GameLeaderboard';
import { NotesRenderer } from './NotesRenderer';
import { BreakSectionUI, SkipIntroUI } from './BreakUI';
import type { MutableRefObject, RefObject } from 'react';
import type { EngineRef, EngineTime } from '../../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../../core/services/gameplaySession';
import type { CustomKeysConfig } from '../../../core/systems/gameplay/mapDerivedData';
import type { ComputedKeyboard } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { LibraryMap, LoadedDifficulty } from '../../../core/systems/maps/mapParts';
import type { ReplayData } from '../../../core/play/startReplay';
import type { BoardRow } from './retryBoard';
import type { UseGameplayFlowResult } from '../../../hooks/gameplay/useGameplayFlow';
import type { UseGameplayActionsResult } from '../../../hooks/gameplay/useGameplayActions';
import type { TimedHitTiming } from '../../../hooks/gameplay/useJudgmentEffects';
import type { MapNote, MapTypingSection, TimingPoint } from '../../../types/notes';

interface GameplayLayersProps {
  engineRef: EngineRef;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cachedKeyboardLayoutRef: MutableRefObject<ComputedKeyboard | null>;
  flow: UseGameplayFlowResult;
  actions: UseGameplayActionsResult;
  activeSession: GameplaySession;
  testMode: boolean;
  gameState: EngineTime;
  isPreparing: boolean;
  retryCount: number;
  lastHitTiming: TimedHitTiming | null;
  map: Pick<LibraryMap, 'songName' | 'artistName'> | null | undefined;
  difficulty: LoadedDifficulty | null | undefined;
  notes: MapNote[];
  leaderboardScores: readonly BoardRow[] | null | undefined;
  typingSections: MapTypingSection[];
  timingPoints: TimingPoint[];
  customKeysConfig: CustomKeysConfig;
  isReplayMode: boolean;
  replayData: ReplayData | null | undefined;
  expectedTotalJudgments: number;
  lastGameplayObjectTime: number;
  getUnifiedGameTime: () => number;
  getVisualGameTime: () => number;
  getElapsedTime: () => number;
}

export function GameplayLayers({
  engineRef, canvasRef, cachedKeyboardLayoutRef, flow, actions, activeSession, testMode,
  gameState, isPreparing, retryCount, lastHitTiming, map, difficulty, notes,
  leaderboardScores, typingSections, timingPoints, customKeysConfig, isReplayMode,
  replayData, expectedTotalJudgments, lastGameplayObjectTime, getUnifiedGameTime,
  getVisualGameTime, getElapsedTime
}: GameplayLayersProps) {
  const settings = useSettingsCategories('visual', 'keyboard', 'ui');
  const skinContext = useSkin();

  const {
    serverPP, ppSubmissionStarted,
    showFailMenu, failAnimation,
    hoveredFailButton, setHoveredFailButton,
    hoveredScoreButton, setHoveredScoreButton,
    showScoreScreen, scoreScreenAnimation,
    showPauseMenu, pauseMenuIndex,
    showPauseTooltip, pauseTooltipTriggered
  } = flow;
  // The run is being drawn, so we're past its loading screen (or a retry's)
  const onScreen = flow.started && !isPreparing;
  const { handleResume, handleRetry, handleBackToMenu } = actions;

  const [capsLockOn, setCapsLockOn] = useState(false);
  // Kept stable so URBar's cleanup interval doesn't restart on every render
  const getURBarSpeed = useCallback(() => getViewSpeed(engineRef.current.state), [engineRef]);

  useEffect(() => {
    const handleKeyEvent = (e: KeyboardEvent) => {
      if (e.getModifierState) {
        setCapsLockOn(e.getModifierState('CapsLock'));
      }
    };

    window.addEventListener('keydown', handleKeyEvent);
    window.addEventListener('keyup', handleKeyEvent);

    return () => {
      window.removeEventListener('keydown', handleKeyEvent);
      window.removeEventListener('keyup', handleKeyEvent);
    };
  }, []);

  // Only during a typing section, with a lead-in so the CSS fade-in ends as the section starts
  const inTypingSection = useInTypingSection(
    typingSections, settings.ui.showCapsLockIndicator, settings.visual.typingFadeDuration, isReplayMode);

  useEffect(() => {
    const handleLeaderboardToggle = (e: KeyboardEvent) => {
      const activeTypingState = engineRef.current.state.activeTypingState;
      if (activeTypingState && activeTypingState.section) {
        return;
      }

      const keybind = settingsManager.get('keybinds.leaderboard');
      if (e.key === keybind) {
        e.preventDefault();
        const current = settingsManager.get('ui.inGameLeaderboard');
        settingsManager.set('ui.inGameLeaderboard', !current);
      }
    };
    window.addEventListener('keydown', handleLeaderboardToggle);
    return () => window.removeEventListener('keydown', handleLeaderboardToggle);
  }, [engineRef]);

  // Deliberately worked out on every parent render
  const keyboardSize = settings.keyboard.size;
  const keyboardSpacing = settings.keyboard.spacing;
  const keyboardRowSpacing = settings.keyboard.rowSpacing;
  const keyboardOffsets = { x: settings.keyboard.offsetX, y: settings.keyboard.offsetY };

  const scoreData = getScoreData(engineRef.current.state.scoringState, modsManager.getScoreMultiplier());

  // The clock is frozen while the pause or fail menu is open, so this is the time it stopped at
  const songProgress = lastGameplayObjectTime > 0
    ? Math.max(0, Math.min(100, Math.round((getUnifiedGameTime() / lastGameplayObjectTime) * 100)))
    : 0;

  return (
    <>
      {!showScoreScreen && (
        <div style={{ opacity: showPauseMenu ? 0.3 : 1, pointerEvents: 'none' }}>
          {/* Sits above the UR bar and fades in and out with the typing text (typingFadeDuration) */}
          {settings.ui.showCapsLockIndicator && (
            <div
              style={{
                position: 'fixed',
                bottom: '100px',
                left: '50%',
                transform: 'translateX(-50%)',
                color: 'var(--accent-primary)',
                fontSize: '24px',
                fontFamily: UI_FONT,
                fontWeight: '700',
                textShadow: '0 0 10px color-mix(in srgb, var(--accent-primary) 50%, transparent)',
                pointerEvents: 'none',
                zIndex: 1000,
                letterSpacing: '1px',
                opacity: capsLockOn && inTypingSection ? 1 : 0,
                transition: `opacity ${settings.visual.typingFadeDuration}s ease`
              }}
            >
              CAPS LOCK ON
            </div>
          )}

          <URBar
            lastHitTiming={lastHitTiming}
            timingWindows={calculateHitWindows(resolveOD(difficulty, engineRef.current.state.gameplayConfig))}
            scale={settings.ui.urBarScale ?? 1.0}
            isPaused={showPauseMenu || showFailMenu}
            getSpeed={getURBarSpeed}
          />
        </div>
      )}

      {/* The playback speed slider, for autoplay and replays */}
      <PlaybackSpeedControls
        label={isReplayMode ? 'Replay Speed' : 'Autoplay Speed'}
        show={(modsManager.isModActive('autoplay') || isReplayMode) && onScreen &&
              !showScoreScreen && !showFailMenu && !settings.ui.hideGameplayUI}
        isPaused={showPauseMenu}
      />

      <PauseTooltip
        show={(showPauseTooltip || pauseTooltipTriggered) && gameState.isPlaying && !showPauseMenu && !showScoreScreen && !showFailMenu}
      />

      <MapOffsetToast />

      <PauseMenu
        show={showPauseMenu}
        onResume={handleResume}
        onRetry={handleRetry}
        onBackToMenu={handleBackToMenu}
        testMode={testMode}
        selectedIndex={pauseMenuIndex}
        songProgress={songProgress}
      />

      {/* Canvas overlays, each registering a draw function on canvasRef */}
      <FailMenu
        show={showFailMenu}
        animation={failAnimation}
        hoveredButton={hoveredFailButton}
        onHoverChange={setHoveredFailButton}
        onRetry={() => {
          flow.resetFail();
          handleRetry();
        }}
        onBackToMenu={() => {
          flow.resetFail();
          if (activeSession.onShowResults) {
            activeSession.onShowResults();
          } else {
            handleBackToMenu();
          }
        }}
        testMode={testMode}
        canvasRef={canvasRef}
        session={activeSession}
        songProgress={songProgress}
      />

      <ScoreScreen
        show={showScoreScreen}
        animation={scoreScreenAnimation}
        hoveredButton={hoveredScoreButton}
        onHoverChange={setHoveredScoreButton}
        onRetry={handleRetry}
        onBackToMenu={handleBackToMenu}
        session={activeSession}
        testMode={testMode}
        scoreData={scoreData}
        map={map}
        difficulty={difficulty}
        isReplayMode={isReplayMode}
        replayData={replayData}
        serverPP={serverPP}
        ppSubmissionStarted={ppSubmissionStarted}
        canvasRef={canvasRef}
        engineRef={engineRef}
        customKeysConfig={customKeysConfig}
        activeSkin={skinContext.activeSkin}
      />

      <ParticleEffect
        show={onScreen}
        canvasRef={canvasRef}
        engineRef={engineRef}
      />

      <JudgmentPopups
        show={onScreen}
        canvasRef={canvasRef}
        engineRef={engineRef}
        skinContext={skinContext}
        hidePerfectJudgments={settings.visual.hidePerfectJudgments}
      />

      <GameHUD
        show={onScreen && !showScoreScreen}
        map={map}
        difficulty={difficulty}
        notes={notes}
        typingSections={typingSections}
        engineRef={engineRef}
        canvasRef={canvasRef}
        expectedTotalJudgments={expectedTotalJudgments}
        getElapsedTime={getElapsedTime}
      />

      <GameLeaderboard
        show={settings.ui.inGameLeaderboard && onScreen && !showScoreScreen}
        leaderboardScores={leaderboardScores}
        engineRef={engineRef}
        canvasRef={canvasRef}
        retryCount={retryCount}
        session={activeSession}
        expectedTotalJudgments={expectedTotalJudgments}
        replayData={replayData}
      />

      <NotesRenderer
        show={onScreen && !showScoreScreen}
        engineRef={engineRef}
        skinContext={skinContext}
        showScoreScreen={showScoreScreen}
        showPauseMenu={showPauseMenu}
        isReplayMode={isReplayMode}
        keyboardSize={keyboardSize}
        keyboardSpacing={keyboardSpacing}
        keyboardRowSpacing={keyboardRowSpacing}
        keyboardOffsets={keyboardOffsets}
        customKeysConfig={customKeysConfig}
        getVisualGameTime={getVisualGameTime}
        canvasRef={canvasRef}
        timingPoints={timingPoints}
        cachedKeyboardLayoutRef={cachedKeyboardLayoutRef}
      />

      <BreakSectionUI
        show={onScreen}
        engineRef={engineRef}
        isReplayMode={isReplayMode}
        canvasRef={canvasRef}
      />

      <SkipIntroUI
        show={onScreen}
        engineRef={engineRef}
        canvasRef={canvasRef}
      />
    </>
  );
}
