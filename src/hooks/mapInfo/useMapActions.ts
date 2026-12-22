import { useState } from 'react';
import { downloadManager } from "../../core/systems/maps/downloadManager";
import { mapLoader } from "../../core/systems/maps/mapLoader";
import { offlineDetector } from "../../core/services/offlineDetector";
import api from "../../core/services/api";
import { STATUS_ACTIONS } from "./statusActions";
import type { Dispatch, SetStateAction } from 'react';
import type { DownloadMetadata } from '../../core/systems/maps/mapLoader';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';
import type { StatusActionKey } from './statusActions';
import type { MapInfoMap } from './useMapInfoData';

// A STATUS_ACTIONS key, 'delete', or null
export type MapInfoDialog = StatusActionKey | 'delete' | null;

interface UseMapActionsOptions {
  map: MapInfoMap;
  patchMap: (fields: Partial<MapInfoMap>) => void;
  isDownloaded: boolean;
  setIsDownloaded: (downloaded: boolean) => void;
  isFavorited: boolean;
  setIsFavorited: (favorited: boolean | null) => void;
  user: { uid: string } | null | undefined;
  isAdmin: boolean;
  onNavigate: (screen: Screen, params?: NavigationParams | null) => void;
  onMapDownloaded?: () => void;
  stopPreview: () => void;
  leaderboardDifficulty: string | null;
}

interface UseMapActionsResult {
  openDialog: MapInfoDialog;
  setOpenDialog: Dispatch<SetStateAction<MapInfoDialog>>;
  closeDialog: () => void;
  isDeleting: boolean;
  handlePlay: () => void;
  changeStatus: (actionKey: StatusActionKey) => Promise<void>;
  handleDelete: () => Promise<void>;
  handleEdit: () => void;
  toggleFavorite: () => Promise<void>;
}

export const useMapActions = ({
  map, patchMap, isDownloaded, setIsDownloaded, isFavorited, setIsFavorited, user,
  isAdmin, onNavigate, onMapDownloaded, stopPreview, leaderboardDifficulty
}: UseMapActionsOptions): UseMapActionsResult => {
  const [openDialog, setOpenDialog] = useState<MapInfoDialog>(null);
  const closeDialog = () => setOpenDialog(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDownload = async () => {
    if (!map.rtmUrl) {
      alert('This map does not have a download URL.');
      return;
    }

    try {
      const result = await downloadManager.downloadMap(
        map.mapsetId!,
        map.rtmUrl,
        map as DownloadMetadata
      );

      if (result.success) {
        setIsDownloaded(true);
        onMapDownloaded?.();
      }
    } catch (error) {
      alert(`Failed to download map: ${(error as Error).message}`);
    }
  };

  const handlePlay = () => {
    stopPreview();
    if (isDownloaded || map.isLocal) {
      onNavigate('mapSelection', { selectedMapId: map.mapsetId || map.id, fromScreen: 'mapInfo' });
    } else {
      void handleDownload();
    }
  };

  // Runs an admin status change and updates IndexedDB and this page
  // The API call refreshes the map's queries and the browse lists itself
  const changeStatus = async (actionKey: StatusActionKey) => {
    if (!isAdmin || !user) return;
    const action = STATUS_ACTIONS[actionKey];

    if (offlineDetector.isOffline()) {
      alert(action.offlineMessage);
      return;
    }

    try {
      await api.changeMapStatus(action.endpoint, map.mapsetId!);

      alert(action.successMessage);

      await mapLoader.updateMapStatus(map.mapsetId!, action.status, new Date().toISOString());

      patchMap({ status: action.status, [action.dateField]: new Date().toISOString() });
      closeDialog();
    } catch {
      alert(action.failureMessage);
    }
  };

  const handleDelete = async () => {
    if (!user || isDeleting) return;

    const isCreator = map.mapperId === user.uid;
    if (!isAdmin && !isCreator) return;

    setIsDeleting(true);
    try {
      await api.deleteMap(map.mapsetId!);

      closeDialog();

      // api.deleteMap already took it out of the browse lists and invalidated them
      onNavigate('browse');
    } catch (error) {
      alert(`Failed to delete map: ${(error as Error).message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleFavorite = async () => {
    if (!user?.uid) {
      alert('Please log in to favorite maps');
      return;
    }

    // Shown until the toggle's refetch of the map's row and the player's favourites
    // brings the real value back
    const wasAlreadyFavorited = isFavorited;
    const previousCount = map.favoriteCount || 0;
    setIsFavorited(!wasAlreadyFavorited);
    patchMap({
      favoriteCount: wasAlreadyFavorited ? Math.max(0, previousCount - 1) : previousCount + 1
    });

    try {
      await api.toggleFavorite(map.mapsetId!);
    } catch (error) {
      console.error(error);

      setIsFavorited(wasAlreadyFavorited);
      patchMap({ favoriteCount: previousCount });

      alert('Failed to update favorite status');
    }
  };

  const handleEdit = () => {
    if (!map.rtmUrl) {
      alert('This map cannot be edited - no RTM file available.');
      return;
    }

    stopPreview();

    // The editor fetches the RTM itself from the URL
    onNavigate('editor', {
      editMode: true,
      mapsetId: map.mapsetId,
      rtmUrl: map.rtmUrl,
      // The server only knows the difficulty by its name
      difficultyName: leaderboardDifficulty || null,
    });
  };

  return {
    openDialog, setOpenDialog, closeDialog, isDeleting, handlePlay, changeStatus,
    handleDelete, handleEdit, toggleFavorite
  };
};
