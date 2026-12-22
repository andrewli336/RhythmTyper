// The pieces of one gameplay frame, which the render loop (useGameplayRenderer) runs in order

import { audioManager } from '../../core/managers/audioManager';
import { findVisibleTypingSection } from '../../core/systems/notes/typingSectionTiming';
import { drawTypingSectionText, drawTypingProgressBar } from '../../ui/features/gameplay/typingSectionDraw';
import {
  getCharacterStates, convertTextForTouchscreen, getVisibleSectionCharacterStates
} from '../../core/systems/gameplay/typingSystem';
import { visualTime, visualOffsetMs } from '../../core/play/gameClocks';
import settingsManager from '../../core/managers/settingsManager';
import type { RefObject } from 'react';
import type { Engine, EngineRunState } from '../../core/systems/gameplay/engineState';
import type { CharacterState } from '../../core/systems/gameplay/typingSystem';
import type { MapTypingSection } from '../../types/notes';

interface VideoSyncState {
  videoStartTime: number;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  videoPlaying: boolean;
  setVideoPlaying: (playing: boolean) => void;
}

// Synced in the render loop because React state doesn't update during gameplay
// A negative videoStartTime, in seconds, means the video starts before the audio
export function syncVideoPlayback(
  video: HTMLVideoElement, engine: Engine,
  { videoStartTime, showPauseMenu, showFailMenu, videoPlaying, setVideoPlaying }: VideoSyncState,
): void {
  const currentTime = engine.state.time.currentTime;
  const isPlaying = engine.state.time.isPlaying;

  const videoTime = currentTime - videoStartTime;

  // The song's live rate (speed mods, Custom Rate, a replay's own mods, the watch speed)
  const playbackRate = audioManager.getPlaybackRate();
  if (video.playbackRate !== playbackRate) {
    video.playbackRate = playbackRate;
  }

  // videoPlayPending stops us trying to play or seek over and over while play() resolves
  if (isPlaying && !showPauseMenu && !showFailMenu && !videoPlaying && !engine.flags.videoPlayPending && videoTime >= 0 && videoTime < video.duration) {
    if (video.readyState >= 2) {
      engine.flags.videoPlayPending = true;
      video.currentTime = videoTime;
      video.play().then(() => {
        setVideoPlaying(true);
        engine.flags.videoPlayPending = false;
      }).catch(() => {
        engine.flags.videoPlayPending = false;
      });
    }
  }
  else if (((!isPlaying || showPauseMenu || showFailMenu || videoTime < 0) && videoPlaying) || (videoPlaying && videoTime >= video.duration)) {
    video.pause();
    setVideoPlaying(false);
    engine.flags.videoPlayPending = false;
  }

  // Don't sync it by hand: setting currentTime seeks, and that freezes the video
}

// The active typing section with its typed state, otherwise whichever one is fading in or out
export function drawTypingOverlay(
  ctx: CanvasRenderingContext2D, state: EngineRunState, typingSections: readonly MapTypingSection[], isReplayMode: boolean,
): void {
  if (state.activeTypingState) {
    const section = state.activeTypingState.section;
    const currentTime = state.time.currentTime;
    // This uses the visual clock, so a setting that only changes drawing can't move the
    // input window
    const adjustedTime = visualTime(currentTime, { isReplayMode });
    const smoothProgress = Math.max(0, Math.min(1,
      (adjustedTime - section.startTime) / (section.endTime - section.startTime)
    ));

    const characterStates = getCharacterStates(state.activeTypingState);
    const textBoxBottom = drawTypingSectionText(ctx, state.activeTypingState.section, adjustedTime, characterStates);

    drawTypingProgressBar(ctx, section, adjustedTime, smoothProgress, textBoxBottom);
  } else if (typingSections.length > 0) {
    // The visual clock again, since fade envelopes are rendering
    const totalVisualOffset = visualOffsetMs({ isReplayMode });
    const currentTime = state.time.currentTime;
    const playbackRate = audioManager.getPlaybackRate();
    const adjustedTime = visualTime(currentTime, { isReplayMode, rate: playbackRate });
    const visibleTypingSection = findVisibleTypingSection(typingSections, currentTime, settingsManager.get('visual.typingFadeDuration'), totalVisualOffset, playbackRate);
    if (visibleTypingSection) {
      // Converted here so the original text doesn't flash up
      const isTouchscreen = !!state.gameplayConfig?.touchscreenInput;
      const displayText = isTouchscreen ? convertTextForTouchscreen(visibleTypingSection.text!) : null;

      const fadingState = state.fadingTypingState;
      const characterStates = getVisibleSectionCharacterStates(visibleTypingSection, fadingState, displayText);

      const textBoxBottom = drawTypingSectionText(ctx, visibleTypingSection, adjustedTime, characterStates, displayText);
      if (textBoxBottom !== null) {
        drawTypingProgressBar(ctx, visibleTypingSection, adjustedTime, null, textBoxBottom);
      }
    } else {
      state.fadingTypingState = null;
    }
  }
}

export function drawFreeTypingOverlay(ctx: CanvasRenderingContext2D, state: EngineRunState): void {
  const ft = state.freeTyping;
  if (!ft.active) return;
  const charStates: CharacterState[] = [...ft.text].map(char => ({ char, state: 'correct' }));
  charStates.push({ char: ' ', state: 'current' });
  const pseudoSection = { startTime: 0, endTime: Infinity, text: ft.text + ' ' };
  drawTypingSectionText(ctx, pseudoSection, state.time.currentTime, charStates, null, ft.opacity);
}

// The haze shown at low health
// It's drawn once per canvas size into hazeRef, then copied each frame with an alpha based
// on health, which is cheaper than making a new radial gradient every frame
export function drawLowHealthHaze(
  ctx: CanvasRenderingContext2D, hazeRef: RefObject<HTMLCanvasElement | null>, health: number, canvasWidth: number, canvasHeight: number,
): void {
  const { width, height } = ctx.canvas;
  let haze = hazeRef.current;
  if (!haze || haze.width !== width || haze.height !== height) {
    haze = document.createElement('canvas');
    haze.width = width;
    haze.height = height;
    const hazeCtx = haze.getContext('2d')!;
    const maxRadius = Math.max(width, height) * 0.8;
    const minRadius = Math.max(width, height) * 0.3;
    const gradient = hazeCtx.createRadialGradient(width / 2, height / 2, minRadius, width / 2, height / 2, maxRadius);
    gradient.addColorStop(0, 'rgba(255, 0, 0, 0)');
    gradient.addColorStop(1, 'rgba(255, 0, 0, 0.3)');
    hazeCtx.fillStyle = gradient;
    hazeCtx.fillRect(0, 0, width, height);
    hazeRef.current = haze;
  }

  ctx.save();
  ctx.globalAlpha = 1 - health / 30;
  ctx.drawImage(haze, 0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}
