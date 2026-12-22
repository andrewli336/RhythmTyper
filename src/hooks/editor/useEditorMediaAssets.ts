import { useState, useEffect, useRef, useCallback } from 'react';
import { audioManager } from '../../core/managers/audioManager';
import { editorBackground, editorVideo } from '../../core/systems/editor/editorFiles';
import type { EditorMapData } from '../../core/systems/editor/editorDocument';
import type { EditorTabId } from '../../core/systems/editor/chrome/editorChrome';

// A media entry as a parsed map holds it: the file, and maybe a URL already made
interface MediaEntry {
  file?: File | Blob;
  url?: string;
}

// The editor's video and background elements, and syncing the video every frame
export function useEditorMediaAssets(mapData: EditorMapData, activeTab: EditorTabId) {
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);

  const [backgroundImageElement, setBackgroundImageElement] = useState<HTMLImageElement | null>(null);

  const videoBlobUrlRef = useRef<string | null>(null);
  // For the unmount cleanup, whose closure would only see mount's null
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  videoElementRef.current = videoElement;

  // The open difficulty's files: its own if it has them, otherwise the mapset's
  const shownVideo = editorVideo(mapData);
  const backgroundFile = editorBackground(mapData).file as File | Blob | MediaEntry | HTMLImageElement | null;

  // One per file: a new file drops the old element, and the next run builds its replacement
  const videoForElementRef = useRef<File | Blob | MediaEntry | null>(null);
  useEffect(() => {
    const videoFile = shownVideo.file as File | Blob | MediaEntry | null;

    if (videoElement && videoForElementRef.current !== videoFile) {
      if (videoElement.src && videoElement.src.startsWith('blob:')) {
        URL.revokeObjectURL(videoElement.src);
      }
      videoElement.pause();
      videoElement.remove();
      videoPlayingRef.current = false;
      setVideoElement(null);
      setVideoPlaying(false);
      return;
    }

    if (videoFile && !videoElement) {
      let actualFile: File | Blob;
      if (videoFile instanceof File || videoFile instanceof Blob) {
        actualFile = videoFile;
      } else if (videoFile.file) {
        // { file, url, filename }
        actualFile = videoFile.file;
      } else {
        return;
      }

      if (!actualFile.type.startsWith('video/')) {
        return;
      }

      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';

      let videoUrl: string;
      let needsCleanup = false;

      if ((videoFile as MediaEntry).url) {
        // It already has a URL (from a parsed map)
        videoUrl = (videoFile as MediaEntry).url!;
      } else {
        videoUrl = URL.createObjectURL(actualFile);
        needsCleanup = true;
        videoBlobUrlRef.current = videoUrl;
      }

      video.src = videoUrl;

      let handedOver = false;
      const handleCanPlay = () => {
        handedOver = true;
        videoForElementRef.current = videoFile;
        setVideoElement(video);
      };

      const handleError = () => {
        if (needsCleanup) {
          URL.revokeObjectURL(videoUrl);
        }
        video.remove();
      };

      video.addEventListener('canplaythrough', handleCanPlay);
      video.addEventListener('error', handleError);

      video.load();

      return () => {
        video.removeEventListener('canplaythrough', handleCanPlay);
        video.removeEventListener('error', handleError);

        // A playing video keeps its URL until its element is removed, since revoking it early
        // causes ERR_FILE_NOT_FOUND
        // A video that never got ready is dropped here
        if (!handedOver && needsCleanup) {
          URL.revokeObjectURL(videoUrl);
          if (videoBlobUrlRef.current === videoUrl) videoBlobUrlRef.current = null;
        }
      };
    }
  }, [shownVideo.file, videoElement]);

  useEffect(() => {
    if (backgroundFile) {
      if (backgroundFile instanceof HTMLImageElement) {
        setBackgroundImageElement(backgroundFile);
        return;
      }

      let actualFile: File | Blob;
      if (backgroundFile instanceof File || backgroundFile instanceof Blob) {
        actualFile = backgroundFile;
      } else if (backgroundFile.file) {
        actualFile = backgroundFile.file;
      } else {
        return;
      }

      const imageUrl = URL.createObjectURL(actualFile);
      const img = new Image();
      // A slow decode of the old background must not land after a newer one
      let cancelled = false;

      img.onload = () => {
        if (!cancelled) setBackgroundImageElement(img);
      };

      img.onerror = () => {
        if (!cancelled) setBackgroundImageElement(null);
      };

      img.src = imageUrl;

      return () => {
        cancelled = true;
        URL.revokeObjectURL(imageUrl);
      };
    } else {
      setBackgroundImageElement(null);
    }
  }, [backgroundFile]);

  const videoPlayingRef = useRef(false);

  // Called every frame from GameLoop, not from a React effect
  const syncVideo = useCallback(() => {
    if (!videoElement || activeTab !== 'compose') return;
    if (videoElement.readyState < 2) return; // HAVE_CURRENT_DATA

    const videoStartTime = (shownVideo.startTime || 0) / 1000;
    const fadeStartTime = videoStartTime - 1;
    const currentTime = audioManager.getCurrentTime();
    const videoTime = currentTime - videoStartTime;
    const adjustedVideoTime = currentTime - fadeStartTime;
    const playbackRate = audioManager.getPlaybackRate();
    const isPlaying = audioManager.isPlaying && !audioManager.isPaused;

    if (videoElement.playbackRate !== playbackRate) {
      videoElement.playbackRate = playbackRate;
    }

    // Start 1 second early for the fade
    if (isPlaying && !videoPlayingRef.current && adjustedVideoTime >= 0 && adjustedVideoTime < videoElement.duration) {
      try {
        const seekTime = Math.max(0, videoTime);
        videoElement.currentTime = seekTime;
        videoElement.playbackRate = playbackRate;
        videoElement.play().then(() => {
          videoPlayingRef.current = true;
          setVideoPlaying(true);
        }).catch(() => {});
      } catch {
        // This happens normally on an element that isn't ready yet, and it sorts itself out next tick
      }
    } else if (!isPlaying && videoPlayingRef.current) {
      videoElement.pause();
      videoPlayingRef.current = false;
      setVideoPlaying(false);
    } else if (isPlaying && videoPlayingRef.current) {
      // At rates other than 1x, let the video play on its own
      if (playbackRate === 1) {
        try {
          const targetTime = Math.max(0, videoTime);
          if (targetTime < videoElement.duration && Math.abs(videoElement.currentTime - targetTime) > 1.0) {
            videoElement.currentTime = targetTime;
          }
        } catch {
          // If it throws, we just skip this resync
        }
      }
    }
  }, [videoElement, activeTab, shownVideo.startTime]);

  useEffect(() => {
    return () => {
      if (videoBlobUrlRef.current) {
        URL.revokeObjectURL(videoBlobUrlRef.current);
        videoBlobUrlRef.current = null;
      }

      const video = videoElementRef.current;
      if (video) {
        video.pause();
        video.src = '';
        video.load();
      }
    };
  }, []);

  return {
    videoElement, backgroundImageElement, videoPlaying, syncVideo
  };
}
