import { useEffect, useRef } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { toInputMs } from "../../core/systems/timing/timingOffset";
import { modsManager } from "../../core/systems/mods/modsSystem";
import { resolveKeys, shouldRecordInput, judgesInput, judgesPress, isJudging, markKeyPressed, markKeyReleased, flushPausedReleases } from '../../core/systems/gameplay/inputKeys';
import settingsManager from "../../core/managers/settingsManager";
import { useGameControls } from './input/useGameControls';
import { useTypingInput } from './input/useTypingInput';
import { useNoteInput } from './input/useNoteInput';
import { toggleFreeTyping, freeTypingChar, freeTypingBackspace } from '../../core/systems/gameplay/freeTypingHelpers';
import { judgmentTime, releaseLagMs, visualTime } from '../../core/play/gameClocks';
import { nudgeActiveMapOffset } from '../../core/play/onlineOffset';
import { mapOffsetStep } from '../../core/play/mapOffsets';
import { eventPerfTime, notBeforeFrame } from '../../core/play/inputStamp';
import type { JudgmentFx } from '../../core/systems/gameplay/judgmentFx';
import type { InputType } from '../../core/systems/gameplay/inputHandlers';
import type { ODSource } from '../../core/systems/gameplay/gameplayConfig';
import type { PlaySession } from '../../core/play/playSession';
import type { UseGameControlsOptions } from './input/useGameControls';
import type { ReleaseHandlers } from '../../core/systems/gameplay/inputKeys';

export type RecordInput = (key: string, type: InputType, timestampMilliseconds: number, actualChar?: string | null) => void;

interface UseKeyboardInputOptions extends UseGameControlsOptions {
  isReplayMode: boolean;
  fx: JudgmentFx;
  recordInput: RecordInput;
  difficulty: ODSource | null | undefined;
  playSession: PlaySession;
}

