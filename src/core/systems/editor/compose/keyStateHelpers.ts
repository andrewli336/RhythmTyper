// Helpers for the editor's key state: pressing, releasing and the press animations

import { isCoreKey, NUMBER_ROW_KEY_SET } from '../../../../../shared/keys';
import { getSubdivisionDuration, snapToNearestBeat } from '../timing/timingHelpers';
import type { TimingGrid } from '../timing/timingHelpers';
import type { KeyPressAnimation } from '../../gameplay/inputKeys';

// A key held down in the compose tab
export interface EditorKeyState {
  isActive: boolean;
  startTime: number;
}

export function shouldBlockKeyActivation(activeTab: string, showTestGameplay: boolean, showTypingInput: boolean): boolean {
  return activeTab !== 'compose' || showTestGameplay || showTypingInput;
}

export function shouldBlockKeyDeactivation(showTestGameplay: boolean): boolean {
  return showTestGameplay;
}

// One of the 30 core keys, or the number row and spacebar when custom keys turns them on
export function isKeySupported(normalizedKey: string, customKeysEnabled = false, numberRowEnabled = false, spacebarEnabled = false): boolean {
  if (isCoreKey(normalizedKey)) return true;
  if (!customKeysEnabled) return false;
  if (numberRowEnabled && NUMBER_ROW_KEY_SET.has(normalizedKey)) return true;
  if (spacebarEnabled && normalizedKey === ' ') return true;
  return false;
}

export function createActivatedKeyState(currentTime: number): EditorKeyState {
  return { isActive: true, startTime: currentTime };
}

export function activateKeyState(prevStates: Record<string, EditorKeyState>, normalizedKey: string, newState: EditorKeyState): Record<string, EditorKeyState> {
  return { ...prevStates, [normalizedKey]: newState };
}

export function addToPressedKeys(prevSet: Iterable<string>, normalizedKey: string): Set<string> {
  return new Set([...prevSet, normalizedKey]);
}

export function createKeyPressAnimation(): KeyPressAnimation {
  return { startTime: Date.now(), phase: 'press', scale: 1.0 };
}

export function updateKeyPressAnimations(
  prevAnimations: Record<string, KeyPressAnimation>, normalizedKey: string, animation: KeyPressAnimation
): Record<string, KeyPressAnimation> {
  return { ...prevAnimations, [normalizedKey]: animation };
}

export function canDeactivateKey(currentState: EditorKeyState | null | undefined): boolean {
  return !!currentState?.isActive;
}

// Note times in hold mode, with the timing points at press and release
export function calculateHoldModeNote(
  currentState: Pick<EditorKeyState, 'startTime'>, currentTime: number, startTiming: TimingGrid, endTiming: TimingGrid, snapInterval: number | null | undefined
): { startTime: number; endTime: number; type: 'tap' | 'hold' } {
  const interval = snapInterval || 4;
  const snappedStartTime = snapToNearestBeat(currentState.startTime, startTiming, interval);
  const snappedEndTime = snapToNearestBeat(currentTime, endTiming, interval);

  // The same time after snapping, so it's a tap
  if (snappedStartTime === snappedEndTime) return { startTime: snappedStartTime, endTime: snappedStartTime, type: 'tap' };

  // Snapped so the end stays on the grid when this minimum is what gets used
  const minHoldDuration = getSubdivisionDuration(startTiming, interval);
  const minEndTime = snapToNearestBeat(snappedStartTime + minHoldDuration, startTiming, interval);
  return { startTime: snappedStartTime, endTime: Math.max(snappedEndTime, minEndTime), type: 'hold' };
}

export function deactivateKeyState(prevStates: Record<string, EditorKeyState>, normalizedKey: string): Record<string, EditorKeyState> {
  const newState = { ...prevStates };
  delete newState[normalizedKey];
  return newState;
}

export function removeFromPressedKeys(prevSet: Iterable<string>, normalizedKey: string): Set<string> {
  const newSet = new Set(prevSet);
  newSet.delete(normalizedKey);
  return newSet;
}

export function createKeyReleaseAnimation(previousAnimation: KeyPressAnimation | null | undefined): KeyPressAnimation {
  return { startTime: Date.now(), phase: 'release', scale: previousAnimation?.scale || 0.9 };
}
