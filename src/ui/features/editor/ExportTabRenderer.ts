import { drawText, drawButton, drawInput } from "../../../core/rendering/canvasDrawing";
import { drawRectButton } from './sharedEditorUtils';
import { CANVAS_WIDTH, COLORS } from '../../../constants/uiConstants';
import { exportTabLayout, MAX_DIFFICULTIES_PER_COLUMN, EXPORT_BUTTONS } from '../../../core/systems/editor/export/exportTabLayout';
import { currentExportScene, canUploadNow } from '../../../core/systems/editor/export/exportClickHandler';
import { nodeById } from '../../../core/systems/editor/scene';
import { getFont } from '../../../constants/fonts';
import { offlineDetector } from "../../../core/services/offlineDetector";
import { formatDrainTime } from "../../../core/systems/maps/mapLength";
import { getSortedDifficultyIds } from "../../../core/systems/editor/setup/difficultySortHelpers";
import { usesOwnAudio } from "../../../core/systems/editor/editorFiles";
import type { EditorMapData } from '../../../core/systems/editor/editorDocument';
import type { UploadProgress } from '../../../core/systems/editor/export/mapUploadHelpers';
import type { StarRatings } from '../../../core/systems/editor/setup/difficultySortHelpers';
import type { DifficultyValues } from '../../../hooks/editor/useStarRatings';

interface ExportTabState {
  mapData: EditorMapData;
  hoveredElement: string | null | undefined;
  uploadProgress: UploadProgress;
  starRatings?: StarRatings;
  maxPPValues?: DifficultyValues;
  drainTimes?: DifficultyValues;
  isUploading?: boolean;
  isEditMode?: boolean;
}

