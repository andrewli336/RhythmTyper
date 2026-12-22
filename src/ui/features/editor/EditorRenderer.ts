import { getCanvasColors } from "../../../core/rendering/themeColors";
import { drawRectButton } from './sharedEditorUtils';
import settingsManager from "../../../core/managers/settingsManager";
import { drawText } from "../../../core/rendering/canvasDrawing";
import { drawBottomTimeline } from "../../../core/rendering/timeline/canvasTimeline";
import { drawPlaybackSpeedSlider } from "../../../core/rendering/canvasEditorControls";
import { applyGameTransform, drawFullBackground, drawFullVideo } from "../../../core/rendering/simpleCanvasSetup";
import { renderSetupTab } from './SetupTabRenderer';
import { renderTimingTab } from './TimingTabRenderer';
import { renderComposeTab } from './ComposeTabRenderer';
import { renderComposeTabControlButtons } from './composeTabControls';
import { renderExportTab } from './ExportTabRenderer';
import { editorAudio } from "../../../core/systems/editor/editorFiles";
import { UI_ELEMENTS, CANVAS_WIDTH, CANVAS_HEIGHT, EDITOR_LAYOUT } from '../../../constants/uiConstants';
import { getFont } from '../../../constants/fonts';
import { drawDropdownList } from '../../../core/rendering/canvasDropdown';
import { editorDropdownItems } from '../../../core/systems/editor/chrome/globalClickHandler';
import { tabAvailable } from "../../../core/systems/editor/chrome/editorChrome";
import type { EditorAudioState } from '../../../core/systems/editor/editorDocument';
import type { GameCanvasContext } from '../../../core/rendering/simpleCanvasSetup';
import type { EditorRef } from '../../../core/systems/editor/editorState';
import type { StarRatings } from '../../../core/systems/editor/setup/difficultySortHelpers';
import type { KeyPressAnimation } from '../../../core/systems/gameplay/inputKeys';
import type { SkinContextValue } from '../../../hooks/useSkin';
import type { EditorDoc } from '../../../hooks/editor/useEditorDocument';
import type { ComposeState } from '../../../hooks/editor/useComposeState';
import type { EditorSetup } from '../../../hooks/editor/useSetupMode';
import type { EditorCanvasUI } from '../../../hooks/editor/useEditorCanvasUI';
import type { EditorLayers } from '../../../hooks/editor/useEditorLayers';
import type { DifficultyValues } from '../../../hooks/editor/useStarRatings';

interface EditorRendererDeps {
  canvasRef: { current: HTMLCanvasElement | null };
  editorRef: EditorRef;
  audioStateRef: { current: EditorAudioState };
  doc: Pick<EditorDoc, 'mapData' | 'timingPoints' | 'hoveredElement' | 'inputFocus' | 'inputValues' | 'uploadProgress' | 'isUploading'>;
  compose: Pick<ComposeState,
    'composeMode' | 'selectedNotes' | 'selectedTypingSections' | 'typingSectionStart' | 'editorHitsound' | 'timelineZoom' |
    'snapInterval' | 'showTimeSpacing' | 'showTimingPointsInTimeline' | 'showBookmarks'>;
  setup: Pick<EditorSetup, 'setupMode' | 'isEditMode'>;
  ui: Pick<EditorCanvasUI,
    'activeTab' | 'openDropdown' | 'dropdownScrollOffset' | 'hoveredDropdownItem' | 'timingPointsScrollOffset' |
    'selectedTimingPointIndex' | 'selectedTimingPointIndices'>;
  layers: Pick<EditorLayers, 'activeLayerId' | 'hiddenLayerIds' | 'layersPanelCollapsed' | 'layerToolEnabled' | 'layerDrag'>;
  env: {
    pressedKeys: ReadonlySet<string>;
    keyPressAnimations: Record<string, KeyPressAnimation>;
    videoElement: HTMLVideoElement | null;
    backgroundImageElement: HTMLImageElement | null;
    skinContext: SkinContextValue;
    starRatings: StarRatings;
    maxPPValues: DifficultyValues;
    drainTimes: DifficultyValues;
  };
}

