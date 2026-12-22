// Where the Setup tab's computed elements go: the ones placed next to a neighbour
// instead of having fixed spots in UI_ELEMENTS
// Also the tab's scene, which click and hover both hit-test

import { UI_ELEMENTS, MANUAL_SETUP_LAYOUT } from '../../../../constants/uiConstants';
import { CUSTOM_OPTIONS } from './customOptions';
import type { Rect } from '../../../../constants/ui/editorElements';
import type { SceneNode } from '../scene';
import type { CustomOptionFlag } from './customOptions';

// 'choice' is the osz/rtm/manual picker, and 'editor' is the form
export type SetupMode = 'choice' | 'editor';

// `field` is a text input's metadata field, and `flag` is a Custom option's flag
export interface SetupSceneNode extends SceneNode {
  field?: 'title' | 'artist' | 'description' | 'tags';
  flag?: CustomOptionFlag;
}

interface SetupSceneInput {
  setupMode: SetupMode;
  hasSongFile?: boolean;
  hasAudio?: boolean;
  hasPreviewPoint?: boolean;
  ownSong?: boolean;
  ownBackground?: boolean;
  hasVideo?: boolean;
  canRemoveVideo?: boolean;
  customKeysEnabled?: boolean;
  canToggleOwnFiles?: boolean;
  canDeleteDifficulty?: boolean;
}

export function getExplicitCheckboxRect(): Rect {
  const { languageDropdown } = UI_ELEMENTS;
  const size = MANUAL_SETUP_LAYOUT.checkboxSize;

  return {
    x: languageDropdown.x + languageDropdown.width + 90, // A 90px gap after the dropdown
    y: languageDropdown.y + (languageDropdown.height - size) / 2,
    width: size,
    height: size
  };
}

// Positioned relative to the hitsound row
export function getHitsoundsDownloadRect(): Rect {
  const row = UI_ELEMENTS.hitsoundUploadButton;
  const { hitsoundsDownloadButtonXOffset, hitsoundsDownloadButtonWidthAdjust } = MANUAL_SETUP_LAYOUT;

  return {
    x: row.x + hitsoundsDownloadButtonXOffset,
    y: row.y,
    width: row.width - hitsoundsDownloadButtonWidthAdjust,
    height: row.height
  };
}

// The options under "Custom", in columns of CUSTOM_OPTIONS_PER_COLUMN so the list doesn't run
// down the screen
const CUSTOM_OPTIONS_PER_COLUMN = 3;
const CUSTOM_OPTION_COLUMN_WIDTH = 210;

export function getCustomOptionRect(index: number): Rect {
  const { leftColumnX, checkboxSize, inputs, customOptionOffset, customOptionSpacing } = MANUAL_SETUP_LAYOUT;
  const column = Math.floor(index / CUSTOM_OPTIONS_PER_COLUMN);
  const row = index % CUSTOM_OPTIONS_PER_COLUMN;
  return {
    x: leftColumnX + 20 + CUSTOM_OPTION_COLUMN_WIDTH * column,
    y: inputs.customKeysCheckbox + customOptionOffset + customOptionSpacing * row,
    width: checkboxSize + 180,
    height: checkboxSize,
  };
}

// The Setup tab's scene in click order, each node enabled exactly when the renderer draws it
// as usable, for example Description and Tags only once a song is chosen
export function setupTabScene({
  setupMode, hasSongFile = false, hasAudio = false, hasPreviewPoint = false,
  ownSong = false, ownBackground = false, hasVideo = false, canRemoveVideo = false,
  customKeysEnabled = false, canToggleOwnFiles = false, canDeleteDifficulty = false,
}: SetupSceneInput): SetupSceneNode[] {
  const U = UI_ELEMENTS;
  if (setupMode === 'choice') {
    return [
      { id: 'setup-choice-osz', rect: U.setupChoiceOsz, enabled: true },
      { id: 'setup-choice-rtm', rect: U.setupChoiceRtm, enabled: true },
      { id: 'setup-choice-manual', rect: U.setupChoiceManual, enabled: true },
    ];
  }
  return [
    { id: 'setup-back-to-choice', rect: U.setupBackToChoice, enabled: true },
    { id: 'upload-background', rect: U.backgroundImageUploadButton, enabled: true },
    { id: 'upload-video', rect: U.videoUploadButton, enabled: true },
    { id: 'upload-hitsounds', rect: U.hitsoundUploadButton, enabled: true },
    { id: 'upload-audio', rect: U.audioUploadButton, enabled: true },
    { id: 'remove-video', rect: U.videoRemoveButton, enabled: canRemoveVideo },
    { id: 'remove-audio', rect: U.audioRemoveButton, enabled: ownSong },
    { id: 'remove-background', rect: U.backgroundRemoveButton, enabled: ownBackground },
    { id: 'download-default-hitsounds', rect: getHitsoundsDownloadRect(), enabled: true },
    { id: 'title-input', field: 'title', rect: U.titleInput, enabled: true },
    { id: 'artist-input', field: 'artist', rect: U.artistInput, enabled: true },
    { id: 'description-input', field: 'description', rect: U.descriptionInput, enabled: hasSongFile },
    { id: 'tags-input', field: 'tags', rect: U.tagsInput, enabled: hasSongFile },
    { id: 'set-preview-time', rect: U.previewTimeSetButton, enabled: hasAudio },
    { id: 'play-preview-time', rect: U.previewTimePlayButton, enabled: hasAudio && hasPreviewPoint },
    { id: 'language-dropdown', rect: U.languageDropdown, enabled: true },
    { id: 'explicit-checkbox', rect: getExplicitCheckboxRect(), enabled: true },
    { id: 'layers-checkbox', rect: U.layersCheckbox, enabled: true },
    { id: 'custom-keys-checkbox', rect: U.customKeysCheckbox, enabled: true },
    ...CUSTOM_OPTIONS.map((option, index) => ({
      id: option.id, flag: option.flag, rect: getCustomOptionRect(index), enabled: customKeysEnabled,
    })),
    { id: 'od-slider', rect: U.odSlider, enabled: true },
    { id: 'od-input', rect: U.odValueInput, enabled: true },
    { id: 'video-offset-input', rect: U.videoOffsetInput, enabled: hasVideo },
    { id: 'difficulty-own-files', rect: U.difficultyOwnFilesToggle, enabled: canToggleOwnFiles },
    { id: 'difficulty-selector', rect: U.difficultySelector, enabled: true },
    { id: 'difficulty-create', rect: U.difficultyCreateButton, enabled: true },
    { id: 'difficulty-rename', rect: U.difficultyRenameButton, enabled: true },
    { id: 'difficulty-delete', rect: U.difficultyDeleteButton, enabled: canDeleteDifficulty },
    { id: 'difficulty-import', rect: U.difficultyImportButton, enabled: true },
  ];
}
