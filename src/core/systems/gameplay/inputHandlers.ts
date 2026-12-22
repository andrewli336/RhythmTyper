// Replay input: recording a live input, and playing a recorded one back

import { mapPhysicalToLayoutKey } from "../keyboard/keyboardLayouts";
import { toggleFreeTyping, freeTypingChar, freeTypingBackspace } from './freeTypingHelpers';
import { markKeyPressed, markKeyReleased } from './inputKeys';
import type { EngineRef } from './engineState';

export type InputType = 'keydown' | 'keyup' | 'freeType';

// `timestamp` is the judged time in whole ms with offsets applied, `key` the physical key
export interface RecordedInput {
  key: string;
  type: InputType;
  timestamp: number;
  actualChar: string | null;
}

export function recordInput({
  key, type, timestampMilliseconds, actualChar = null, engineRef
}: {
  key: string;
  type: InputType;
  timestampMilliseconds: number;
  actualChar?: string | null;
  engineRef: EngineRef;
}): void {
  // In arrival order, which is the order they're judged in
  engineRef.current.state.inputHistory.push({
    key: key.toLowerCase(),
    type,
    timestamp: timestampMilliseconds,
    actualChar: actualChar || null // Typing sections are judged on this
  });
}

// `timestamp` is in seconds, and keys are held on the viewer's layout, as live play holds them
export function simulateInput({
  key, type, timestamp, actualChar = null, engineRef, handleReplayKeyDown,
  handleReplayKeyUp, layoutId = 'qwerty', keyPressAnimation = false, playTypeSound = null
}: {
  key: string;
  type: InputType;
  timestamp: number;
  actualChar?: string | null;
  engineRef: EngineRef;
  handleReplayKeyDown: (key: string, timestamp: number, actualChar: string | null) => void;
  handleReplayKeyUp: (key: string, timestamp: number, wasHeld: boolean) => void;
  layoutId?: string;
  keyPressAnimation?: boolean;
  playTypeSound?: (() => void) | null;
}): void {
  if (type === 'freeType') {
    toggleFreeTyping(engineRef.current.state.freeTyping);
    return;
  }

  const physicalKey = key.toLowerCase();
  const layoutKey = mapPhysicalToLayoutKey(physicalKey, layoutId);
  if (type === 'keydown') {
    const ft = engineRef.current.state.freeTyping;
    if (ft.active) {
      if (key === 'backspace') {
        freeTypingBackspace(ft);
      } else if (actualChar && actualChar.length === 1) {
        freeTypingChar(ft, actualChar);
        playTypeSound?.();
      }
      return;
    }

    // Notes are judged on the physical key and typing on the typed character
    // Otherwise AZERTY or Dvorak notes would be judged on the wrong key
    handleReplayKeyDown(physicalKey, timestamp, actualChar);

    // Held only after the press is judged, as live, so misses settled at its time don't see it held
    engineRef.current.state.pressedKeys.add(layoutKey);

    if (keyPressAnimation) {
      markKeyPressed(engineRef.current.state.keyPressAnimations, layoutKey);
    }
  } else if (type === 'keyup') {
    const wasHeld = engineRef.current.state.pressedKeys.delete(layoutKey);

    if (keyPressAnimation) {
      markKeyReleased(engineRef.current.state.keyPressAnimations, layoutKey);
    }

    handleReplayKeyUp(physicalKey, timestamp, wasHeld);
  }
}
