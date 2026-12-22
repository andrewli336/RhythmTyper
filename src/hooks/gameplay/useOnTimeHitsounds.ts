// Schedules each note's hitsound LOOKAHEAD seconds ahead on the AudioContext clock
// Whenever the song stops moving forward normally, pending sounds are cancelled and
// scheduling starts again from the current time

import { useEffect, useMemo, useRef } from 'react';
import { gameLoop } from '../../core/managers/gameLoop';
import { audioManager } from '../../core/managers/audioManager';
import hitsoundManager from '../../core/managers/hitsoundManager';
import { getMapOffsetSec } from '../../core/play/onlineOffset';
import {
  hitsoundEvents, eventsInWindow, contextTimeFor, playEvent, playHoldLoop,
  holdsSpanning, onTimeHitsoundsActive,
} from '../../core/systems/audio/onTimeHitsounds';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { ScheduledSound } from '../../core/systems/audio/onTimeHitsounds';
import type { MapNote } from '../../types/notes';

interface UseOnTimeHitsoundsOptions {
  notes: MapNote[];
  engineRef: EngineRef;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  failAnimation: number;
}

const LOOKAHEAD_SEC = 0.1;
// A bigger step between frames than this is a seek, not playback
const MAX_FRAME_STEP_SEC = 0.5;

export function useOnTimeHitsounds({ notes, engineRef, showPauseMenu, showFailMenu, failAnimation }: UseOnTimeHitsoundsOptions): void {
  const events = useMemo(() => hitsoundEvents(notes), [notes]);

  const blockedRef = useRef(false);
  blockedRef.current = Boolean(showPauseMenu || showFailMenu || failAnimation);

  useEffect(() => {
    let cursor: number | null = null;
    let lastSongNow: number | null = null;
    let lastRate: number | null = null;
    // Each one with the context time when it's finished: a one-shot's start, or a loop's end
    let pending: ScheduledSound[] = [];

    const cancelPending = () => {
      for (const { source } of pending) {
        try { source.stop(); } catch { /* already stopped */ }
      }
      pending = [];
    };
    const reset = () => {
      cancelPending();
      cursor = null;
      lastSongNow = null;
      lastRate = null;
    };

    gameLoop.subscribe('ontime-hitsounds', () => {
      const { time } = engineRef.current.state;
      const ctx = hitsoundManager.audioContext;
      const running = onTimeHitsoundsActive() && ctx
        && audioManager.isPlaying
        && time.isPlaying && !time.isPaused
        && !blockedRef.current;
      if (!running) {
        if (cursor !== null || pending.length) reset();
        return;
      }

      // Read both clocks together, because the raw ctx.currentTime can trail the smoothed song
      // clock by up to a buffer, which would schedule every sound that much too early
      const { songTime: songNow, contextTime: ctxNow } = audioManager.readClock();
      const rate = audioManager.getPlaybackRate() || 1;
      const offset = getMapOffsetSec();

      // Start over from here after a jump backwards, a big jump forwards, or a rate change
      // A rate change counts because a loop's scheduled stop was worked out for the old rate
      if (lastSongNow !== null) {
        const step = songNow - lastSongNow;
        if (step < 0 || step > MAX_FRAME_STEP_SEC * rate || rate !== lastRate) reset();
      }
      lastSongNow = songNow;
      lastRate = rate;

      const ctxTimeOf = (noteTime: number) => contextTimeFor(noteTime + offset, songNow, ctxNow, rate);

      if (cursor === null) {
        cursor = songNow;
        // Holds that are already sounding: pick their loop up from here
        for (const note of holdsSpanning(notes, songNow - offset)) {
          pending.push(...playHoldLoop(note, ctxNow, ctxTimeOf(note.endTime!)));
        }
      }

      pending = pending.filter(p => p.until > ctxNow);

      const until = songNow + LOOKAHEAD_SEC * rate;
      // Events are in note time, but the window is in song time, offset by the map
      for (const event of eventsInWindow(events, cursor - offset, until - offset)) {
        const when = ctxTimeOf(event.time);
        const loopUntil = event.kind === 'start' && Number.isFinite(event.note.endTime)
          ? ctxTimeOf(event.note.endTime!) : null;
        pending.push(...playEvent(event, when, loopUntil));
      }
      cursor = until;
    }, 20); // After audio (10) and before the gameplay render (100)

    return () => {
      gameLoop.unsubscribe('ontime-hitsounds');
      reset();
    };
  }, [events, notes, engineRef]);
}
