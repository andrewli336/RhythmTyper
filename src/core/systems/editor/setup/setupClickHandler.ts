// Clicks in the Setup tab, passed here from useEditorEventHandlers' handleClick
// They're looked up through the tab's scene, setupTabScene, which hover reads too
import { audioManager } from '../../../managers/audioManager';
import { pickFile } from '../../../../lib/utils/pickFile';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import * as metadataHelpers from './metadataHelpers';
import { DIFFICULTY_ACTIONS } from './difficultyClickHelpers';
import {
  editorAudio, editorBackground, editorVideo, canRemoveVideo, canToggleOwnFiles, hasOwnFilesChosen,
  toggleOwnFiles, removeOwnAudio, removeOwnBackground
} from '../editorFiles';
import { setupTabScene } from './setupTabLayout';
import { hitTest } from '../scene';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { EditorAudioState, EditorMapData, SetMapData, StateSetter } from '../editorDocument';
import type { UploadProgress } from '../export/mapUploadHelpers';
import type { DifficultyActionContext } from './difficultyClickHelpers';
import type { InputValues } from './hitsoundDownloadHelpers';
import type { SetupMode, SetupSceneNode } from './setupTabLayout';

export interface SetupSceneContext {
  setupMode: SetupMode;
  mapData: EditorMapData;
  audioState: Pick<EditorAudioState, 'duration'>;
}

// useMediaHandlers
export interface SetupMediaHandlers {
  handleRtmUpload: (file: File) => Promise<unknown>;
  handleOszUpload: (file: File) => Promise<unknown>;
  pickBackgroundImage: () => unknown;
  pickVideo: () => unknown;
  pickHitsoundZip: () => unknown;
  pickAudioFile: () => unknown;
  handleVideoRemove: () => unknown;
  handleDownloadDefaultHitsounds: () => unknown;
}

interface SetupClickContext extends SetupSceneContext, DifficultyActionContext {
  setMapData: SetMapData;
  setUploadProgress: (progress: UploadProgress) => void;
  compositionHandlers: { handleSetupModeChange: (mode: SetupMode) => void };
  mediaHandlers: SetupMediaHandlers;
  playbackHandlers: { handleOdSlider: (coords: Point, slider: Rect) => void };
  openHtmlInput: (field: string) => void;
  setInputFocus: (field: string | null) => void;
  setInputValues: StateSetter<InputValues>;
}

type SetupAction = (ctx: SetupClickContext, coords: Point) => void;

// The Setup tab's scene right now, read by this handler and hover
export function currentSetupScene({ setupMode, mapData, audioState }: SetupSceneContext): SetupSceneNode[] {
  const song = editorAudio(mapData);
  const diff = mapData.difficulties?.[mapData.currentDifficulty];
  return setupTabScene({
    setupMode,
    hasSongFile: !!mapData.metadata?.audioFile,
    hasAudio: audioState.duration > 0,
    hasPreviewPoint: song.previewTime > -1,
    ownSong: !!song.own,
    ownBackground: !!editorBackground(mapData).own,
    hasVideo: !!editorVideo(mapData).file,
    canRemoveVideo: canRemoveVideo(mapData),
    customKeysEnabled: !!diff?.customKeysEnabled,
    canToggleOwnFiles: canToggleOwnFiles(mapData),
    canDeleteDifficulty: Object.keys(mapData.difficulties || {}).length > 1,
  });
}

// Picks a map file, loads it, and opens the editor on it
function loadMapFile(
  accept: string, label: string, upload: (file: File) => Promise<unknown>,
  { setUploadProgress, compositionHandlers }: Pick<SetupClickContext, 'setUploadProgress' | 'compositionHandlers'>
): void {
  pickFile(accept).then(async (file) => {
    if (!file) return;
    setUploadProgress({ stage: 'processing', message: `Loading ${label} file...` });
    try {
      await upload(file);
      compositionHandlers.handleSetupModeChange('editor');
      setUploadProgress(null);
    } catch (error) {
      console.error(error);
      setUploadProgress(null);
      alert(`Failed to load ${label} file: ` + (error as Error).message);
    }
  }).catch((error) => console.error(error));
}

const ZIP = 'application/zip,application/x-zip-compressed';

