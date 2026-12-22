import { useCallback, useRef } from 'react';
import { downloadRTMFile, downloadDifficultyJSON, downloadAllDifficultiesJSON } from "../../core/systems/maps/exportUtils";
import { submitMap } from "../../core/systems/maps/mapSubmission";
import { authSession } from '../../core/services/auth';
import { offlineDetector } from "../../core/services/offlineDetector";
import * as mapUploadHelpers from "../../core/systems/editor/export/mapUploadHelpers";
import type { EditorMapData } from "../../core/systems/editor/editorDocument";
import type { NavigateTo } from '../navigation/useNavigation';
import type { ExportHandlers } from "../../core/systems/editor/export/exportClickHandler";
import type { UploadProgress } from "../../core/systems/editor/export/mapUploadHelpers";
import type { ExportResult } from "../../core/systems/maps/exportUtils";
import type { TimingPoint } from "../../types/notes";

interface ExportHandlersOptions {
  mapData: EditorMapData;
  timingPoints: TimingPoint[] | null | undefined;
  isUploading: boolean;
  setIsUploading: (uploading: boolean) => void;
  setUploadProgress: (progress: UploadProgress) => void;
  onNavigate: NavigateTo | null | undefined;
  setUploadedSuccessfully: (uploaded: boolean) => void;
  isEditMode: boolean;
  editMapsetId: string | null;
}

// Runs an export function and shows an alert if it fails (either a sync result or a thrown error)
const runExport = async (fn: () => ExportResult | Promise<ExportResult>, label = 'Export') => {
  try {
    const result = await fn();
    if (!result.success) {
      console.error(result.error);
      alert(`${label} failed: ${result.error}`);
    }
  } catch (error) {
    console.error(error);
    alert(`${label} failed: ${(error as Error).message}`);
  }
};

export const useExportHandlers = ({
  mapData, timingPoints, isUploading, setIsUploading, setUploadProgress, onNavigate,
  setUploadedSuccessfully, isEditMode, editMapsetId
}: ExportHandlersOptions): ExportHandlers => {
  const uploadingRef = useRef(false);

  const exportCurrentDifficulty = useCallback(async () => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty]!;
    await runExport(() => downloadDifficultyJSON(
      currentDifficulty,
      mapData.metadata,
      currentDifficulty.id,
      mapData.mapsetId
    ));
  }, [mapData]);

  const exportAllDifficulties = useCallback(async () => {
    await runExport(() => downloadAllDifficultiesJSON(mapData));
  }, [mapData]);

  const exportCompletePackage = useCallback(async () => {
    const exportData = {
      ...mapData,
      timingPoints: timingPoints && timingPoints.length > 0 ? timingPoints : undefined
    };
    await runExport(() => downloadRTMFile(exportData, mapData.mapsetId), 'RTM export');
  }, [mapData, timingPoints]);

  const uploadMapOnline = useCallback(async () => {
    const validation = mapUploadHelpers.validateMapUpload(
      uploadingRef, isUploading, offlineDetector, authSession, mapData
    );

    if (!validation.valid) {
      if (!validation.silent && validation.message) {
        alert(validation.message);
      }
      return;
    }

    try {
      uploadingRef.current = true;
      setIsUploading(true);

      const progressCallback = (progress: number, message: string) => {
        setUploadProgress({ progress, message });
      };

      const uploadData = mapUploadHelpers.prepareUploadData(mapData, timingPoints);

      const updateMapsetId = isEditMode ? editMapsetId : null;

      const result = await submitMap(
        uploadData, progressCallback, updateMapsetId
      );

      if (result.success) {
        mapUploadHelpers.handleUploadSuccess(
          // Uploading only ever navigates to browse
          onNavigate, setUploadProgress, uploadingRef, setIsUploading, setUploadedSuccessfully
        );
      } else {
        mapUploadHelpers.handleUploadFailure(
          setUploadProgress, uploadingRef, setIsUploading
        );
      }
    } catch (error) {
      mapUploadHelpers.handleUploadError(
        error, setUploadProgress, uploadingRef, setIsUploading
      );
    }
  }, [mapData, timingPoints, isUploading, onNavigate, setUploadProgress, setIsUploading, setUploadedSuccessfully, isEditMode, editMapsetId]);

  return {
    exportCurrentDifficulty, exportAllDifficulties, exportCompletePackage, uploadMapOnline
  };
};
