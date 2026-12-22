// Runs gameplay inside the editor and restores the editor's audio on leaving
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import GameplayRenderer from '../gameplay/GameplayRenderer';
import { audioManager } from "../../../core/managers/audioManager";
import { holdLoopManager } from "../../../core/managers/holdLoopManager";
import { createEditorTestSession } from '../../../core/services/gameplaySession';
import { createGameplayConfig } from '../../../core/play/liveGameplayConfig';
import { buildTestPlayAssets, testPlayAudioBuffer, loadImageFromSource, loadVideoElement } from './testPlayAssets';
import type {
  ImageSource, TestPlayAssets, TestPlayAudio, TestPlayDifficultyData, TestPlayMapData, VideoSource
} from './testPlayAssets';
import type { GameAssets } from '../../../core/systems/maps/assetPreloader';
import type { GameplaySelection } from '../gameplay/GameplayRenderer';
import type { HitsoundBuffers } from '../../../core/systems/maps/rtmAssets';
import { TestPlayLoading, TestPlayError } from './TestPlayStatus';

// What we tell the editor when test-play ends and its audio had been playing
interface TestPlayAudioResume {
  currentTime: number;
  shouldResume: boolean;
}

interface TestPlayContainerProps {
  mapData: TestPlayMapData;
  difficultyData: TestPlayDifficultyData;
  audioFile: TestPlayAudio | null | undefined;
  backgroundImage: ImageSource | null;
  videoFile: VideoSource | null | undefined;
  // In milliseconds
  videoStartTime: number;
  startTime: number;
  onExit: () => void;
  onAudioStateChange: (state: TestPlayAudioResume) => void;
  editorPlaybackRate: number;
  editorPreservePitch: boolean;
  hitsoundsData: HitsoundBuffers | null;
}

interface SavedEditorAudio {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  callback: ReturnType<typeof audioManager.getTimeUpdateCallback>;
}

