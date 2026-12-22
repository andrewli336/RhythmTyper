import { useEffect } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { modsManager } from "../../core/systems/mods/modsSystem";
import hitsoundManager from "../../core/managers/hitsoundManager";
import { holdLoopManager } from "../../core/managers/holdLoopManager";
import { isGameplayAudioHandoffActive } from "../../core/managers/audio/gameplayAudioHandoff";
import { startingSkipIntroState } from "../../core/systems/gameplay/breakCalculations";
import { applyPlayRate, makeTimeUpdateCallback, markAudioStarted, scheduleStartAudio, waitForSoundTouch } from "../../core/play/playRate";
import settingsManager from "../../core/managers/settingsManager";
import { hitsoundsZip, applyReplayMods } from "./gameplayInitSteps";
import type { RefObject } from 'react';
import type { EngineRef, EngineTime } from '../../core/systems/gameplay/engineState';
import type { GameplayConfig } from '../../core/systems/gameplay/gameplayConfig';
import type { GameAssets } from '../../core/systems/maps/assetPreloader';
import type { SendRunEvent } from '../../core/play/runPhase';
import type { StateSetter } from '../../core/play/pauseHandlers';
import type { ModRef } from '../../../shared/types';
import type { MapNote, MapTypingSection, TimingPoint } from '../../types/notes';

interface UseGameplayInitializationOptions {
  audioBuffer: AudioBuffer | null | undefined;
  audioUrl: string | null | undefined;
  timingPoints: TimingPoint[];
  notes: MapNote[];
  typingSections: MapTypingSection[];
  loadedAssets: Pick<GameAssets, 'hitsoundsData'>;
  // Only here to trigger a re-run: a new difficulty restarts the run
  difficulty: unknown;

  testMode: boolean;
  startTime: number;
  config: GameplayConfig;
  editorPlaybackRate: number;
  editorPreservePitch: boolean;
  isReplayMode: boolean;
  replayData: { metadata?: { mods?: readonly ModRef[] } | null } | null | undefined;
  INITIAL_DELAY: number;

  send: SendRunEvent;
  setGameState: StateSetter<EngineTime>;

  engineRef: EngineRef;
  videoRef: RefObject<HTMLVideoElement | null>;
}

