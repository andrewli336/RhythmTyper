// The gameplay video element: playback, readiness and the background fade

import { useEffect } from 'react';
import { resolvePlaybackRate } from '../../core/play/liveMods';
import { modsManager } from "../../core/systems/mods/modsSystem";
import settingsManager from "../../core/managers/settingsManager";
import type { RefObject } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';

interface UseVideoManagementOptions {
  videoElement: HTMLVideoElement | null;
  backgroundImage: HTMLImageElement | null | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
  engineRef: EngineRef;
  videoOpacity: number;
  setVideoOpacity: (opacity: number) => void;
  setVideoReady: (ready: boolean) => void;
  setBackgroundImageOpacity: (opacity: number) => void;
  setIsPreparing: (preparing: boolean) => void;
  retryCount: number;
}

// retryCount re-runs the effect when you retry
export function useVideoManagement({
  videoElement, backgroundImage, videoRef, engineRef, videoOpacity,
  setVideoOpacity, setVideoReady, setBackgroundImageOpacity, setIsPreparing, retryCount
}: UseVideoManagementOptions): void {
  useEffect(() => {
    videoRef.current = videoElement;

    if (videoElement && videoOpacity === 0) {
      const targetOpacity = settingsManager.get('background.backgroundVideoOpacity');
      setVideoOpacity(targetOpacity);
    }

    if (videoElement) {
      if (videoElement.readyState === 0 || !videoElement.src) {
        if (!videoElement.src && !videoElement.currentSrc) {
          return;
        }

        // Only once, because load() resets readyState to 0 and a second call would abort this one
        if (videoElement.readyState === 0 && videoElement.networkState !== videoElement.NETWORK_LOADING) {
          videoElement.load();
        }
      }

      videoElement.playbackRate = resolvePlaybackRate(modsManager.getActiveMods(), { allowCustomRate: false }).playbackRate;

      // The background fades out once the video is ready
      const checkVideoReady = () => {
        if (videoElement.readyState >= 1 && videoElement.videoWidth && videoElement.videoHeight) {
          setVideoReady(true);
          setBackgroundImageOpacity(0);
          if (!engineRef.current.flags.preparationComplete) {
            engineRef.current.flags.preparationComplete = true;
            setIsPreparing(false);
          }
        }
      };

      checkVideoReady();

      videoElement.addEventListener('loadedmetadata', checkVideoReady);
      videoElement.addEventListener('loadeddata', checkVideoReady);
      videoElement.addEventListener('canplay', checkVideoReady);
      videoElement.addEventListener('canplaythrough', checkVideoReady);

      const handleVideoError = () => console.error(videoElement.error);
      videoElement.addEventListener('error', handleVideoError);

      return () => {
        videoElement.removeEventListener('loadedmetadata', checkVideoReady);
        videoElement.removeEventListener('loadeddata', checkVideoReady);
        videoElement.removeEventListener('canplay', checkVideoReady);
        videoElement.removeEventListener('canplaythrough', checkVideoReady);
        videoElement.removeEventListener('error', handleVideoError);

        setVideoReady(false);
      };
    } else if (!engineRef.current.flags.preparationComplete) {
      engineRef.current.flags.preparationComplete = true;
      setIsPreparing(false);
    }
  }, [videoElement, backgroundImage, videoOpacity, videoRef, engineRef, setVideoOpacity, setVideoReady, setBackgroundImageOpacity, setIsPreparing, retryCount]);
}