function TestPlayContainer({
  mapData, difficultyData, audioFile, backgroundImage, videoFile, videoStartTime, startTime,
  onExit, onAudioStateChange, editorPlaybackRate, editorPreservePitch, hitsoundsData
}: TestPlayContainerProps) {
  const [loadedAssets, setLoadedAssets] = useState<TestPlayAssets | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [retryTrigger, setRetryTrigger] = useState(0);

  const originalAudioStateRef = useRef<SavedEditorAudio | null>(null);
  // The editor passes new callbacks each render, so read them through refs
  // That keeps the session below the same object for the whole run
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const onAudioStateChangeRef = useRef(onAudioStateChange);
  onAudioStateChangeRef.current = onAudioStateChange;

  const saveTestPlayAudioResume = useCallback(() => {
    const callback = audioManager.getTimeUpdateCallback();
    originalAudioStateRef.current = {
      currentTime: audioManager.getCurrentTime(),
      isPlaying: audioManager.isPlaying,
      playbackRate: audioManager.getPlaybackRate(),
      callback
    };
  }, []);

  // Runs once: exiting restores, and the unmount that follows finds nothing left to do
  const restoreTestPlayAudioResume = useCallback(() => {
    const saved = originalAudioStateRef.current;
    if (!saved) return;
    originalAudioStateRef.current = null;
    audioManager.seekTo(saved.currentTime);
    audioManager.setPlaybackRate(saved.playbackRate);

    // Put the editor's callback back, or its timeline stops updating
    if (saved.callback) {
      audioManager.setTimeUpdateCallback(saved.callback);
    }

    // Never resumes by itself, the editor decides
    if (saved.isPlaying) {
      onAudioStateChangeRef.current({ currentTime: saved.currentTime, shouldResume: true });
    }
  }, []);

  const handleExit = useCallback(() => {
    audioManager.stopHoldLoop();
    holdLoopManager.stopAllLoops();

    // Don't wipe the audio state here, GameplayRenderer already cleaned up based on testMode
    restoreTestPlayAudioResume();

    onExitRef.current();
  }, [restoreTestPlayAudioResume]);

  // Test-play never saves results
  const editorSession = useMemo(() => createEditorTestSession({ onQuit: handleExit }), [handleExit]);
  const editorConfig = useMemo(() => createGameplayConfig(), []);
  const editorOnGameEnd = useCallback(async () => ({ saved: false }), []);

  const handleRetry = useCallback(() => {
    audioManager.stopHoldLoop();
    audioManager.stop();
    audioManager.setTimeUpdateCallback(null);

    // Do a full reset to clear the timing state, or the offset drifts on retry (especially with DT)
    audioManager.reset();

    setLoadedAssets(null);

    setLoading(true);
    setLoadingError(null);
    setLoadingProgress(0);

    setRetryTrigger(prev => prev + 1);
  }, []);

  useEffect(() => {
    // Each run gets its own flag, so an older load can't finish on top of a retry's
    let cancelled = false;

    const loadAssets = async () => {
      try {
        setLoading(true);
        setLoadingError(null);
        setLoadingProgress(0);

        if (retryTrigger === 0) {
          saveTestPlayAudioResume();
        }

        const assets = buildTestPlayAssets({ mapData, difficultyData, audioFile, backgroundImage, startTime, hitsoundsData });

        if (audioFile) {
          setLoadingProgress(0.2);
          assets.audioBuffer = testPlayAudioBuffer(audioFile);
          setLoadingProgress(0.5);
        }

        if (backgroundImage) {
          setLoadingProgress(0.6);

          try {
            assets.backgroundImage = await loadImageFromSource(backgroundImage);
          } catch {
            assets.backgroundImage = null;
          }

          setLoadingProgress(0.7);
        }

        if (videoFile) {
          setLoadingProgress(0.75);

          try {
            const { video, videoUrl } = await loadVideoElement(videoFile);
            assets.videoElement = video;
            assets.videoUrl = videoUrl;
            assets.videoStartTime = videoStartTime / 1000;
          } catch {
            assets.videoElement = null;
          }

          setLoadingProgress(0.8);
        }

        if (cancelled) {
          if (assets.videoElement) {
            assets.videoElement.pause();
            assets.videoElement.removeAttribute('src');
          }
          if (assets.videoUrl) URL.revokeObjectURL(assets.videoUrl);
          return;
        }
        setLoadingProgress(1.0);
        setLoadedAssets(assets);
        setLoading(false);
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setLoadingError((error as Error).message);
        setLoading(false);
      }
    };

    void loadAssets();

    return () => {
      cancelled = true;
    };
    // Only on mount and retry, since rerunning would reload every asset mid-play
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryTrigger]);

  // The callback never changes, so this cleanup only runs on unmount
  // If it ran between renders it would restore the editor's audio mid-play
  useEffect(() => {
    return () => {
      audioManager.stopHoldLoop();
      holdLoopManager.stopAllLoops();

      // A no-op after handleExit, which already restored
      restoreTestPlayAudioResume();
    };
  }, [restoreTestPlayAudioResume]);

  // A retry loads the video again under a new URL, so each set of assets releases its own
  useEffect(() => {
    const videoUrl = loadedAssets?.videoUrl;
    if (!videoUrl) return;
    return () => URL.revokeObjectURL(videoUrl);
  }, [loadedAssets]);

  if (loading) {
    return <TestPlayLoading progress={loadingProgress} onCancel={handleExit} />;
  }

  if (loadingError) {
    return <TestPlayError message={loadingError} onBack={handleExit} />;
  }

  if (!loadedAssets) {
    return null;
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
      <GameplayRenderer
        key={retryTrigger}
        selectedMap={{
          map: loadedAssets.map,
          difficulty: loadedAssets.difficulty
        } as GameplaySelection}
        // Test-play's assets: there's no audioUrl, and the image and video are already loaded
        loadedAssets={loadedAssets as unknown as GameAssets}
        session={editorSession}
        config={editorConfig}
        onGameEnd={editorOnGameEnd}
        onRetry={handleRetry}
        startTime={startTime}
        editorPlaybackRate={editorPlaybackRate}
        editorPreservePitch={editorPreservePitch}
      />
    </div>
  );
}

export default TestPlayContainer;
