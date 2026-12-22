// Gameplay visual effects: particles, judgment popups and hit glows

import settingsManager from "../managers/settingsManager";
import { mapPhysicalToLayoutKey } from '../systems/keyboard/keyboardLayouts';
import { getNoteFadeDuration } from '../rendering/noteApproach';
import { getParticleColor } from '../rendering/noteColorManager';
import type { Judgment, NoteType } from '../../../shared/types';
import type { FxEventType, FxNoteType, JudgmentPopupExtra } from '../systems/gameplay/judgmentFx';
import type { EngineRef, GlowHitEffect, JudgmentPopup, Particle } from '../systems/gameplay/engineState';
import type { ComputedKeyboard } from '../systems/keyboard/customKeyboardLayout';
import type { TimingPoint } from '../../types/notes';

type SkinContext = Parameters<typeof getParticleColor>[0]['skinContext'];

// What useJudgmentEffects passes to addHitEffect: (layoutKey, judgment, noteType, noteTime)
type CreateParticles = (key: string, judgment: Judgment, noteType: FxNoteType, noteTime: number) => void;

export function addJudgmentPopup({
  judgment, timeDiff, noteType, eventType, extraData = null, engineRef
}: {
  judgment: Judgment; timeDiff: number; noteType: FxNoteType; eventType: FxEventType;
  extraData?: JudgmentPopupExtra | null; engineRef: EngineRef;
}): void {
  const popup: JudgmentPopup = {
    id: Date.now() + Math.random(),
    judgment,
    timeDiff,
    noteType,
    eventType,
    createdAt: Date.now(),
    duration: noteType === 'typing' && eventType === 'complete' ? 2000 : 800,
    extraData,
    pausedDuration: 0
  };

  // Only one popup at a time
  engineRef.current.state.judgmentPopups = [popup];
}

export function createParticles({
  key, noteType = 'tap', noteTime = null, timingPoints = null, engineRef, skinContext,
  cachedKeyboardLayout = null
}: {
  key: string; noteType?: FxNoteType; noteTime?: number | null; timingPoints?: TimingPoint[] | null;
  engineRef: EngineRef; skinContext: SkinContext; cachedKeyboardLayout?: ComputedKeyboard | null;
}): void {
  if (!cachedKeyboardLayout) return;

  const particleCount = 5;
  const newParticles: Particle[] = [];

  const keyPosition = cachedKeyboardLayout.getKeyCenter(key);
  if (!keyPosition) return;

  const allNotes = engineRef.current?.state?.noteManager?.getAllNotes() || null;

  // Colour priority: simultaneous, then snap, then skin
  const baseColor = getParticleColor({
    // Only a hold gets a different colour, since a typing section's never gets here
    noteType: noteType as NoteType, key, skinContext, noteTime, timingPoints, allNotes
  });

  for (let i = 0; i < particleCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 3;
    const size = 3 + Math.random() * 3;

    newParticles.push({
      id: Date.now() + Math.random(),
      x: keyPosition.x,
      y: keyPosition.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size,
      color: baseColor,
      lifetime: 533 + Math.random() * 267,
      startTime: Date.now(),
      pausedDuration: 0, // So the particle freezes while paused
      gravity: 0.15
    });
  }

  engineRef.current.state.particles.push(...newParticles);
}

export function addHitEffect({
  key, judgment, noteTime, noteType = 'tap', createParticles
}: {
  key: string; judgment: Judgment; noteTime: number; noteType?: FxNoteType; createParticles: CreateParticles;
}): void {
  if (judgment === 'miss' || !settingsManager.get('visual.particlesEnabled')) return;

  const currentLayoutId = settingsManager.get('keyboard.layout');
  const layoutKey = mapPhysicalToLayoutKey(key.toLowerCase(), currentLayoutId);

  createParticles(layoutKey, judgment, noteType, noteTime);
}

export function addGlowHitEffect({
  key, judgment, noteTime, noteEndTime = null, noteType = 'tap', eventType = 'hit',
  engineRef
}: {
  key: string; judgment: Judgment; noteTime: number; noteEndTime?: number | null; noteType?: FxNoteType;
  eventType?: FxEventType; engineRef: EngineRef;
}): void {
  if (judgment === 'miss' || settingsManager.get('visual.hitGlowIntensity') === 0) return;

  // Map keys are QWERTY positions, so convert to the layout so Dvorak/Colemak light up the right key
  const currentLayoutId = settingsManager.get('keyboard.layout');
  const layoutKey = mapPhysicalToLayoutKey(key.toLowerCase(), currentLayoutId);

  const effect: GlowHitEffect = {
    id: Date.now() + Math.random(),
    key: layoutKey,
    judgment,
    startTime: Date.now(),
    noteTime,
    noteEndTime,
    noteType,
    eventType,
    duration: getNoteFadeDuration() * 1000, // Matches the note fade length
    pausedDuration: 0, // So the glow freezes while paused
  };

  engineRef.current.state.glowHitEffects.push(effect);

  // The render loop clears these out every frame
}