export const createEditorRenderer = (deps: EditorRendererDeps) => {
  // The tab renderers still take positional arguments, so we unpack the names here
  const { canvasRef, editorRef, audioStateRef, doc, compose, setup, ui, layers, env } = deps;

  const {
    mapData, timingPoints,
    hoveredElement, inputFocus, inputValues, uploadProgress, isUploading,
  } = doc;
  const {
    composeMode, selectedNotes, selectedTypingSections, typingSectionStart,
    editorHitsound, timelineZoom, snapInterval,
    showTimeSpacing, showTimingPointsInTimeline, showBookmarks,
  } = compose;
  const { setupMode, isEditMode } = setup;
  const {
    activeTab, openDropdown, dropdownScrollOffset, hoveredDropdownItem,
    timingPointsScrollOffset, selectedTimingPointIndex, selectedTimingPointIndices,
  } = ui;
  const { activeLayerId, hiddenLayerIds, layersPanelCollapsed, layerToolEnabled, layerDrag } = layers;
  const {
    pressedKeys, keyPressAnimations,
    videoElement, backgroundImageElement, skinContext,
    starRatings, maxPPValues, drainTimes,
  } = env;

  return () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // setupSimpleCanvas (useEditorCanvas) already turned this context into a GameCanvasContext
    const ctx = canvas.getContext('2d') as GameCanvasContext | null;
    if (!ctx) return;

    // Read the audio state from the ref every frame, so this doesn't depend on React re-rendering
    const audioState = audioStateRef.current;

    const colors = getCanvasColors();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    // The background goes BEFORE the game transform so it covers the whole screen
    if (activeTab === 'compose') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = settingsManager.get('background.color');
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      const bgOpacity = audioState.backgroundOpacity ?? 0.5;

      const scaleY = canvas.height / CANVAS_HEIGHT;
      const clipY = EDITOR_LAYOUT.backgroundClipY * scaleY;
      const clipHeight = canvas.height - clipY - (EDITOR_LAYOUT.backgroundClipBottomMargin * scaleY);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      ctx.beginPath();
      ctx.rect(0, clipY, canvas.width, clipHeight);
      ctx.clip();

      if (videoElement) {
        // Draws the video even while buffering so the background image doesn't flash
        drawFullVideo(ctx, videoElement, bgOpacity);
      } else if (backgroundImageElement) {
        drawFullBackground(ctx, backgroundImageElement, bgOpacity);
      }

      ctx.restore();
    } else {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = settingsManager.get('background.color');
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    ctx.save();
    applyGameTransform(ctx);

    drawText(ctx, 'Editor', CANVAS_WIDTH / 2, 50, getFont(32), colors.primary, 'center');

    if (mapData.metadata.title || mapData.metadata.artist) {
      const subtitle = `${mapData.metadata.title || 'Untitled'} - ${mapData.metadata.artist || 'Unknown Artist'}`;
      drawText(ctx, subtitle, CANVAS_WIDTH / 2, 80, getFont(16), colors.textSecondary, 'center');
    }

    drawRectButton(ctx, '← Back to menu', UI_ELEMENTS.backButton, false, hoveredElement === 'back');

    if (audioState.duration > 0) {
      const hasBookmarks = (mapData.difficulties?.[mapData.currentDifficulty]?.bookmarks?.length || 0) > 0;
      drawPlaybackSpeedSlider(ctx, audioState, hoveredElement, showBookmarks, hasBookmarks);
    }

    const tabs = { setupMode, hasAudioFile: !!editorAudio(mapData).audioFile };
    UI_ELEMENTS.tabs.forEach(tab => {
      const isDisabled = !tabAvailable(tab.id, tabs);

      const isActive = activeTab === tab.id;
      const isHovered = hoveredElement === tab.id && !isDisabled;

      drawRectButton(ctx, tab.label, tab, isActive, isHovered);

      if (isDisabled) {
        ctx.save();
        ctx.fillStyle = 'rgba(26, 26, 46, 0.7)';
        ctx.fillRect(tab.x, tab.y, tab.width, tab.height);
        ctx.restore();
      }
    });

    const currentDiff = mapData.difficulties && mapData.currentDifficulty
      ? mapData.difficulties[mapData.currentDifficulty]
      : null;
    const composedNotes = currentDiff?.composedNotes || [];
    const typingSections = currentDiff?.typingSections || [];

    switch(activeTab) {
      case 'setup':
        renderSetupTab(ctx, mapData, inputFocus, inputValues, audioState, hoveredElement, setupMode);
        break;
      case 'timing':
        renderTimingTab(ctx, {
          mapData, audioState, hoveredElement, timingPoints, setupMode, snapInterval,
          showTimeSpacing, timingPointsScrollOffset, selectedTimingPointIndex,
          showTimingPointsInTimeline, selectedTimingPointIndices
        });
        break;
      case 'compose': {
        const composeLayersState = {
          enabled: currentDiff?.layersEnabled || false,
          layers: currentDiff?.layers || [],
          activeLayerId,
          hiddenLayerIds,
          collapsed: layersPanelCollapsed,
          toolEnabled: layerToolEnabled,
          drag: layerDrag,
        };
        renderComposeTab(ctx, {
          hoveredElement, audioState, pressedKeys, composeMode, composedNotes, mapData,
          selectedNotes, typingSectionStart, typingSections, editorHitsound, skinContext,
          snapInterval, keyPressAnimations, selectedTypingSections,
          layersState: composeLayersState
        });
        renderComposeTabControlButtons(ctx, hoveredElement, currentDiff, audioState);
        break;
      }
      case 'export':
        renderExportTab(ctx, {
          mapData, hoveredElement, uploadProgress, starRatings, maxPPValues, drainTimes,
          isUploading, isEditMode
        });
        break;
    }

    if (audioState.duration > 0) {
      drawBottomTimeline(ctx, {
        audioState, mapData, timingPoints, hoveredElement, timelineZoom, selectedTypingSections,
        snapInterval, skinContext, showTimeSpacing, selectedNotes,
        isDraggingTimelineRightClick: editorRef.current.drag.timelineRightClick.active,
        timelineRightClickStart: editorRef.current.drag.timelineRightClick.start,
        timelineRightClickCurrent: editorRef.current.drag.timelineRightClick.current,
        showTimingPointsInTimeline, hiddenLayerIds, showBookmarks
      });
    } else {
      const statusY = CANVAS_HEIGHT - 40;
      ctx.save();
      ctx.fillStyle = 'rgba(42, 42, 62, 0.9)';
      ctx.fillRect(0, statusY, CANVAS_WIDTH, 40);
      ctx.restore();

      drawText(ctx, 'No audio file loaded', 20, statusY + 20, '14px Nunito, sans-serif', colors.textMuted);

      const modeText = setupMode === 'choice' ? 'Setup choice' : 'Editor';
      drawText(ctx, modeText, CANVAS_WIDTH - 20, statusY + 20, '14px Nunito, sans-serif', colors.textMuted, 'right');
    }

    // The dropdown goes last, on top of everything else
    if (openDropdown) {
      // The same list, in the same order, that the click handler maps a row to
      const items = editorDropdownItems(openDropdown, mapData.difficulties, starRatings);

      const selectedValue = openDropdown.type === 'difficulty'
        ? mapData.currentDifficulty
        : mapData.metadata.language;

      const title = openDropdown.type === 'difficulty'
        ? 'Select difficulty'
        : 'Select language';

      const dropdownInfo = drawDropdownList(ctx, {
        x: openDropdown.x,
        y: openDropdown.y,
        width: openDropdown.width,
        items,
        selectedValue,
        hoveredValue: hoveredDropdownItem,
        scrollOffset: dropdownScrollOffset,
        maxHeight: 400,
        title
      });

      // The click and hover handlers read this
      editorRef.current.dropdown.info = dropdownInfo;
    }

    ctx.restore();
  };
};
