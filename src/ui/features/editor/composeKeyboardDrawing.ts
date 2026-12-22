// Draws the compose tab's keyboard: keys, approaches, block tubes and their approaches,
// and the markers on selected notes
// It reads the `kbFrame` that renderComposeTab builds once per frame
import { mapLayoutToPhysicalKey } from '../../../core/systems/keyboard/keyboardLayouts';
import { getFont } from '../../../constants/fonts';
import { calculateTapNoteApproach, calculateHoldNoteApproach, calculateConditionalKeyOpacity, resolveApproachBeatGrid } from "../../../core/rendering/noteApproach";
import { memoByArray } from "../../../core/systems/editor/notes/noteTimeIndex";
import settingsManager from "../../../core/managers/settingsManager";
import { POINT_NOTE_DRAWERS } from "../../../core/rendering/skinApproach";
import { drawHoldNoteApproachWithSkin, drawSpacebarHoldApproach } from "../../../core/rendering/skinHoldApproach";
import { drawBlockTubes, drawBlockApproaches } from "../../../core/rendering/blockTube";
import { drawKeyboardKeyWithSkin, drawSpacebarKeyWithSkin } from "../../../core/rendering/skinKeys";
import { keyPressScale } from '../../../core/systems/gameplay/inputKeys';
import type { ComputedKeyboard } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { EditorAudioState, ObjectId } from '../../../core/systems/editor/editorDocument';
import type { KeyPressAnimation } from '../../../core/systems/gameplay/inputKeys';
import type { SimultaneityIndex } from '../../../core/systems/notes/noteSimultaneity';
import type { SkinContextValue } from '../../../hooks/useSkin';
import type { PointApproachArgs } from '../../../core/rendering/skinApproach';
import type { MapNote, TimingPoint } from '../../../types/notes';

// Everything the keyboard drawing code reads this frame (renderComposeTab builds it)
export interface ComposeKeyboardFrame {
  audioState: Pick<EditorAudioState, 'duration'>;
  hoveredElement: string | null | undefined;
  pressedKeys: ReadonlySet<string>;
  keyPressAnimations: Record<string, KeyPressAnimation>;
  skinContext: SkinContextValue | null;
  composedNotes: MapNote[];
  selectedNotes: ReadonlySet<ObjectId>;
  nearbyNotes: MapNote[];
  notesByKey: Map<string, MapNote[]>;
  simultaneityIndex: SimultaneityIndex;
  timingPoints: TimingPoint[];
  kb: ComputedKeyboard;
  currentLayoutId: string;
  currentTime: number;
  visualOffsetMs: number;
  approachRate: number;
}

type PointNoteType = keyof typeof POINT_NOTE_DRAWERS;

// Memoized, since these only change when the notes or selection do
// Each change makes a new array or Set
const selectedNotesOf = memoByArray((notes: MapNote[], selected: ReadonlySet<ObjectId>) => notes.filter(note => selected.has(note.id)));