const ACTIONS: Record<string, SetupAction> = {
  'setup-choice-rtm': (ctx) => loadMapFile(`.rtm,${ZIP}`, 'RTM', ctx.mediaHandlers.handleRtmUpload, ctx),
  'setup-choice-osz': (ctx) => loadMapFile(`.osz,${ZIP}`, 'OSZ', ctx.mediaHandlers.handleOszUpload, ctx),
  'setup-choice-manual': ({ compositionHandlers }) => compositionHandlers.handleSetupModeChange('editor'),
  'setup-back-to-choice': ({ compositionHandlers }) => compositionHandlers.handleSetupModeChange('choice'),

  'upload-background': ({ mediaHandlers }) => mediaHandlers.pickBackgroundImage(),
  'upload-video': ({ mediaHandlers }) => mediaHandlers.pickVideo(),
  'upload-hitsounds': ({ mediaHandlers }) => mediaHandlers.pickHitsoundZip(),
  'upload-audio': ({ mediaHandlers }) => mediaHandlers.pickAudioFile(),
  'remove-video': ({ mediaHandlers }) => mediaHandlers.handleVideoRemove(),
  'remove-audio': ({ setMapData }) => setMapData(removeOwnAudio),
  'remove-background': ({ setMapData }) => setMapData(removeOwnBackground),
  'download-default-hitsounds': ({ mediaHandlers }) => mediaHandlers.handleDownloadDefaultHitsounds(),

  'set-preview-time': ({ setMapData }) =>
    setMapData(metadataHelpers.setPreviewTime(audioManager.getCurrentTime())),
  'play-preview-time': ({ mapData }) =>
    metadataHelpers.playPreviewTime(editorAudio(mapData).previewTime, audioManager),

  'language-dropdown': ({ setOpenDropdown, setDropdownScrollOffset }) => {
    setOpenDropdown({
      type: 'language',
      x: UI_ELEMENTS.languageDropdown.x,
      y: UI_ELEMENTS.languageDropdown.y + UI_ELEMENTS.languageDropdown.height,
      width: UI_ELEMENTS.languageDropdown.width
    });
    setDropdownScrollOffset(0);
  },
  'explicit-checkbox': ({ setMapData }) => setMapData(metadataHelpers.toggleExplicit),
  'layers-checkbox': ({ setMapData }) => setMapData(metadataHelpers.toggleLayers),
  'custom-keys-checkbox': ({ setMapData }) => setMapData(metadataHelpers.toggleCustomKeys),

  // The drag that mouse-down started has already ended (on mouseup), so this sets the value once
  'od-slider': ({ playbackHandlers }, coords) => playbackHandlers.handleOdSlider(coords, UI_ELEMENTS.odSlider),
  'od-input': ({ mapData, setInputFocus, setInputValues }) => {
    setInputFocus('od');
    const odValue = mapData.difficulties?.[mapData.currentDifficulty]?.overallDifficulty ?? 5;
    setInputValues(prev => ({ ...prev, od: odValue.toString() }));
  },
  'video-offset-input': ({ openHtmlInput }) => openHtmlInput('video-offset'),

  'difficulty-own-files': ({ mapData, setMapData }) => {
    const diff = mapData.difficulties[mapData.currentDifficulty];
    if (!hasOwnFilesChosen(diff) || window.confirm("Are you sure you want to remove this difficulty's own files?")) {
      setMapData(toggleOwnFiles);
    }
  },
  ...DIFFICULTY_ACTIONS,
};

function actionFor(node: SetupSceneNode): SetupAction | null {
  if (ACTIONS[node.id]) return ACTIONS[node.id];
  if (node.field) return ({ openHtmlInput }) => openHtmlInput(node.field!);
  // Catch and mine modes follow their options on their own (effectiveComposeMode)
  if (node.flag) return ({ setMapData }) => setMapData(metadataHelpers.toggleCustomOption(node.flag!));
  return null;
}

// true when the click was consumed
export function handleSetupClick(coords: Point, ctx: SetupClickContext): boolean {
  const hit = hitTest(currentSetupScene(ctx), coords);
  if (!hit) return false;
  actionFor(hit)!(ctx, coords);
  return true;
}