export const renderExportTab = (ctx: CanvasRenderingContext2D, {
  mapData, hoveredElement, uploadProgress, starRatings = {}, maxPPValues = {},
  drainTimes = {}, isUploading = false, isEditMode = false
}: ExportTabState) => {
  drawText(ctx, 'Export map', CANVAS_WIDTH/2, 250, getFont(32), COLORS.primary, 'center');

  const generalInfo = [
    `Title: ${mapData.metadata.title || 'Untitled'}`,
    `Artist: ${mapData.metadata.artist || 'Unknown'}`,
    `Creator: ${mapData.metadata.creator}`,
    `Audio: ${mapData.metadata.audioFile ? ((mapData.metadata.audioFile as { name?: string }).name || 'Audio loaded') : 'No file'}${
      Object.values(mapData.difficulties || {}).some(usesOwnAudio) ? ' (+ per-difficulty songs)' : ''}`
  ];

  generalInfo.forEach((line, index) => {
    drawText(ctx, line, CANVAS_WIDTH/2, 300 + (index * 25),
             getFont(16), COLORS.textSecondary, 'center');
  });

  drawText(ctx, 'Difficulties:', CANVAS_WIDTH/2, 420, getFont(18), COLORS.primary, 'center');

  const difficulties = getSortedDifficultyIds(mapData.difficulties, starRatings);

  let totalNotes = 0;
  let totalTypingSections = 0;

  const maxPerColumn = MAX_DIFFICULTIES_PER_COLUMN;
  const columnCount = Math.ceil(difficulties.length / maxPerColumn);
  const columnWidth = 450;
  const totalColumnsWidth = columnCount * columnWidth;
  const startX = (CANVAS_WIDTH - totalColumnsWidth) / 2 + columnWidth / 2;

  difficulties.forEach((diffId, index) => {
    const diff = mapData.difficulties[diffId];
    const noteCount = diff.composedNotes?.length || 0;
    const typingSectionCount = diff.typingSections?.length || 0;
    const isCurrentDifficulty = diffId === mapData.currentDifficulty;

    totalNotes += noteCount;
    totalTypingSections += typingSectionCount;

    const starRatingRaw = starRatings[diffId];
    const starRating = starRatingRaw !== undefined ? starRatingRaw.toFixed(2) : 'Loading...';
    const maxPPRaw = maxPPValues[diffId];
    const maxPP = maxPPRaw !== undefined ? maxPPRaw.toFixed(0) : 'Loading...';
    const drainTime = formatDrainTime(drainTimes[diffId]!);

    const column = Math.floor(index / maxPerColumn);
    const rowIndex = index % maxPerColumn;
    const x = startX + (column * columnWidth);
    const y = 450 + (rowIndex * 25);

    const textColor = isCurrentDifficulty ? COLORS.accent : COLORS.textSecondary;
    const prefix = isCurrentDifficulty ? '► ' : '   ';

    const diffText = `${prefix}${diff.name}: ${noteCount} notes • ${starRating}★ • Max ${maxPP}pp • ${drainTime}`;
    drawText(ctx, diffText, x, y, getFont(14), textColor, 'center');
  });

  // A fixed position, based on the tallest column
  const { summaryY, optionsLabelY, descY, patchNotesLabelY, shareLabelY } =
    exportTabLayout({ difficultyCount: difficulties.length, isEditMode });
  // What you can point at comes from the scene, which the click and hover hit-tests use too
  const scene = currentExportScene({ mapData, isEditMode, isUploading });
  drawText(ctx, `Total: ${difficulties.length} difficulties • ${totalNotes} notes • ${totalTypingSections} typing sections`,
           CANVAS_WIDTH/2, summaryY, getFont(16), COLORS.primary, 'center');

  drawText(ctx, 'Export options:', CANVAS_WIDTH/2, optionsLabelY, getFont(20), COLORS.textSecondary, 'center');

  for (const { id, label, caption } of EXPORT_BUTTONS) {
    const { rect } = nodeById(scene, id)!;
    drawRectButton(ctx, label, rect, false, hoveredElement === id);
    drawText(ctx, caption, rect.x + rect.width / 2, descY, getFont(12), COLORS.textMuted, 'center');
  }

  if (isEditMode) {
    drawText(ctx, 'Patch notes:', CANVAS_WIDTH/2, patchNotesLabelY, getFont(16), COLORS.textSecondary, 'center');
    const patchNotesInput = nodeById(scene, 'patchNotes')!.rect;
    // Edited in an HTML input (useHtmlInputDialog), so it always shows the saved value
    drawInput(ctx, mapData.metadata.patchNotes || '', 'Describe what changed in this version',
              patchNotesInput.x, patchNotesInput.y, patchNotesInput.width, patchNotesInput.height);
  }

  drawText(ctx, 'Share online:', CANVAS_WIDTH/2, shareLabelY, getFont(20), COLORS.textSecondary, 'center');

  const uploadHovered = hoveredElement === 'upload-online';
  // Drawn from the scene's rect, the same one clicks use
  const { x, y, width, height } = nodeById(scene, 'upload-online')!.rect;
  const centreX = x + width / 2;
  const centreY = y + height / 2;

  const canUpload = canUploadNow();

  const uploadButtonText = isEditMode ? 'Reupload map' : 'Upload to community';

  if (canUpload) {
    if (uploadProgress || isUploading) {
      ctx.fillStyle = COLORS.secondary;
      ctx.fillRect(x, y, width, height);

      if (uploadProgress) {
        ctx.fillStyle = COLORS.primary + '40';
        const progressWidth = (width - 4) * (uploadProgress.progress! / 100);
        ctx.fillRect(x + 2, y + 2, progressWidth, height - 4);

        drawText(ctx, `${uploadProgress.progress}%`, centreX, centreY, getFont(16), COLORS.text, 'center');
      } else {
        const uploadingText = isEditMode ? 'Reuploading...' : 'Uploading...';
        drawText(ctx, uploadingText, centreX, centreY, getFont(16), COLORS.textMuted, 'center');
      }
    } else {
      drawButton(ctx, uploadButtonText, x, y, width, height, false, uploadHovered);
    }
  } else {
    ctx.fillStyle = COLORS.secondary;
    ctx.fillRect(x, y, width, height);

    drawText(ctx, offlineDetector.isOffline() ? 'Offline - cannot upload' : 'Login to upload', centreX, centreY, getFont(16), COLORS.textMuted, 'center');
  }
};