// Stamps each key event with the game clocks' time, records it for the replay, and passes
// it on to useGameControls, useTypingInput and useNoteInput
export function useKeyboardInput(options: UseKeyboardInputOptions): void {
  const {
    gameState, showPauseMenu, showScoreScreen, showFailMenu, isReplayMode, testMode, engineRef,
    fx, recordInput, difficulty, playSession,
  } = options;

  const handleGameControls = useGameControls(options);

  const handleTypingInput = useTypingInput({
    engineRef, showPauseMenu, showFailMenu, showScoreScreen, fx,
    playSession
  });

  const { handleNoteKeyDown, handleNoteKeyUp, judgeHeldBackRelease } = useNoteInput({
    engineRef, showPauseMenu, showFailMenu, showScoreScreen, difficulty, fx,
    playSession
  });

  // The codes of keys that went down to change the map offset, whose keyups aren't inputs
  const offsetKeysRef = useRef(new Set<string>());

  useEffect(() => {
    // Both checks read the engine's state when the event arrives (see inputKeys.ts)
    // React's phase isn't used because it lags a render behind
    const judged = () => judgesInput(engineRef.current);
    const recordable = (eventKey: string) => shouldRecordInput({
      eventKey,
      escapeKey: settingsManager.get('keybinds.escape'),
      retryKey: settingsManager.get('keybinds.retry'),
      testMode, isReplayMode,
      isAutoplayActive: modsManager.isModActive('autoplay'),
      phase: engineRef.current.phase,
      flags: engineRef.current.flags,
    });

    // Shift - and Shift + change the map's offset, unless they're being typed
    // Not while paused, because many changes there would rewind the judgment clock past misses
    // it already settled, which the replay can't do
    // One change at a time is less than a frame, so the clock still moves forward
    const handleOffsetKey = (event: KeyboardEvent): boolean => {
      const step = mapOffsetStep(event);
      const { phase, state } = engineRef.current;
      if (!step || isReplayMode || testMode || modsManager.isModActive('autoplay')
        || phase === 'paused' || state.activeTypingState?.section || state.freeTyping.active) return false;
      event.preventDefault();
      offsetKeysRef.current.add(event.code);
      nudgeActiveMapOffset(step);
      return true;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // Before the repeat check, so holding the key keeps changing it
      if (handleOffsetKey(event)) return;

      if (event.repeat) {
        return;
      }

      if (testMode && event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
      }

      if (event.key === '/') {
        event.preventDefault();
      }

      // key is the QWERTY position notes are judged on, and layoutKey is for visuals
      const { key, layoutKey } = resolveKeys(event.key, settingsManager.get('keyboard.layout'));

      // When the key went down (see inputStamp.ts), rounded to the whole ms the replay saves
      // Judging on that value means a replay judges exactly what the play did
      const eventPerf = eventPerfTime(event);
      const rawTimestamp = audioManager.songTimeAt(eventPerf);
      const playbackRate = audioManager.getPlaybackRate();
      const timestampMilliseconds = notBeforeFrame(
        toInputMs(judgmentTime(rawTimestamp, { rate: playbackRate })), eventPerf, playSession.lastFrame);
      const inputTimestamp = timestampMilliseconds / 1000;

      const isAutoplayActive = modsManager.isModActive('autoplay');
      const record = recordable(event.key);

      if (handleGameControls(event)) {
        return;
      }

      const freeTypingKey = settingsManager.get('keybinds.freeTyping');
      const freeTyping = engineRef.current.state.freeTyping;
      // The same check the replay records with, or the replay starts in the other mode
      if (judged() && !engineRef.current.state.activeTypingState && !isReplayMode && !isAutoplayActive) {
        if (event.key === freeTypingKey) {
          event.preventDefault();
          toggleFreeTyping(freeTyping);
          if (record) recordInput('toggle', 'freeType', timestampMilliseconds);
          return;
        }
        if (freeTyping.active) {
          if (event.key === 'Backspace') {
            event.preventDefault();
            freeTypingBackspace(freeTyping);
            if (record) recordInput('backspace', 'keydown', timestampMilliseconds);
            return;
          }
          if (event.key.length === 1) {
            freeTypingChar(freeTyping, event.key);
            fx.typingSound('typesound');
            if (record) recordInput(key, 'keydown', timestampMilliseconds, event.key);
            engineRef.current.state.pressedKeys.add(layoutKey);
            if (settingsManager.get('visual.keyPressAnimation')) {
              markKeyPressed(engineRef.current.state.keyPressAnimations, layoutKey);
            }
            return;
          }
        }
      }

      const isUIKey = event.key === settingsManager.get('keybinds.escape') || event.key === settingsManager.get('keybinds.retry');
      const isSkipIntroSpace = event.key === ' ' && engineRef.current.state.skipIntroState.isBreakActive && engineRef.current.state.skipIntroState.shouldShowSkip;
      if ((isReplayMode || isAutoplayActive) && !isUIKey && !isSkipIntroSpace) {
        event.preventDefault();
        return;
      }

      // A held key you let go in the pause menu and pressed again before resuming was never
      // really let go, so drop the held-back release and keep holding
      const pausedReleases = engineRef.current.state.pausedReleases;
      if (engineRef.current.phase === 'paused' && pausedReleases.has(key)) {
        pausedReleases.delete(key);
        engineRef.current.state.pressedKeys.add(layoutKey);
        if (settingsManager.get('visual.keyPressAnimation')) {
          markKeyPressed(engineRef.current.state.keyPressAnimations, layoutKey);
        }
        return;
      }

      // Read once, because the press below can fail the play, and the key still has to be marked
      // held for its keyup
      // judgesPress is false before the audio starts, while the clock is frozen
      const isJudged = judgesPress({
        phase: engineRef.current.phase, flags: engineRef.current.flags,
        audioPlaying: audioManager.isPlaying
      });

      if (record && isJudged) {
        recordInput(key, 'keydown', timestampMilliseconds, event.key.length === 1 ? event.key : null);
      }

      // A key used by a typing section doesn't also hit a note
      // event.key keeps its upper or lower case for typing
      const typingHandled = handleTypingInput(event.key, inputTimestamp);

      if (isJudged && !typingHandled) {
        // Still in pressedKeys means a dropped keyup (ghosting), so judge a fresh press
        handleNoteKeyDown(key, inputTimestamp, visualTime(rawTimestamp, { rate: playbackRate }));
      }

      // Only a judged press counts as held for catch notes, and only after it's judged, the
      // same as in replays
      // That way the misses settled at its time don't count its own key as held
      if (isJudged) {
        engineRef.current.state.pressedKeys.add(layoutKey);

        if (settingsManager.get('visual.keyPressAnimation')) {
          markKeyPressed(engineRef.current.state.keyPressAnimations, layoutKey);
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (offsetKeysRef.current.delete(event.code)) return;

      const { key, layoutKey } = resolveKeys(event.key, settingsManager.get('keyboard.layout'));

      // The release clock in whole ms, not clamped, because stamp + lag must equal when the keyup
      // arrived, and miss detection and replays rebuild it from that
      // judgeKeyUp does the clamping for holds
      const eventPerf = eventPerfTime(event);
      const rawTimestamp = audioManager.songTimeAt(eventPerf);
      const playbackRate = audioManager.getPlaybackRate();
      const judgmentMs = notBeforeFrame(
        toInputMs(judgmentTime(rawTimestamp, { rate: playbackRate })), eventPerf, playSession.lastFrame);
      const timestampMilliseconds = judgmentMs - releaseLagMs({ rate: playbackRate });
      const inputTimestamp = timestampMilliseconds / 1000;

      const isAutoplayActive = modsManager.isModActive('autoplay');
      const actualChar = event.key.length === 1 ? event.key : null;
      // Recorded while the song plays or a judged press holds the key, or the keyup has no pair
      const heldByJudgedPress = engineRef.current.state.pressedKeys.has(layoutKey);
      if (recordable(event.key) && (audioManager.isPlaying || heldByJudgedPress)) {
        recordInput(key, 'keyup', timestampMilliseconds, actualChar);
      }

      if (isReplayMode || isAutoplayActive) {
        return;
      }

      // A key let go in the pause menu has its release held back and judged when you resume,
      // unless the key goes down again first
      if (engineRef.current.phase === 'paused' &&
          engineRef.current.state.pressedKeys.has(layoutKey) && isJudging(engineRef.current)) {
        engineRef.current.state.pausedReleases.set(key, {
          timestampMilliseconds, inputTimestamp, actualChar,
          drawAt: visualTime(rawTimestamp, { rate: playbackRate }),
        });
      }

      engineRef.current.state.pressedKeys.delete(layoutKey);

      if (settingsManager.get('visual.keyPressAnimation')) {
        markKeyReleased(engineRef.current.state.keyPressAnimations, layoutKey);
      }

      if (judged()) {
        handleNoteKeyUp(key, inputTimestamp, visualTime(rawTimestamp, { rate: playbackRate }), heldByJudgedPress);
      }
    };

    // handleResume calls this before the song restarts
    engineRef.current.callbacks.flushPausedReleases = () => {
      flushPausedReleases(engineRef.current.state.pausedReleases, {
        canJudge: isJudging(engineRef.current) && !isReplayMode && !modsManager.isModActive('autoplay'),
        record: testMode ? null : (key, ms, actualChar) => recordInput(key, 'keyup', ms, actualChar),
        releases: { handleNoteKeyUp, judgeHeldBackRelease } as ReleaseHandlers,
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    gameState.isPlaying,
    showPauseMenu,
    fx,
    showScoreScreen,
    showFailMenu,
    isReplayMode,
    recordInput,
    testMode,
    playSession,
    engineRef,
    handleGameControls,
    handleTypingInput,
    handleNoteKeyDown,
    handleNoteKeyUp,
    judgeHeldBackRelease
  ]);
}
