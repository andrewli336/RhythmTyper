// Gameplay video and background media: deciding which element shows, opacity, readiness and playback

import { useState, useEffect, useMemo, useRef } from 'react';
import { useVideoManagement } from './useVideoManagement';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { Settings } from '../../core/managers/settingsSchema';

interface UseGameplayMediaOptions {
  engineRef: EngineRef;
  rawVideoElement: HTMLVideoElement | null | undefined;
  backgroundImage: HTMLImageElement | null | undefined;
  settings: Pick<Settings, 'background'>;
  retryCount: number;
  setIsPreparing: (preparing: boolean) => void;
}

// The media setters that a retry resets (retryHandler)
interface MediaRetrySetters {
  setShowVideo: Dispatch<SetStateAction<boolean>>;
  setVideoOpacity: Dispatch<SetStateAction<number>>;
  setBackgroundImageOpacity: Dispatch<SetStateAction<number>>;
  setVideoPlaying: Dispatch<SetStateAction<boolean>>;
}

export interface UseGameplayMediaResult {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoElement: HTMLVideoElement | null;
  showVideo: boolean;
  videoPlaying: boolean;
  setVideoPlaying: Dispatch<SetStateAction<boolean>>;
  videoOpacity: number;
  backgroundImageOpacity: number;
  videoReady: boolean;
  retrySetters: MediaRetrySetters;
}

export function useGameplayMedia({
  engineRef, rawVideoElement, backgroundImage, settings, retryCount,
  setIsPreparing
}: UseGameplayMediaOptions): UseGameplayMediaResult {
  const videoRef = useRef<HTMLVideoElement>(null);

  const videoBackgroundEnabled = settings.background.backgroundVideoEnabled;
  const videoElement = videoBackgroundEnabled && rawVideoElement ? rawVideoElement : null;

  const [showVideo, setShowVideo] = useState(true);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoOpacity, setVideoOpacity] = useState(
    () => (videoElement ? settings.background.backgroundVideoOpacity : 0));
  const [backgroundImageOpacity, setBackgroundImageOpacity] = useState(
    () => settings.background.backgroundImageOpacity);
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    if (!videoElement) {
      setBackgroundImageOpacity(settings.background.backgroundImageOpacity);
    } else {
      setVideoOpacity(settings.background.backgroundVideoOpacity);
    }
  }, [videoElement, settings.background.backgroundImageOpacity, settings.background.backgroundVideoOpacity]);

  useVideoManagement({
    videoElement, backgroundImage, videoRef, engineRef, videoOpacity,
    setVideoOpacity, setVideoReady, setBackgroundImageOpacity, setIsPreparing, retryCount
  });

  // The setters are stable, so this bundle is memoized once and spread into retryHandler's params
  const retrySetters = useMemo(() => ({
    setShowVideo, setVideoOpacity, setBackgroundImageOpacity, setVideoPlaying
  }), []);

  return {
    videoRef, videoElement, showVideo, videoPlaying, setVideoPlaying,
    videoOpacity, backgroundImageOpacity, videoReady, retrySetters
  };
}
