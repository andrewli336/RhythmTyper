// Where the Compose tab's left-hand controls go, and its scene, which click and
// hover both hit-test

import { memoByArray, noteEnd } from '../notes/noteTimeIndex';
import { availableComposeModes } from './composeMode';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import type { Rect } from '../../../../constants/ui/editorElements';
import type { MapNote } from '../../../../types/notes';
import type { ComposeMode, ComposeModeId } from './composeMode';
import type { CustomFlags, EditorAudioState, EditorDifficulty, ObjectId } from '../editorDocument';
import type { SceneNode } from '../scene';
import type { BlockAction } from '../notes/blockEditing';

const MODE_BUTTON = { x: 50, y: 360, width: 65, height: 40, gap: 6 };
// Mode buttons per row, since a fourth would run into the volume labels
const MODES_PER_ROW = 3;

// Slot `i` of the mode row, or of the row above it when `row` is 1
const modeSlot = (i: number, row = 0): Rect => {
  const { x, y, width, height, gap } = MODE_BUTTON;
  return { x: x + (width + gap) * i, y: y - (height + gap) * row, width, height };
};

// Only the modes the difficulty offers, so a hidden button can't be clicked
// Past three they go on the row above, where the third slot belongs to the block button
type ComposeModeButton = ComposeMode & { rect: Rect };

export function getComposeModeButtons(difficulty: CustomFlags | null | undefined): ComposeModeButton[] {
  return availableComposeModes(difficulty).map((mode, i) => ({
    ...mode,
    rect: modeSlot(i % MODES_PER_ROW, Math.floor(i / MODES_PER_ROW)),
  }));
}

// Only drawn while visibleBlockAction has something to do, and shouldn't be hittable otherwise
export function getBlockButton(): Rect {
  return { ...modeSlot(MODES_PER_ROW - 1, 1), width: 110 };
}

// The rows under the mode row keep its height, gap and width so the column lines up
const ROW_WIDTH = MODE_BUTTON.width * MODES_PER_ROW + MODE_BUTTON.gap * (MODES_PER_ROW - 1);
const rowBelow = (n: number): number => MODE_BUTTON.y + (MODE_BUTTON.height + MODE_BUTTON.gap) * n;

export function getTypingSectionButton(): Rect {
  return { x: MODE_BUTTON.x, y: rowBelow(1), width: ROW_WIDTH, height: MODE_BUTTON.height };
}

export function getCatchToggleButtons(): { start: Rect; end: Rect } {
  const { x, height, gap } = MODE_BUTTON;
  const y = rowBelow(2);
  const width = (ROW_WIDTH - gap) / 2;

  return {
    start: { x, y, width, height },
    end: { x: x + width + gap, y, width, height }
  };
}

// Drawn only with catch notes on AND a hold selected, and shouldn't be hittable otherwise
export function catchTogglesVisible(
  catchNotesEnabled: boolean | undefined, composedNotes: readonly Pick<MapNote, 'id' | 'type'>[] | null | undefined,
  selectedNotes: ReadonlySet<ObjectId> | null | undefined
): boolean {
  if (!catchNotesEnabled || !selectedNotes?.size || !composedNotes) return false;
  return selectionHasHold(composedNotes, selectedNotes);
}

// Drawn only with audio loaded and something on the difficulty, and shouldn't be hittable otherwise
export function goToEndVisible(
  audioState: Pick<EditorAudioState, 'duration'> | null | undefined, difficulty: GoToEndContent | null | undefined
): boolean {
  return (audioState?.duration ?? 0) > 0 && lastObjectTime(difficulty) > 0;
}

// What go-to-end looks at, bursts included
type GoToEndContent = Pick<EditorDifficulty, 'composedNotes' | 'typingSections' | 'bursts'>;

// Where the last note, burst or typing section ends, in seconds, or 0 when there's none
export function lastObjectTime(difficulty: GoToEndContent | null | undefined): number {
  let lastTime = 0;
  for (const note of difficulty?.composedNotes || []) lastTime = Math.max(lastTime, noteEnd(note));
  for (const burst of difficulty?.bursts || []) lastTime = Math.max(lastTime, burst.endTime);
  for (const section of difficulty?.typingSections || []) lastTime = Math.max(lastTime, section.endTime);
  return lastTime;
}

// This runs every frame over every note, so it's memoized on the notes array and the
// selection Set, which get replaced rather than changed in place
const selectionHasHold = memoByArray((composedNotes: readonly Pick<MapNote, 'id' | 'type'>[], selectedNotes: ReadonlySet<ObjectId>) =>
  composedNotes.some(note => selectedNotes.has(note.id) && note.type === 'hold'));

// The Compose tab's buttons and sliders, each clickable exactly when it's drawn
// The panels, keys and typing text do their own hit-testing
// `mode` is the note mode a button picks, and `toggle` is the hold field a catch toggle flips
export interface ComposeSceneNode extends SceneNode {
  mode?: ComposeModeId;
  toggle?: 'catchStart' | 'catchEnd';
}

interface ComposeSceneInput {
  difficulty: EditorDifficulty | null | undefined;
  hasAudio?: boolean;
  selectedNotes?: ReadonlySet<ObjectId> | null;
  blockAction?: BlockAction | null;
}

export function composeTabScene({ difficulty, hasAudio = false, selectedNotes = null, blockAction = null }: ComposeSceneInput): ComposeSceneNode[] {
  const U = UI_ELEMENTS;
  const catchShown = catchTogglesVisible(difficulty?.catchNotesEnabled, difficulty?.composedNotes, selectedNotes);
  const { start, end } = getCatchToggleButtons();
  return [
    ...getComposeModeButtons(difficulty).map(({ id, mode, rect }) => ({ id, mode, rect, enabled: true })),
    { id: 'toggle-catch-start', toggle: 'catchStart', rect: start, enabled: catchShown },
    { id: 'toggle-catch-end', toggle: 'catchEnd', rect: end, enabled: catchShown },
    { id: 'block-toggle', rect: getBlockButton(), enabled: !!blockAction },
    { id: 'clear-all-notes', rect: U.clearAllNotesButton, enabled: true },
    // Sliders get dragged from mouse-down, so the click just stops here
    { id: 'editor-music-volume-slider', rect: U.editorMusicVolumeSlider, enabled: true },
    { id: 'hitsound-volume-slider', rect: U.hitsoundVolumeSlider, enabled: true },
    { id: 'background-opacity-slider', rect: U.backgroundOpacitySlider, enabled: true },
    { id: 'go-to-start', rect: U.goToStartButton, enabled: hasAudio },
    { id: 'timeline-style-toggle', rect: U.timelineStyleToggle, enabled: hasAudio },
    { id: 'go-to-end', rect: U.goToEndButton, enabled: goToEndVisible({ duration: hasAudio ? 1 : 0 }, difficulty) },
    { id: 'typing-section-toggle', rect: getTypingSectionButton(), enabled: hasAudio },
    { id: 'add-bookmark', rect: U.addBookmarkButton, enabled: hasAudio },
  ];
}
