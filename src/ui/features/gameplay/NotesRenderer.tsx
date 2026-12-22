// Draws the notes, approach circles and keyboard during gameplay

import { useCallback } from 'react';
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { mapLayoutToPhysicalKey } from '../../../core/systems/keyboard/keyboardLayouts';
import { calculateTapNoteApproach, calculateHoldNoteApproach, calculateConditionalKeyOpacity, resolveApproachBeatGrid, getNoteFadeDuration } from "../../../core/rendering/noteApproach";
import { applyOffset } from "../../../core/systems/timing/timingOffset";
import { drawKeyboardKeyWithSkin, drawSpacebarKeyWithSkin } from "../../../core/rendering/skinKeys";
import { POINT_NOTE_DRAWERS } from "../../../core/rendering/skinApproach";
import { drawHoldNoteApproachWithSkin, drawSpacebarHoldApproach } from "../../../core/rendering/skinHoldApproach";
import { drawBlockTubes, drawBlockApproaches } from "../../../core/rendering/blockTube";
import { drawBurstHighlights, drawBurstCounters } from "./burstDraw";
import { burstOpacity } from "../../../core/systems/notes/burstTiming";
import { computeKeyboardLayout } from '../../../core/systems/keyboard/customKeyboardLayout';
import { useSettingsCategories } from '../../../hooks/useSetting';
import { resolveHitGlowColor } from '../../../core/rendering/noteColorManager';
import { noteSkinColors } from '../../../core/rendering/noteSkinPalette';
import { getHoldNoteKey } from '../../../core/systems/notes/noteUtils';
import { visualOffsetMs } from '../../../core/play/gameClocks';
import { getNativePlaybackRate, getPauseAdjustedAge, getViewSpeed } from '../../../core/play/liveRates';
import { keyPressScale } from '../../../core/systems/gameplay/inputKeys';
import { getSimultaneityIndexCached } from '../../../core/systems/notes/noteSimultaneity';
import type { MutableRefObject, RefObject } from 'react';
import type { EngineRef, GlowHitEffect } from '../../../core/systems/gameplay/engineState';
import type { NoteWithMetadata } from '../../../core/systems/gameplay/noteStatus';
import type { ComputedKeyboard, CustomKeysConfig, KeyPosition } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { PointApproachArgs, PointApproachDrawer } from '../../../core/rendering/skinApproach';
import type { NoteType } from '../../../../shared/types';
import type { SkinSource } from '../../../core/rendering/skinParser';
import type { MapNote, TimingPoint } from '../../../types/notes';

interface NotesRendererProps {
  show: boolean;
  engineRef: EngineRef;
  skinContext: SkinSource;
  showScoreScreen: boolean;
  showPauseMenu: boolean;
  isReplayMode: boolean;
  keyboardSize: number;
  keyboardSpacing: number;
  keyboardRowSpacing: number;
  keyboardOffsets: { x: number; y: number };
  customKeysConfig: CustomKeysConfig | null | undefined;
  getVisualGameTime: () => number;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  timingPoints: TimingPoint[];
  // Gets the frame's keyboard so the parent can do its hit-testing
  cachedKeyboardLayoutRef?: MutableRefObject<ComputedKeyboard | null> | null;
}

// Looks up POINT_NOTE_DRAWERS by any note type, and holds have no entry
type PointDrawers = Partial<Record<string, { keyed: PointApproachDrawer; spacebar: PointApproachDrawer }>>;

