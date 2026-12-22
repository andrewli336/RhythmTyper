// A retry resets the run in place (the renderer doesn't remount), then restarts after the delay

import { audioManager } from '../managers/audioManager';
import settingsManager from "../managers/settingsManager";
import { playSoundWithSkin, type SkinAudioSource } from '../managers/skinAudio';
import { startingSkipIntroState } from '../systems/gameplay/breakCalculations';
import { canHappen } from './runPhase';
import { resetRun } from './resetRun';
import { applyPlayRate, makeTimeUpdateCallback, scheduleStartAudio, waitForSoundTouch } from './playRate';
import type { EngineRef, EngineTime } from '../systems/gameplay/engineState';
import type { GameplayConfig } from '../systems/gameplay/gameplayConfig';
import type { ModsManager } from '../systems/mods/modsSystem';
import type { SendRunEvent } from './runPhase';
import type { StateSetter } from './pauseHandlers';
import type { MapNote, MapTypingSection, TimingPoint } from '../../types/notes';

interface RetryOptions {
  playSound?: boolean;
  engineRef: EngineRef;
  config: GameplayConfig;
  notes: MapNote[];
  typingSections: MapTypingSection[];
  timingPoints: TimingPoint[];
  audioBuffer: AudioBuffer | null | undefined;
  modsManager: Pick<ModsManager, 'applyModEffects'>;
  skinContext: SkinAudioSource | null;
  videoElement: HTMLVideoElement | null | undefined;
  testMode: boolean;
  onRetry?: (() => void) | null;
  send: SendRunEvent;
  setIsPreparing: (preparing: boolean) => void;
  setRetryCount: StateSetter<number>;
  setScoreScreenAnimation: (value: number) => void;
  resetSubmission: () => void;
  setFailAnimation: (value: number) => void;
  setGameState: StateSetter<EngineTime>;
  setShowVideo: (show: boolean) => void;
  setVideoOpacity: (opacity: number) => void;
  setBackgroundImageOpacity: (opacity: number) => void;
  setVideoPlaying: (playing: boolean) => void;
}

// A retry from play, a menu or the score screen, which test-play hands to the editor (`onRetry`)
export async function handleRetry({
  playSound = true, engineRef, config, notes, typingSections, timingPoints, audioBuffer,
  modsManager, skinContext, videoElement, testMode, onRetry, send,
  setIsPreparing, setRetryCount, setScoreScreenAnimation, resetSubmission,
  setFailAnimation, setGameState, setShowVideo, setVideoOpacity,
  setBackgroundImageOpacity, setVideoPlaying
}: RetryOptions): Promise<void> {
  const engine = engineRef.current;
  // Not while loading, and not twice, since a second retry would restart the reload
  if (!canHappen(engine.phase, 'retry')) return;

  // The attempt we're leaving counts toward playtime, so end it before its clock gets reset
  engine.callbacks?.endAttempt?.('retry');

  if (playSound) {
    playSoundWithSkin('buttonsound', skinContext);
  }

  if (testMode && onRetry) {
    onRetry();
    return;
  }

  send('retry');
  resetRun(engine);

  // Nothing from the old attempt is allowed to play or be timed after this point
  audioManager.setTimeUpdateCallback(null);
  audioManager.stop();

  // Video handling waits on this again
  engine.flags.preparationComplete = false;
  setIsPreparing(true);

  // The new attempt's replay records from scratch, and a replay plays from the top
  engine.state.inputHistory = [];
  engine.state.replay.index = 0;

  // The retry delay instead of the first play's, and a fresh attempt to submit
  setRetryCount(prev => prev + 1);
  resetSubmission();
  setScoreScreenAnimation(0);
  setFailAnimation(0);

  const initialGameState: EngineTime = {
    isPlaying: false,
    isPaused: false,
    currentTime: 0,
    pauseStartTime: null,
  };
  engine.state.time = initialGameState;
  setGameState(initialGameState);
  engine.state.elapsedTime = 0;

  setShowVideo(true);
  setVideoOpacity(videoElement ? settingsManager.get('background.backgroundVideoOpacity') : 0);
  setBackgroundImageOpacity(videoElement ? 0 : settingsManager.get('background.backgroundImageOpacity'));

  // Back to the start, otherwise the video freezes on the retry
  if (videoElement) {
    videoElement.pause();
    videoElement.currentTime = 0;
    setVideoPlaying(false);
    engine.flags.videoPlayPending = false;
  }

  // Read it now, since the setting might change before the timeout fires
  const actualRetryDelay = settingsManager.get('game.retryDelay');

  engineRef.current.timers.retryTimeoutId = setTimeout(async () => {
    try {
      engineRef.current.timers.retryTimeoutId = null;

      // Cancelled (Escape quits a retry's reload)
      if (engineRef.current.phase !== 'retrying') {
        setIsPreparing(false);
        return;
      }

      if (!audioManager.audioContext || audioManager.audioContext.state === 'suspended') {
        await audioManager.init();
      }
      if (engineRef.current.phase !== 'retrying') {
        setIsPreparing(false);
        return;
      }

      if (!audioManager.audioBuffer && audioBuffer) {
        audioManager.audioBuffer = audioBuffer;
        audioManager.duration = audioBuffer.duration;
      }

      // The mods' rate first, then the audio reset, which keeps it (the same as the first start)
      const modifiedSettings = modsManager.applyModEffects({
        playbackRate: 1.0,
        preservesPitch: false,
      });
      const playRate = applyPlayRate(engineRef, config, modifiedSettings);
      audioManager.reset();
      audioManager.setTimingPoints(timingPoints);
      audioManager.setTimeUpdateCallback(makeTimeUpdateCallback(engineRef));

      // Wait for the SoundTouch worklet under DT/HT, the same as the first start
      await waitForSoundTouch(playRate);
      if (engineRef.current.phase !== 'retrying') {
        setIsPreparing(false);
        return;
      }

      if (!scheduleStartAudio(engineRef, actualRetryDelay)) {
        throw new Error('Failed to schedule audio on retry');
      }
      // Get it ready before the delay ends, in case the player pauses
      engineRef.current.state.skipIntroState = startingSkipIntroState(notes, typingSections, engineRef.current.state.noteManager.bursts.list());
      engineRef.current.flags.skipAttempt = false;

      // The gameplay scene instead of the loading screen
      send('start');
      setIsPreparing(false);
      engineRef.current.flags.preparationComplete = true;

      // Set it here and not later, since the retry key, miss detection and HP drain all wait on it
      setGameState(prev => ({
        ...prev, isPlaying: true, isPaused: false
      }));

      engineRef.current.flags.initialized = false;
      audioManager.setMetronomeEnabled(false);
    } catch (error) {
      console.error(error);
      // It was left on during the reload, which Escape quits
      setIsPreparing(false);
      engineRef.current.flags.preparationComplete = true;
    }
  }, 200);
}
