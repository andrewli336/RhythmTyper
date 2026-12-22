// Opens an existing map when you navigate to the editor in edit mode
import { useEffect, useRef } from 'react';
import type JSZip from 'jszip';
import type { SessionUser } from '../../core/services/auth';
import type { NavigationParams } from '../../core/navigation/navigationStack';
import type { EditorAudioState, EditorMapData, StateSetter } from '../../core/systems/editor/editorDocument';
import type { SetupMode } from '../../core/systems/editor/setup/setupTabLayout';

// What the editor gets opened with to edit an existing map
interface EditorNavigationData extends NavigationParams {
  editMode?: boolean;
  fromStorage?: boolean;
  rtmUrl?: string;
  diffId?: string;
  difficultyName?: string;
}

interface EditModeInitOptions {
  navigationData: EditorNavigationData | null | undefined;
  user: SessionUser | null | undefined;
  setMapDataRaw: StateSetter<EditorMapData>;
  setAudioState: StateSetter<EditorAudioState>;
  setIsEditMode: (editMode: boolean) => void;
  setEditMapsetId: (mapsetId: string | null) => void;
  setSetupMode: (mode: SetupMode) => void;
}

export function useEditModeInit({
  navigationData, user,
  setMapDataRaw, setAudioState,
  setIsEditMode, setEditMapsetId, setSetupMode,
}: EditModeInitOptions) {
  const editModeInitialized = useRef(false);
  useEffect(() => {
    const source = navigationData?.fromStorage ? 'storage' : navigationData?.rtmUrl ? 'url' : null;
    if (navigationData?.editMode && source && !editModeInitialized.current) {
      editModeInitialized.current = true;

      const initEditMode = async () => {
        try {
          // From local storage (song select) it comes as an open archive, and from the CDN
          // (the map page) it comes as a file
          let rtm: JSZip | ArrayBuffer | null;
          if (source === 'storage') {
            const { getMapArchiveFromStorage } = await import('../../core/systems/maps/mapDownload');
            rtm = await getMapArchiveFromStorage(navigationData.mapsetId!);
            if (!rtm) throw new Error('RTM file not found in local storage');
          } else {
            const response = await fetch(navigationData.rtmUrl!);
            if (!response.ok) {
              throw new Error('Failed to fetch RTM file');
            }
            rtm = await response.arrayBuffer();
          }

          const { handleRtmUpload } = await import('../../core/systems/maps/fileUploadHandlers');
          await handleRtmUpload(rtm, {
            // The raw setter, because this replaces the whole document before there's any history
            setMapData: setMapDataRaw,
            setAudioState,
            user,
            overrideMapsetId: navigationData.mapsetId,  // Keep the original mapsetId so updates go to the same map
            // Song select knows the .rtm diffId, but the map page only knows the name
            // (server ids are a different id space)
            initialDifficulty: { diffId: navigationData.diffId, name: navigationData.difficultyName }
          });

          setIsEditMode(true);
          setEditMapsetId(navigationData.mapsetId!);
          setSetupMode('editor');
        } catch (error) {
          console.error(error);
          alert('Failed to load map for editing: ' + (error as Error).message);
        }
      };

      void initEditMode();
    }
  }, [navigationData, setIsEditMode, setEditMapsetId, setSetupMode, setMapDataRaw, setAudioState, user]);
}