export const drawComposeApproachCircles = (ctx: CanvasRenderingContext2D, f: ComposeKeyboardFrame) => {
  const {
    audioState, composedNotes, selectedNotes, skinContext, currentTime, visualOffsetMs,
    timingPoints, simultaneityIndex, notesByKey, kb, currentLayoutId,
  } = f;
  const { keySize, spaceWidth, spaceHeight, allKeys, getKeyPosition } = kb;
  if (composedNotes && audioState.duration > 0) {
    const approachTime = settingsManager.get('visual.approachRate');
    // Worked out once per frame, since resolveBeatGrid sorts the timing points
    // It's null unless stepped easing is picked and there are timing points
    const beatGrid = resolveApproachBeatGrid(timingPoints, currentTime, approachTime);

    allKeys.forEach((rowKeys, rowIndex) => {
      rowKeys.forEach((inputKey, keyIndex) => {
        const pos = getKeyPosition(keyIndex, rowIndex);
        const x = pos.isSpacebar ? pos.x + spaceWidth / 2 - keySize / 2 : pos.x;
        const y = pos.isSpacebar ? pos.y + spaceHeight / 2 - keySize / 2 : pos.y;
        const physicalKey = mapLayoutToPhysicalKey(inputKey.toLowerCase(), currentLayoutId);
        const keyNotes = notesByKey.get(physicalKey) || [];

        const reverseApproach = settingsManager.get('visual.reverseApproachCircles');
        const mixedApproach = settingsManager.get('visual.mixedApproach');
        const combinedApproach = settingsManager.get('visual.combinedApproach');
        const holdReverseApproach = mixedApproach ? !reverseApproach : reverseApproach;

        // isSimultaneous is about the start time, isEndSimultaneous is about a hold's end time
        const drawNoteApproach = (note: MapNote, reverse: boolean, isSelected: boolean, isSimultaneous: boolean, isEndSimultaneous = false) => {
          const skinColors = skinContext?.getComposeColors() || {};
          const drawers = POINT_NOTE_DRAWERS[note.type as PointNoteType] as typeof POINT_NOTE_DRAWERS[PointNoteType] | undefined;
          if (drawers) {
            const circleProps = calculateTapNoteApproach({
              note,
              currentTime,
              approachTime,
              audioOffset: visualOffsetMs,
              reverseApproach: reverse,
              playbackRate: 1.0,
              beatGrid,
            });
            if (!circleProps.shouldShow) return false;
            // Every point drawer takes the same options, and only the mine uses reverse
            const drawArgs = {
              keySize, circleProps, isHighlighted: isSelected, skinColors, noteKey: note.key, skinParser: null,
              isSimultaneous, timingPoints, noteTime: note.startTime, allNotes: composedNotes, reverse,
            };
            if (pos.isSpacebar) {
              drawers.spacebar(ctx, { ...drawArgs, x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight });
            } else {
              // The keyed drawers don't take a width or height
              drawers.keyed(ctx, { ...drawArgs, x, y } as Omit<PointApproachArgs, 'width' | 'height'> as PointApproachArgs);
            }
            return true;
          } else if (note.type === 'hold') {
            const holdProps = calculateHoldNoteApproach({
              note,
              currentTime,
              approachTime,
              audioOffset: visualOffsetMs,
              reverseApproach: reverse,
              isActive: false,
              playbackRate: 1.0,
              beatGrid,
            });
            if (!holdProps.shouldShow) return false;
            if (pos.isSpacebar) {
              drawSpacebarHoldApproach(ctx, {
                x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight, keySize,
                holdProps, isActive: isSelected, skinColors, noteKey: note.key,
                skinParser: null, reverseApproach: reverse,
                showSelectionOutline: isSelected, isStartSimultaneous: isSimultaneous,
                isEndSimultaneous, timingPoints, noteStartTime: note.startTime,
                noteEndTime: note.endTime, allNotes: composedNotes,
                catchStart: note.catchStart, catchEnd: note.catchEnd
              });
            } else {
              drawHoldNoteApproachWithSkin(ctx, {
                x, y, keySize, holdProps, isActive: isSelected, skinColors,
                noteKey: note.key, skinParser: null, reverseApproach: reverse,
                showSelectionOutline: isSelected, isStartSimultaneous: isSimultaneous,
                isEndSimultaneous, timingPoints, noteStartTime: note.startTime,
                noteEndTime: note.endTime, allNotes: composedNotes,
                catchStart: note.catchStart, catchEnd: note.catchEnd
              });
            }
            return true;
          }
          return false;
        };

        keyNotes.forEach(note => {
          // A block's approach goes around the whole block (drawBlockApproaches)
          if (note.block !== undefined) return;
          const isSelected = selectedNotes.has(note.id);

          const noteTime = note.startTime;
          const isSimultaneous = simultaneityIndex.has(noteTime);
          const isEndSimultaneous = (note.type === 'hold')
            ? simultaneityIndex.has(note.endTime)
            : false;

          const reverse = (note.type === 'hold') ? holdReverseApproach : reverseApproach;
          drawNoteApproach(note, reverse, isSelected, isSimultaneous, isEndSimultaneous);

          if (combinedApproach) {
            drawNoteApproach(note, !reverse, isSelected, isSimultaneous, isEndSimultaneous);
          }
        });
      });
    });
  }
};

export const drawComposeBlocks = (ctx: CanvasRenderingContext2D, f: ComposeKeyboardFrame) => {
  const {
    audioState, nearbyNotes, kb, currentLayoutId, currentTime, approachRate, visualOffsetMs,
    selectedNotes, simultaneityIndex, timingPoints, composedNotes, skinContext,
  } = f;
  if (!(audioState.duration > 0)) return;
  const reverseApproach = settingsManager.get('visual.reverseApproachCircles');
  const holdReverseApproach = settingsManager.get('visual.mixedApproach') ? !reverseApproach : reverseApproach;
  drawBlockTubes(ctx, {
    notes: nearbyNotes,
    kb,
    layoutId: currentLayoutId,
    currentTime,
    approachTime: approachRate,
    visualOffset: visualOffsetMs,
    reverseFor: (note) => (note.type === 'hold' ? holdReverseApproach : reverseApproach),
    isSelected: (note) => selectedNotes.has(note.id),
    simultaneityIndex,
    timingPoints,
    allNotes: composedNotes,
    skinColors: skinContext?.getComposeColors() || {},
  });
};