export function NotesRenderer({
  show, engineRef, skinContext, showScoreScreen, showPauseMenu, isReplayMode,
  keyboardSize, keyboardSpacing, keyboardRowSpacing, keyboardOffsets, customKeysConfig,
  getVisualGameTime, canvasRef, timingPoints, cachedKeyboardLayoutRef
}: NotesRendererProps) {
  const settings = useSettingsCategories('keyboard', 'visual');

  const renderNotesAndKeyboard = useCallback((ctx: CanvasRenderingContext2D) => {
    // The main render already applied the transform
    ctx.save();

    const kb = computeKeyboardLayout({
      settings: {
        size: keyboardSize, spacing: keyboardSpacing, rowSpacing: keyboardRowSpacing,
        offsetX: keyboardOffsets.x, offsetY: keyboardOffsets.y,
        rowOffsets: settings.keyboard.rowOffsets, split: settings.keyboard.split || 0,
        layout: settings.keyboard.layout,
        anchorOn30k: settings.keyboard.anchorExtendedLayouts
      },
      customKeysConfig,
      context: 'gameplay'
    });
    const { keySize, spaceWidth, spaceHeight, allKeys, displayKeys, getKeyPosition } = kb;
    if (cachedKeyboardLayoutRef) cachedKeyboardLayoutRef.current = kb;
    const currentLayoutId = settings.keyboard.layout;
    const state = engineRef.current.state;

    const currentTime = getVisualGameTime();

    const reverseApproach = settings.visual.reverseApproachCircles;
    const combinedApproach = settings.visual.combinedApproach;
    const holdReverseApproach = settings.visual.mixedApproach ? !reverseApproach : reverseApproach;

    // Follows the play's recorded rate, not the live audio rate,
    // so a replay at another speed looks like a sped-up video
    const visualRate = getNativePlaybackRate(state);
    const adjustedApproachTime = settings.visual.approachRate * visualRate;
    const totalVisualOffset = visualOffsetMs({ isReplayMode });

    // Only notes that could be on screen this frame, on the approach's clock
    const manager = state.noteManager;
    const drawnTime = applyOffset(currentTime, totalVisualOffset, visualRate);
    const allRenderableNotes = manager.getNotesWithMetadata(
      drawnTime + 2 * adjustedApproachTime,
      drawnTime - getNoteFadeDuration() * visualRate - 1
    );

    const notesByKey = new Map<string, NoteWithMetadata[]>();
    allRenderableNotes.forEach(note => {
      const keyNotes = notesByKey.get(note.key);
      if (keyNotes) keyNotes.push(note);
      else notesByKey.set(note.key, [note]);
    });

    // Notes store the physical QWERTY key, so the key on the current layout maps back to it
    // Space is ' ' in both
    const physicalKeyOf = (inputKey: string): string => (inputKey === ' ' ? ' ' : mapLayoutToPhysicalKey(inputKey.toLowerCase(), currentLayoutId));

    // Built from ALL the original notes so colours don't change as notes get hit
    const simultaneityIndex = getSimultaneityIndexCached(manager.getInitialNotes());

    // Beat-locked steps, null unless that easing is picked
    const beatGrid = resolveApproachBeatGrid(timingPoints, currentTime, adjustedApproachTime);

    const { skinColors, skinParser } = noteSkinColors(skinContext);

    // For drawing, a held block counts as held on all its keys
    const activeHoldIds = new Set<string>();
    state.scoringState.activeHolds.forEach(hold => {
      (manager.blockMembers(hold.note) ?? [hold.note]).forEach(note => activeHoldIds.add(getHoldNoteKey(note)));
    });

    const allNotes = manager.getAllNotes();

    // isSimultaneous means notes start together, isEndSimultaneous means holds end together
    const drawNoteApproach = (note: NoteWithMetadata, pos: KeyPosition, reverse: boolean, isSimultaneous: boolean, isActive: boolean, isEndSimultaneous: boolean): void => {
      const approachX = pos.isSpacebar ? pos.x + spaceWidth / 2 - keySize / 2 : pos.x;
      const approachY = pos.isSpacebar ? pos.y + spaceHeight / 2 - keySize / 2 : pos.y;
      const drawers = (POINT_NOTE_DRAWERS as PointDrawers)[note.type];
      if (drawers) {
        const circleProps = calculateTapNoteApproach({
          note, currentTime, approachTime: adjustedApproachTime,
          audioOffset: totalVisualOffset, reverseApproach: reverse,
          playbackRate: visualRate, beatGrid
        });
        if (!circleProps.shouldShow) return;
        // Every point drawer takes the same options, and only the mine uses reverse
        const drawArgs = {
          keySize, circleProps, isHighlighted: false, skinColors, noteKey: note.key, skinParser,
          isSimultaneous, timingPoints, noteTime: note.startTime, allNotes, reverse,
        };
        if (pos.isSpacebar) {
          drawers.spacebar(ctx, { ...drawArgs, x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight });
        } else {
          // Keyed drawers ignore width and height, which PointApproachArgs has for the spacebar
          drawers.keyed(ctx, { ...drawArgs, x: approachX, y: approachY } as Partial<PointApproachArgs> as PointApproachArgs);
        }
      } else if (note.type === 'hold') {
        const holdProps = calculateHoldNoteApproach({
          note, currentTime, approachTime: adjustedApproachTime,
          audioOffset: totalVisualOffset, reverseApproach: reverse, isActive,
          playbackRate: visualRate, beatGrid
        });
        if (!holdProps.shouldShow) return;
        if (pos.isSpacebar) {
          drawSpacebarHoldApproach(ctx, {
            x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight, keySize,
            holdProps, isActive, skinColors, noteKey: note.key, skinParser,
            reverseApproach: reverse, showSelectionOutline: false,
            isStartSimultaneous: isSimultaneous, isEndSimultaneous, timingPoints,
            noteStartTime: note.startTime, noteEndTime: note.endTime, allNotes,
            catchStart: note.catchStart, catchEnd: note.catchEnd
          });
        } else {
          drawHoldNoteApproachWithSkin(ctx, {
            x: approachX, y: approachY, keySize, holdProps, isActive, skinColors,
            noteKey: note.key, skinParser, reverseApproach: reverse,
            showSelectionOutline: false, isStartSimultaneous: isSimultaneous,
            isEndSimultaneous, timingPoints, noteStartTime: note.startTime,
            noteEndTime: note.endTime, allNotes, catchStart: note.catchStart,
            catchEnd: note.catchEnd
          });
        }
      }
    };

    const frameTime = Date.now();
    const viewSpeed = getViewSpeed(state);

    // Bursts, drawn from the same tracker that judges them, on the visual clock
    const burstFade = settings.visual.burstFadeDuration;
    const burstViews = manager.bursts.states;
    const burstDraw = { views: burstViews, kb, layoutId: currentLayoutId, currentTime: drawnTime, fade: burstFade };
    // A showing burst draws its keys fully, like a key with a note on it
    const burstKeyOpacity = new Map<string, number>();
    for (const view of burstViews) {
      const opacity = burstOpacity(view.burst, drawnTime, burstFade);
      if (opacity > 0) view.keys.forEach(k => burstKeyOpacity.set(k, Math.max(opacity, burstKeyOpacity.get(k) ?? 0)));
    }

    // useRenderLoop clears expired glows just before this
    // Effects are added in time order, so the newest one on each key wins
    const glowEffectsByKey = new Map<string, GlowHitEffect>();
    state.glowHitEffects.forEach(effect => glowEffectsByKey.set(effect.key, effect));

    allKeys.forEach((rowKeys, rowIndex) => {
      rowKeys.forEach((inputKey, keyIndex) => {
        const pos = getKeyPosition(keyIndex, rowIndex);
        // pressedKeys, glows and animations hold the keys you type, not the physical keys
        const lowerKey = inputKey.toLowerCase();
        const isPressed = !showScoreScreen && !showPauseMenu && state.pressedKeys.has(lowerKey);

        let hitEffectGlow: { intensity: number; color: string } | null = null;
        const activeGlow = settings.visual.hitGlowIntensity > 0 && glowEffectsByKey.get(lowerKey);
        if (activeGlow) {
          const age = getPauseAdjustedAge(activeGlow.startTime, activeGlow.pausedDuration, frameTime, state.time.pauseStartTime, viewSpeed);
          const progress = Math.min(1, age / activeGlow.duration);
          const intensity = (1 - progress) * 100 * (settings.visual.hitGlowIntensity / 100);
          const color = resolveHitGlowColor({
            // A typing glow gets a tap's colour, since resolveHitGlowColor's NoteType lacks it
            noteType: activeGlow.noteType as NoteType, eventType: activeGlow.eventType,
            key: activeGlow.key, noteTime: activeGlow.noteTime,
            noteEndTime: activeGlow.noteEndTime, timingPoints, allNotes, skinContext
          });
          // Skip really low intensities so nothing visibly pops
          if (intensity > 1) hitEffectGlow = { intensity, color };
        }

        let animationScale = 1.0;
        const animation = settings.visual.keyPressAnimation && state.keyPressAnimations[lowerKey];
        if (animation) {
          const { scale, done } = keyPressScale(animation, (frameTime - animation.startTime) * viewSpeed);
          animationScale = scale;
          if (done) delete state.keyPressAnimations[lowerKey];
        }

        let keyOpacity = 1.0;
        const baseOpacity = settings.visual.appearingKeysOpacity;
        if (baseOpacity < 1) {
          const physicalKey = physicalKeyOf(inputKey);
          const noteOpacity = Math.max(
            calculateConditionalKeyOpacity(notesByKey.get(physicalKey) || [], currentTime, adjustedApproachTime, totalVisualOffset, reverseApproach, visualRate),
            burstKeyOpacity.get(physicalKey) ?? 0);
          keyOpacity = baseOpacity + (1 - baseOpacity) * noteOpacity;
        }

        if (pos.isSpacebar) {
          drawSpacebarKeyWithSkin(ctx, {
            x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight, isPressed,
            isHovered: false, hitEffectGlow, skinData: skinContext, animationScale, keyOpacity
          });
        } else {
          drawKeyboardKeyWithSkin(ctx, {
            keyLabel: displayKeys[rowIndex][keyIndex], x: pos.x, y: pos.y, size: keySize, isPressed,
            isHovered: false, hitEffectGlow, skinData: skinContext, animationScale, keyOpacity
          });
        }
      });
    });

    drawBurstHighlights(ctx, burstDraw);

    drawBlockTubes(ctx, {
      notes: allRenderableNotes,
      kb,
      layoutId: currentLayoutId,
      currentTime,
      approachTime: adjustedApproachTime,
      visualOffset: totalVisualOffset,
      rate: visualRate,
      reverseFor: (note: MapNote) => (note.type === 'hold' ? holdReverseApproach : reverseApproach),
      simultaneityIndex,
      timingPoints,
      allNotes,
      skinColors,
      skinParser,
    });

    // Approach circles always go on top of the keys
    if (allRenderableNotes.length > 0) {
      allKeys.forEach((rowKeys, rowIndex) => {
        rowKeys.forEach((inputKey, keyIndex) => {
          const keyNotes = notesByKey.get(physicalKeyOf(inputKey));
          if (!keyNotes) return;
          const pos = getKeyPosition(keyIndex, rowIndex);
          for (const note of keyNotes) {
            // A block's approach goes around the whole block (drawBlockApproaches)
            if (note.block !== undefined) continue;
            const isHold = note.type === 'hold';
            const isSimultaneous = simultaneityIndex.has(note.startTime);
            const isEndSimultaneous = isHold && simultaneityIndex.has(note.endTime);
            const reverse = isHold ? holdReverseApproach : reverseApproach;
            const isActive = isHold && activeHoldIds.has(getHoldNoteKey(note));
            drawNoteApproach(note, pos, reverse, isSimultaneous, isActive, isEndSimultaneous);
            if (combinedApproach) drawNoteApproach(note, pos, !reverse, isSimultaneous, isActive, isEndSimultaneous);
          }
        });
      });
    }

    drawBlockApproaches(ctx, {
      notes: allRenderableNotes,
      kb,
      layoutId: currentLayoutId,
      currentTime,
      approachTime: adjustedApproachTime,
      visualOffset: totalVisualOffset,
      rate: visualRate,
      beatGrid,
      reverseApproach,
      holdReverseApproach,
      combinedApproach,
      isActive: (note: MapNote) => activeHoldIds.has(getHoldNoteKey(note)),
      simultaneityIndex,
      timingPoints,
      allNotes,
      skinColors,
      skinParser,
    });

    // Counters go on top of everything
    drawBurstCounters(ctx, burstDraw);

    ctx.restore();
  }, [engineRef, skinContext, showScoreScreen, showPauseMenu, isReplayMode, keyboardSize, keyboardSpacing, keyboardRowSpacing, keyboardOffsets, customKeysConfig, getVisualGameTime, settings, timingPoints, cachedKeyboardLayoutRef]);

  useCanvasDrawSlot(canvasRef, '_renderNotesAndKeyboard', renderNotesAndKeyboard, show);

  return null;
}
