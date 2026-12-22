// The editor's fixed rectangles
// Anything worked out from them belongs in a layout module under core/systems/editor/,
// never inline in the code that checks clicks

import { CANVAS_WIDTH, TIMELINE, EDITOR_LAYOUT } from './canvas';
import { MANUAL_SETUP_LAYOUT } from './manualSetupLayout';

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

export interface EditorTab extends Rect {
  id: 'setup' | 'timing' | 'compose' | 'export';
  label: string;
}

const TABS: readonly EditorTab[] = [
  { id: 'setup', label: 'Setup', x: 0, y: 100, width: 200, height: 60 },
  { id: 'timing', label: 'Timing', x: 200, y: 100, width: 200, height: 60 },
  { id: 'compose', label: 'Compose', x: 400, y: 100, width: 200, height: 60 },
  { id: 'export', label: 'Export', x: 600, y: 100, width: 200, height: 60 }
];

export const UI_ELEMENTS = {
  tabs: TABS,
  backButton: { x: 0, y: 30, width: 150, height: 50 },

  get timeline() {
    return {
      x: TIMELINE.padding,
      y: TIMELINE.y,
      width: CANVAS_WIDTH - TIMELINE.statusWidth - (TIMELINE.padding * 2) - 100, // Leaves room for the zoom buttons
      height: TIMELINE.height
    };
  },

  // The time text in the middle (click it to type a time to seek to)
  get timeTextCenter() {
    const timeline = this.timeline;
    return {
      x: timeline.x + timeline.width / 2 - 40,
      y: TIMELINE.y - 25,
      width: 80,
      height: 20
    };
  },

  // Timeline zoom controls
  get timelineZoomIn() {
    return {
      x: this.timeline.x + this.timeline.width + 10,
      y: TIMELINE.y,
      width: 35,
      height: 35
    };
  },

  get timelineZoomOut() {
    return {
      x: this.timeline.x + this.timeline.width + 50,
      y: TIMELINE.y,
      width: 35,
      height: 35
    };
  },

  // Playback speed controls (top right corner)
  get playbackSpeedSlider() {
    return { x: CANVAS_WIDTH - 260, y: 30, width: 200, height: 26 };
  },
  get playbackSpeedLabel() {
    return { x: CANVAS_WIDTH - 250, y: 20 };
  },
  get playbackSpeedValue() {
    return { x: CANVAS_WIDTH - 55, y: 20 };
  },
  // The checkbox toggles at the top right, packed right to left with a 10px gap
  get preservePitchToggle() {
    return { x: CANVAS_WIDTH - 440, y: 28, width: 150, height: 30 };
  },
  get waveformToggle() {
    const p = this.preservePitchToggle;
    return { x: p.x - 185, y: 28, width: 175, height: 30 }; // 10px gap before preservePitch
  },

  // Setup mode choice screen
  setupChoiceTitle: { x: CANVAS_WIDTH / 2, y: 250 },
  setupChoiceOsz: { x: CANVAS_WIDTH / 2 - 350, y: 380, width: 220, height: 120 },
  setupChoiceRtm: { x: CANVAS_WIDTH / 2 - 110, y: 380, width: 220, height: 120 },
  setupChoiceManual: { x: CANVAS_WIDTH / 2 + 130, y: 380, width: 220, height: 120 },

  difficultySelector: { x: 120, y: 290, width: 200, height: 35 },
  difficultyCreateButton: { x: 340, y: 290, width: 120, height: 35 },
  difficultyRenameButton: { x: 470, y: 290, width: 120, height: 35 },
  difficultyDeleteButton: { x: 600, y: 290, width: 120, height: 35 },
  difficultyImportButton: { x: 730, y: 290, width: 120, height: 35 },
  // The bottom edge of the section's background (drawDifficultyManagement)
  get difficultySectionBottom() { return this.difficultyInfo.y + 20; },
  // Only drawn while canToggleOwnFiles is true (editorFiles.ts)
  get difficultyOwnFilesToggle() {
    const top = this.difficultyImportButton.y + this.difficultyImportButton.height;
    const height = 20;
    return { x: 730, y: top + (this.difficultySectionBottom - top - height) / 2, width: 100, height };
  },
  difficultyInfo: { x: 120, y: 340 },

  // Keyboard shortcuts section (shown in setup tab)
  keyboardShortcutsBox: { x: CANVAS_WIDTH - 300, y: 200, width: 280, height: 360 },
  keyboardShortcutsTitle: { x: CANVAS_WIDTH - 160, y: 215 },
  keyboardShortcutsList: { x: CANVAS_WIDTH - 285, y: 235 },

  // Back to choice button (used in both .osz and manual mode)
  setupBackToChoice: { x: 100, y: 200, width: 160, height: 40 },

  // Setup tab inputs (manual mode) in two columns, the left one's Y positions from MANUAL_SETUP_LAYOUT
  get titleInput() { return { x: 100, y: MANUAL_SETUP_LAYOUT.inputs.title, width: 400, height: 40 }; },
  get artistInput() { return { x: 100, y: MANUAL_SETUP_LAYOUT.inputs.artist, width: 400, height: 40 }; },
  get languageDropdown() { return { x: 100, y: MANUAL_SETUP_LAYOUT.inputs.language, width: 200, height: 40 }; },
  get descriptionInput() { return { x: 100, y: MANUAL_SETUP_LAYOUT.inputs.description, width: 400, height: 50 }; },
  get tagsInput() { return { x: 100, y: MANUAL_SETUP_LAYOUT.inputs.tags, width: 400, height: 50 }; },
  get layersCheckbox() { return { x: MANUAL_SETUP_LAYOUT.leftColumnX, y: MANUAL_SETUP_LAYOUT.inputs.layersCheckbox, width: MANUAL_SETUP_LAYOUT.checkboxSize + 200, height: MANUAL_SETUP_LAYOUT.checkboxSize }; },
  get customKeysCheckbox() { return { x: MANUAL_SETUP_LAYOUT.leftColumnX, y: MANUAL_SETUP_LAYOUT.inputs.customKeysCheckbox, width: MANUAL_SETUP_LAYOUT.checkboxSize + 200, height: MANUAL_SETUP_LAYOUT.checkboxSize }; },

  // Right column: media files (Y positions come from MANUAL_SETUP_LAYOUT)
  get audioUploadButton() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.rightColumn.audio, width: 200, height: 40 }; },
  get backgroundImageUploadButton() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.rightColumn.background, width: 200, height: 40 }; },
  get hitsoundUploadButton() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.rightColumn.video + 70, width: 200, height: 40 }; },
  get videoUploadButton() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.rightColumn.video, width: 200, height: 40 }; },
  get videoRemoveButton() { return { x: 970, y: MANUAL_SETUP_LAYOUT.rightColumn.video + 10, width: 20, height: 20 }; },
  // Removes a difficulty's own song or background (editorFiles.ts), drawn only while it has one
  get audioRemoveButton() { return { x: 970, y: MANUAL_SETUP_LAYOUT.rightColumn.audio + 10, width: 20, height: 20 }; },
  get backgroundRemoveButton() { return { x: 970, y: MANUAL_SETUP_LAYOUT.rightColumn.background + 10, width: 20, height: 20 }; },
  get videoOffsetInput() { return { x: MANUAL_SETUP_LAYOUT.statusTextX + 255, y: MANUAL_SETUP_LAYOUT.rightColumn.videoLabel - 20, width: 80, height: 40 }; },

  // The settings section, in the right column
  get previewTimeSetButton() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.settings.previewButtons, width: 120, height: 40 }; },
  get previewTimePlayButton() { return { x: 1130, y: MANUAL_SETUP_LAYOUT.settings.previewButtons, width: 140, height: 40 }; },
  get odSlider() { return { x: 1000, y: MANUAL_SETUP_LAYOUT.settings.odSlider, width: 300, height: 20 }; },
  get odValueInput() { return { x: 1320, y: MANUAL_SETUP_LAYOUT.settings.odValue, width: 65, height: 40 }; },

  // Timing tab
  bpmInput: { x: 300, y: 250, width: 200, height: 50 },
  offsetInput: { x: 300, y: 320, width: 200, height: 50 },

  // BPM/Offset adjustment buttons (manual mode only)
  bpmDecrease: { x: 250, y: 250, width: 40, height: 50 },
  bpmIncrease: { x: 510, y: 250, width: 40, height: 50 },
  offsetDecrease: { x: 250, y: 320, width: 40, height: 50 },
  offsetIncrease: { x: 510, y: 320, width: 40, height: 50 },

  // Fine adjustment buttons (manual mode only)
  bpmFineDec: { x: 560, y: 250, width: 60, height: 24 },
  bpmFineInc: { x: 560, y: 276, width: 60, height: 24 },
  offsetFineDec: { x: 560, y: 320, width: 60, height: 24 },
  offsetFineInc: { x: 560, y: 346, width: 60, height: 24 },

  // Time signature controls (in every mode), above the snap interval
  timeSignatureLabel: { x: 120, y: 620 },
  timeSignatureNumeratorInput: { x: 280, y: 604, width: 50, height: 32 },
  timeSignatureDenominatorInput: { x: 350, y: 604, width: 50, height: 32 },
  timeSignatureSeparator: { x: 338, y: 620 }, // Where the "/" separator goes

  get addBookmarkButton() {
    const t = this.timeline;
    return { x: t.x + t.width - 140, y: EDITOR_LAYOUT.controlButtonsY, width: 140, height: 35 };
  },
  get showBookmarksToggle() {
    const wf = this.waveformToggle;
    return { x: wf.x - 175, y: wf.y, width: 165, height: wf.height }; // 10px gap before waveform
  },

  addTimingPointButton: { x: 720, y: 700, width: 280, height: 35 },

  // The Timing tab's metronome controls, stacked next to the visualizer
  timingMetronomeToggle: { x: 120, y: 430, width: 160, height: 38 },
  timingMetronomeDownbeatToggle: { x: 120, y: 475, width: 160, height: 38 },
  timingMetronomeVolumeSlider: { x: 120, y: 540, width: 160, height: 25 },

  // Timing tab text labels
  bpmLabel: { x: 120, y: 275 },
  offsetLabel: { x: 120, y: 345 },
  // Metronome volume text positions
  metronomeVolumeText: { x: 120, y: 525 },
  metronomeVolumePercent: { x: 290, y: 552 },
  metronomeDownbeatTooltip: { x: 325, y: 450 },

  // Timing tab snap interval
  snapIntervalLabel: { x: 120, y: 670 },
  snapIntervalBase: { x: 280, y: 650 },
  snapIntervalButtonSpacing: 55,
  snapIntervalButtonWidth: 50,
  snapIntervalButtonHeight: 32,
  snapPreviewButtonTiming: { x: 840, y: 650, width: 90, height: 32 },
  snapAllButton: { x: 940, y: 650, width: 110, height: 32 },

  // Time spacing toggle
  timeSpacingToggle: { x: 120, y: 720, width: 200, height: 32 },
  timeSpacingHelpText: { x: 330, y: 736 },

  // Timing points in timeline toggle (below time spacing)
  timingPointsInTimelineToggle: { x: 120, y: 760, width: 200, height: 32 },
  timingPointsInTimelineHelpText: { x: 330, y: 776 },

  // Advance after placing toggle (below timing points)
  advanceOnPlaceToggle: { x: 120, y: 800, width: 200, height: 32 },
  advanceOnPlaceHelpText: { x: 330, y: 816 },

  // Beat visualization
  beatVizCurrentBeat: { x: 345, y: 425 },
  beatVizMetronome: { x: 375, y: 430, width: 100, height: 100 },

  // Timing points list layout
  timingPointsColumnWidth: 380,
  timingPointsStartX: 720,
  timingPointsStartY: 765,
  timingPointsRowHeight: 25,
  timingPointDeleteButton: { width: 20, height: 20 },
  timingPointDeleteOffset: { x: 355, y: -10 },

  // Compose tab clear button (bottom left, above the timeline)
  get clearAllNotesButton() {
    return { x: 20, y: TIMELINE.y - 70, width: 100, height: 35 };
  },

  // Music volume slider in the compose tab (center-left, top)
  editorMusicVolumeSlider: { x: 420, y: 358, width: 150, height: 20 },

  // Hitsound volume slider in the compose tab (center-left, below the music volume)
  hitsoundVolumeSlider: { x: 420, y: 388, width: 150, height: 20 },

  // Background opacity slider in the compose tab (center-left, bottom)
  backgroundOpacitySlider: { x: 420, y: 418, width: 150, height: 20 },

  // Go to start button (compose tab, bottom left)
  get goToStartButton() {
    return { x: 130, y: TIMELINE.y - 70, width: 80, height: 35 };
  },

  // Go to end button (compose tab, seeks to the last note)
  get goToEndButton() {
    return { x: 220, y: TIMELINE.y - 70, width: 80, height: 35 };
  },

  // Timeline style toggle (compose tab, switches between the classic note lines and key badges)
  get timelineStyleToggle() {
    return { x: 310, y: TIMELINE.y - 70, width: 130, height: 35 };
  }
};