export const drawComposeKeys = (ctx: CanvasRenderingContext2D, f: ComposeKeyboardFrame) => {
  const {
    kb, currentLayoutId, skinContext, pressedKeys, hoveredElement, keyPressAnimations,
    composedNotes, notesByKey, currentTime, visualOffsetMs,
  } = f;
  const { keySize, spaceWidth, spaceHeight, allKeys, displayKeys, getKeyPosition } = kb;
  allKeys.forEach((rowKeys, rowIndex) => {
    rowKeys.forEach((inputKey, keyIndex) => {
      const pos = getKeyPosition(keyIndex, rowIndex);
      const displayKey = displayKeys[rowIndex][keyIndex];

      const physicalKey = mapLayoutToPhysicalKey(inputKey.toLowerCase(), currentLayoutId);

      const colors = skinContext!.getComposeColors();
      const lightingEnabled = colors && colors.keyPressedColor ? colors.keyPressedColor.a > 0 : true;
      const isPressed = lightingEnabled && pressedKeys.has(physicalKey);
      const isHovered = hoveredElement === `key-${inputKey}`;

      let animationScale = 1.0;
      if (settingsManager.get('visual.keyPressAnimation') && keyPressAnimations[physicalKey]) {
        const animation = keyPressAnimations[physicalKey];
        animationScale = keyPressScale(animation, Date.now() - animation.startTime).scale;
      }

      let keyOpacity = 1.0;
      const baseOpacity = settingsManager.get('visual.appearingKeysOpacity');
      if (baseOpacity < 1 && composedNotes) {
        const keyNotes = notesByKey.get(physicalKey) || [];
        const approachTime = settingsManager.get('visual.approachRate');
        const reverseApproach = settingsManager.get('visual.reverseApproachCircles');
        const noteOpacity = calculateConditionalKeyOpacity(keyNotes, currentTime, approachTime, visualOffsetMs, reverseApproach);
        keyOpacity = baseOpacity + (1 - baseOpacity) * noteOpacity;
      }

      if (pos.isSpacebar) {
        drawSpacebarKeyWithSkin(ctx, {
          x: pos.x, y: pos.y, width: spaceWidth, height: spaceHeight, isPressed,
          isHovered, hitEffectGlow: null, skinData: skinContext, animationScale,
          keyOpacity
        });
        return;
      }

      const { x, y } = pos;
      const hitEffectGlow = null;
      drawKeyboardKeyWithSkin(ctx, {
        keyLabel: displayKey, x, y, size: keySize, isPressed, isHovered, hitEffectGlow,
        skinData: skinContext, animationScale, keyOpacity
      });
    });
  });
};

export const drawComposeBlockApproaches = (ctx: CanvasRenderingContext2D, f: ComposeKeyboardFrame) => {
  const {
    audioState, nearbyNotes, kb, currentLayoutId, currentTime, approachRate, visualOffsetMs,
    timingPoints, selectedNotes, simultaneityIndex, composedNotes, skinContext,
  } = f;
  if (audioState.duration > 0) {
    const reverseApproach = settingsManager.get('visual.reverseApproachCircles');
    drawBlockApproaches(ctx, {
      notes: nearbyNotes,
      kb,
      layoutId: currentLayoutId,
      currentTime,
      approachTime: approachRate,
      visualOffset: visualOffsetMs,
      beatGrid: resolveApproachBeatGrid(timingPoints, currentTime, approachRate),
      reverseApproach,
      holdReverseApproach: settingsManager.get('visual.mixedApproach') ? !reverseApproach : reverseApproach,
      combinedApproach: settingsManager.get('visual.combinedApproach'),
      isSelected: (note) => selectedNotes.has(note.id),
      simultaneityIndex,
      timingPoints,
      allNotes: composedNotes,
      skinColors: skinContext?.getComposeColors() || {},
    });
  }
};

export const drawSelectedKeyMarkers = (ctx: CanvasRenderingContext2D, f: ComposeKeyboardFrame) => {
  const { selectedNotes, composedNotes, kb, currentLayoutId } = f;
  const { keySize, allKeys, getKeyPosition } = kb;
  if (selectedNotes.size > 0) {
    const selectedNotesList = selectedNotesOf(composedNotes, selectedNotes);

    const selectedNotesByKey = new Map<string, MapNote[]>();
    selectedNotesList.forEach(note => {
      if (!selectedNotesByKey.has(note.key)) {
        selectedNotesByKey.set(note.key, []);
      }
      selectedNotesByKey.get(note.key)!.push(note);
    });

    allKeys.forEach((rowKeys, rowIndex) => {
      rowKeys.forEach((inputKey, keyIndex) => {
        const pos = getKeyPosition(keyIndex, rowIndex);
        if (pos.isSpacebar) return;
        const physicalKey = mapLayoutToPhysicalKey(inputKey.toLowerCase(), currentLayoutId);
        if (selectedNotesByKey.has(physicalKey)) {
          const { x, y } = pos;

          ctx.save();
          ctx.strokeStyle = '#ff4444';
          ctx.lineWidth = 4;
          ctx.setLineDash([8, 4]);
          ctx.strokeRect(x - 2, y - 2, keySize + 4, keySize + 4);
          ctx.restore();

          ctx.save();
          ctx.fillStyle = '#ff4444';
          ctx.font = getFont(12, 'bold');
          ctx.textAlign = 'center';
          const noteCount = selectedNotesByKey.get(physicalKey)!.length;
          const labelText = noteCount > 1 ? `${noteCount} SELECTED` : 'SELECTED';
          ctx.fillText(labelText, x + keySize / 2, y - 8);
          ctx.restore();
        }
      });
    });
  }
};
