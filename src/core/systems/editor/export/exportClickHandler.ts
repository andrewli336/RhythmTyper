// The Export tab's buttons
// They never use up the click, so handleClick still goes on to the global controls
import { authSession } from '../../../services/auth';
import { offlineDetector } from '../../../services/offlineDetector';
import { exportTabScene } from './exportTabLayout';
import { hitTest } from '../scene';
import type { Point } from '../../../../constants/ui/editorElements';
import type { EditorMapData } from '../editorDocument';
import type { ExportSceneNode } from './exportTabLayout';

// useExportHandlers
export interface ExportHandlers {
  exportCurrentDifficulty: () => unknown;
  exportAllDifficulties: () => unknown;
  exportCompletePackage: () => unknown;
  uploadMapOnline: () => unknown;
}

export interface ExportClickContext {
  mapData: EditorMapData;
  isUploading: boolean;
  isEditMode: boolean;
  exportHandlers: ExportHandlers;
  openHtmlInput: (field: string) => void;
}

type ExportAction = (ctx: Pick<ExportClickContext, 'exportHandlers' | 'openHtmlInput'>) => unknown;

export const canUploadNow = (): boolean => authSession.currentUser !== null && !offlineDetector.isOffline();

// The Export tab's scene right now, read by the renderer, this handler and hover
export function currentExportScene({ mapData, isEditMode, isUploading }: Pick<ExportClickContext, 'mapData' | 'isEditMode' | 'isUploading'>): ExportSceneNode[] {
  return exportTabScene({
    difficultyCount: Object.keys(mapData.difficulties).length,
    isEditMode,
    canUpload: canUploadNow(),
    isUploading,
  });
}

const ACTIONS: Record<string, ExportAction> = {
  'export-json': ({ exportHandlers }) => exportHandlers.exportCurrentDifficulty(),
  'export-all-json': ({ exportHandlers }) => exportHandlers.exportAllDifficulties(),
  'export-rtm': ({ exportHandlers }) => exportHandlers.exportCompletePackage(),
  'upload-online': ({ exportHandlers }) => exportHandlers.uploadMapOnline(),
  patchNotes: ({ openHtmlInput }) => openHtmlInput('patchNotes'),
};

export function handleExportClick(coords: Point, { mapData, isUploading, isEditMode, exportHandlers, openHtmlInput }: ExportClickContext): void {
  const hit = hitTest(currentExportScene({ mapData, isEditMode, isUploading }), coords);
  if (hit) ACTIONS[hit.id]({ exportHandlers, openHtmlInput });
}