// Starting up gameplay: audio, hitsounds, replay mods, play rate, skip intro and the
// scheduled start, plus cleaning up on unmount
export function useGameplayInitialization({
  audioBuffer, audioUrl, timingPoints, notes, typingSections, loadedAssets, difficulty,
  testMode, startTime, config, editorPlaybackRate, editorPreservePitch, isReplayMode, replayData, INITIAL_DELAY,
  send, setGameState, engineRef, videoRef,
}: UseGameplayInitializationOptions): void {
  useEffect(() => {
    let isMounted = true;

    const initializeGameplay = async () => {
      if (engineRef.current.flags.initialized || !isMounted) {
        return;
      }

      // A retry restarts the song itself (retryHandler.ts)
      if (engineRef.current.phase === 'retrying') {
        return;
      }

      engineRef.current.flags.initialized = true;

      if (!audioBuffer) {
        return;
      }

      try {
        if (!audioManager.audioContext || audioManager.audioContext.state === 'suspended') {
          await audioManager.init();
        }

        engineRef.current.state.replay.index = 0;

        audioManager.stop();
        audioManager.reset();

        audioManager.audioBuffer = audioBuffer;
        audioManager.duration = audioBuffer.duration;

        // This takes over the play's blob URL, so revoke the old one here
        // Setting audioUrl directly skips the revoke that loadAudioFile() would do
        if (audioManager.audioUrl && audioManager.audioUrl !== audioUrl) {
          URL.revokeObjectURL(audioManager.audioUrl);
        }
        audioManager.audioUrl = audioUrl || null;

        try {
          await hitsoundManager.initialize(audioManager.audioContext!);

          hitsoundManager.setGlobalVolume(settingsManager.getEffectiveHitsoundVolume());

          if (loadedAssets.hitsoundsData) {
            await hitsoundManager.loadCustomHitsounds(hitsoundsZip(loadedAssets.hitsoundsData));
          } else {
            hitsoundManager.clearCustomHitsounds();
          }

          if (notes && notes.length > 0) {
            await hitsoundManager.preloadMapHitsounds(notes);
          }
        } catch (error) {
          console.error(error);
        }

        // Replay mods have to be applied before applyModEffects
        if (isReplayMode && replayData?.metadata?.mods) {
          applyReplayMods(modsManager, replayData.metadata.mods);
        }

        const gameSettings = {
          playbackRate: testMode ? editorPlaybackRate : 1.0,
          // Test mode follows the editor's Preserve Pitch toggle, but gameplay doesn't preserve pitch
          preservesPitch: testMode ? editorPreservePitch : false,
        };

        const modifiedSettings = modsManager.applyModEffects(gameSettings);

        // Set the play's rate before the reset below, which keeps it (the same as retry does)
        const playRate = applyPlayRate(engineRef, config, modifiedSettings);

        audioManager.setTimingPoints(timingPoints);

        audioManager.setTimeUpdateCallback(null);

        audioManager.setTimeUpdateCallback(makeTimeUpdateCallback(engineRef));

        setTimeout(async () => {
          if (!isMounted) return;

          try {
            audioManager.reset();

            if (!audioManager.onTimeUpdate) {
              audioManager.setTimeUpdateCallback(makeTimeUpdateCallback(engineRef));
            }

            if (testMode && startTime > 0) {
              audioManager.seekTo(startTime);
              // A short delay to make sure the seek finishes before starting
              await new Promise(resolve => setTimeout(resolve, 100));
            }

            if (!isMounted) return;

            // Resume the audio context ahead of time so it doesn't stutter later
            if (audioManager.audioContext && audioManager.audioContext.state === 'suspended') {
              await audioManager.audioContext.resume();
            }

            engineRef.current.state.skipIntroState = startingSkipIntroState(notes, typingSections, engineRef.current.state.noteManager.bursts.list());
            engineRef.current.flags.skipAttempt = false;

            send('start');

            audioManager.setMetronomeEnabled(false);

            // Wait for the SoundTouch worklet if pitch is preserved, or go ahead with pitch
            // following speed if it never loads
            await waitForSoundTouch(playRate);
            if (!isMounted) return;

            // Scheduled after the initial delay, so getCurrentTime() is negative during the countdown
            const playResult = scheduleStartAudio(engineRef, INITIAL_DELAY);

            if (!playResult) {
              throw new Error('Failed to schedule audio playback');
            }

            // Always set: an Escape or skip-intro seek stops the audio for a moment, and a delayed
            // isPlaying check would then never turn on miss detection or HP drain
            setGameState(prev => ({
              ...prev,
              isPlaying: true,
              isPaused: false
            }));

            setTimeout(() => {
              if (!isMounted) return;

              if (!audioManager.isPlaying || audioManager.getCurrentTime() === 0) {
                audioManager.timeTracker.validateAndTriggerCallback();
              }
            }, 1000);
          } catch (error) {
            console.error(error);
            if (isMounted) {
              setTimeout(async () => {
                if (!isMounted) return;

                try {
                  audioManager.setMetronomeEnabled(false);
                  const retryResult = await audioManager.play();

                  if (retryResult) {
                    markAudioStarted(engineRef);

                    send('start');

                    setGameState(prev => ({
                      ...prev,
                      isPlaying: true,
                      isPaused: false
                    }));
                  }
                } catch (error) {
                  console.error(error);
                }
              }, 500);
            }
          }
        }, 100);
      } catch (error) {
        console.error(error);
      }
    };

    void initializeGameplay();

    // The engine is only created once with the component, so this is the one the run used
    const engine = engineRef.current;
    return () => {
      isMounted = false;

      // Not while retrying, or the effect re-running cancels the retry that's in progress
      if (engine.timers.retryTimeoutId && engine.phase !== 'retrying') {
        clearTimeout(engine.timers.retryTimeoutId);
        engine.timers.retryTimeoutId = null;
      }

      if (engine.timers.typingClearTimeoutId) {
        clearTimeout(engine.timers.typingClearTimeoutId);
        engine.timers.typingClearTimeoutId = null;
      }

      holdLoopManager.stopAllLoops();

      if (videoRef.current) {
        videoRef.current.pause();
        // Don't clear src, because it breaks React StrictMode re-mounting
        videoRef.current = null;
      }

      // In test mode, keep the audio state for the editor
      if (!testMode) {
        // Audio that's been handed off to map selection keeps playing
        if (isGameplayAudioHandoffActive()) {
          audioManager.setTimeUpdateCallback(null);
        } else {
          audioManager.stop();
          audioManager.setTimeUpdateCallback(null);
          audioManager.isPlaying = false;
          audioManager.startTime = 0;  // the resting value that reset() gives it
          if (audioManager.source) {
            try {
              audioManager.source.stop();
            } catch {
              // The source might already be stopped
            }
            audioManager.source = null;
          }
        }
      } else {
        audioManager.pause();
      }

      engine.flags.initialized = false;
    };
    // config and the editor's rate and pitch are only read at start-up
    // Re-running would tear the run down, and test-play can't change them anyway
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    audioBuffer, audioUrl, timingPoints, notes, typingSections, loadedAssets, difficulty, testMode, startTime,
    isReplayMode, replayData, INITIAL_DELAY, send, setGameState, engineRef, videoRef,
  ]);
}
