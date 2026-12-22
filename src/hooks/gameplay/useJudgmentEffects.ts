// The judgment feedback shared by live input, replays, autoplay and miss detection
// It's the one `fx` object the judging code takes (see judgmentFx.ts)

import { useCallback, useMemo } from 'react';
import { createGameplayAudioFx } from '../../core/play/gameplayAudioFx';
import { playNoteHitsound as playNoteHitsoundUtil } from '../../core/managers/hitsounds/noteHitsoundPlayer';
import { onTimeHitsoundsActive } from '../../core/systems/audio/onTimeHitsounds';
import {
  addJudgmentPopup as addJudgmentPopupUtil,
  createParticles as createParticlesUtil,
  addHitEffect as addHitEffectUtil,
  addGlowHitEffect as addGlowHitEffectUtil
} from '../../core/play/visualEffectsHandlers';
import type { RefObject } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { FxEventType, FxNoteType, JudgmentFx, JudgmentPopupExtra, LastHitTiming } from '../../core/systems/gameplay/judgmentFx';
import type { ComputedKeyboard } from '../../core/systems/keyboard/customKeyboardLayout';
import type { Judgment } from '../../../shared/types';
import type { MapNote, TimingPoint } from '../../types/notes';
import type { SkinContextValue } from '../useSkin';

// The UR bar's latest tick, aged from when it was set
export type TimedHitTiming = LastHitTiming & { timestamp: number };

interface UseJudgmentEffectsOptions {
  engineRef: EngineRef;
  skinContext: SkinContextValue;
  timingPoints: TimingPoint[];
  cachedKeyboardLayoutRef: RefObject<ComputedKeyboard | null>;
  setLastHitTiming: (timing: TimedHitTiming | null) => void;
}

export interface UseJudgmentEffectsResult {
  fx: JudgmentFx;
}

export function useJudgmentEffects({ engineRef, skinContext, timingPoints, cachedKeyboardLayoutRef, setLastHitTiming }: UseJudgmentEffectsOptions): UseJudgmentEffectsResult {
  const playNoteHitsound = useCallback((note: MapNote | null | undefined, eventType: FxEventType = 'hit') => {
    // On-time hitsounds play the note's sound at its song time, so the press itself is silent
    // That only applies once the scheduler can play, which means hitsounds have loaded
    if (note && onTimeHitsoundsActive()) return;
    playNoteHitsoundUtil(note, eventType as 'hit' | 'start' | 'end', skinContext);
  }, [skinContext]);

  const addJudgmentPopup = useCallback((judgment: Judgment, timeDiff: number, noteType: FxNoteType, eventType: FxEventType, extraData: JudgmentPopupExtra | null = null) => {
    addJudgmentPopupUtil({ judgment, timeDiff, noteType, eventType, extraData, engineRef });
  }, [engineRef]);

  const createParticles = useCallback((key: string, _judgment: Judgment, noteType: FxNoteType = 'tap', noteTime: number | null = null) => {
    createParticlesUtil({ key, noteType, noteTime, timingPoints, engineRef, skinContext, cachedKeyboardLayout: cachedKeyboardLayoutRef.current });
  }, [engineRef, skinContext, timingPoints, cachedKeyboardLayoutRef]);

  const addHitEffect = useCallback((key: string, judgment: Judgment, noteTime: number, noteType: FxNoteType = 'tap') => {
    addHitEffectUtil({ key, judgment, noteTime, noteType, createParticles });
  }, [createParticles]);

  const addGlowHitEffect = useCallback((key: string, judgment: Judgment, noteTime: number, noteType: FxNoteType = 'tap', eventType: FxEventType = 'hit', noteEndTime: number | null = null) => {
    addGlowHitEffectUtil({ key, judgment, noteTime, noteEndTime, noteType, eventType, engineRef });
  }, [engineRef]);

  const fx = useMemo((): JudgmentFx => ({
    ...createGameplayAudioFx(skinContext),
    addJudgmentPopup,
    addHitEffect,
    addGlowHitEffect,
    playNoteHitsound,
    // The judging passes over the value, and the UR bar ages the tick from now
    setLastHitTiming: ({ value }: LastHitTiming) => setLastHitTiming({ value, timestamp: Date.now() }),
  }), [skinContext, addJudgmentPopup, addHitEffect, addGlowHitEffect, playNoteHitsound, setLastHitTiming]);

  return { fx };
}
