// The vertical flow of the Export tab, and its scene: what the renderer draws
// and what both click and hover hit-test

import { CANVAS_WIDTH } from '../../../../constants/uiConstants';
import type { Rect } from '../../../../constants/ui/editorElements';
import type { SceneNode } from '../scene';

interface ExportTabLayout {
  summaryY: number;
  optionsLabelY: number;
  buttonY: number;
  descY: number;
  exportJSON: Rect;
  exportAllJSON: Rect;
  exportRTM: Rect;
  patchNotesLabelY: number;
  patchNotesInput: Rect;
  shareLabelY: number;
  uploadButton: Rect;
}

interface ExportButton {
  id: string;
  rect: 'exportJSON' | 'exportAllJSON' | 'exportRTM';
  label: string;
  caption: string;
}

// label/caption: an export button's text
export interface ExportSceneNode extends SceneNode {
  label?: string;
  caption?: string;
}

export const MAX_DIFFICULTIES_PER_COLUMN = 6;

export function exportTabLayout({ difficultyCount, isEditMode = false }: { difficultyCount: number; isEditMode?: boolean }): ExportTabLayout {
  const rowsUsed = Math.min(difficultyCount, MAX_DIFFICULTIES_PER_COLUMN);
  const summaryY = 450 + rowsUsed * 25 + 30;
  const buttonY = summaryY + 80;
  const descY = buttonY + 65;

  // Edit mode puts the patch-notes field above the share button
  const patchNotesOffset = isEditMode ? 75 : 0;
  const uploadWidth = 220;

  return {
    summaryY,
    optionsLabelY: summaryY + 50,
    buttonY,
    descY,
    exportJSON: { x: CANVAS_WIDTH / 2 - 300, y: buttonY, width: 180, height: 50 },
    exportAllJSON: { x: CANVAS_WIDTH / 2 - 90, y: buttonY, width: 180, height: 50 },
    exportRTM: { x: CANVAS_WIDTH / 2 + 120, y: buttonY, width: 180, height: 50 },
    patchNotesLabelY: descY + 45,
    patchNotesInput: { x: CANVAS_WIDTH / 2 - 200, y: descY + 65, width: 400, height: 40 },
    shareLabelY: descY + 80 + patchNotesOffset,
    uploadButton: {
      x: CANVAS_WIDTH / 2 - uploadWidth / 2,
      y: descY + 110 + patchNotesOffset,
      width: uploadWidth,
      height: 50
    }
  };
}

export const EXPORT_BUTTONS: readonly ExportButton[] = [
  { id: 'export-json', rect: 'exportJSON', label: 'Current difficulty', caption: 'JSON: current only' },
  { id: 'export-all-json', rect: 'exportAllJSON', label: 'All difficulties', caption: 'JSON: all difficulties' },
  { id: 'export-rtm', rect: 'exportRTM', label: 'Complete RTM package', caption: 'RTM: complete package' },
];

// `canUpload` means signed in and online; Upload can't be clicked while one is running
export function exportTabScene({ difficultyCount, isEditMode = false, canUpload = false, isUploading = false }: {
  difficultyCount: number; isEditMode?: boolean; canUpload?: boolean; isUploading?: boolean;
}): ExportSceneNode[] {
  const layout = exportTabLayout({ difficultyCount, isEditMode });
  return [
    { id: 'patchNotes', rect: layout.patchNotesInput, enabled: isEditMode },
    ...EXPORT_BUTTONS.map(button => ({ ...button, rect: layout[button.rect], enabled: true })),
    { id: 'upload-online', rect: layout.uploadButton, enabled: canUpload && !isUploading },
  ];
}
