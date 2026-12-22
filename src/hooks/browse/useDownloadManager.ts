import { useState, useRef, useEffect } from 'react';
import { downloadManager } from "../../core/systems/maps/downloadManager";
import { mapLoader } from "../../core/systems/maps/mapLoader";
import type { DownloadMetadata } from "../../core/systems/maps/mapLoader";
import type { LibraryMap } from "../../core/systems/maps/mapParts";

interface DownloadableMap {
  mapsetId: string;
  rtmUrl?: string | null;
}

export type DownloadComplete = (mapsetId: string, map: LibraryMap | null) => void;

export const useDownloadManager = () => {
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const downloadUnsubscribers = useRef(new Map<string, () => void>());

  // Copies a download's progress into state until it ends (progress is undefined)
  const followProgress = (mapsetId: string) => {
    const unsubscribe = downloadManager.subscribe(mapsetId, (progress) => {
      if (progress === undefined) {
        setDownloadProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[mapsetId];
          return newProgress;
        });
        downloadUnsubscribers.current.get(mapsetId)?.();
        downloadUnsubscribers.current.delete(mapsetId);
      } else {
        setDownloadProgress(prev => ({ ...prev, [mapsetId]: progress }));
      }
    });
    downloadUnsubscribers.current.set(mapsetId, unsubscribe);
  };

  const handleDownload = async (map: DownloadableMap, onComplete?: DownloadComplete) => {
    if (!map.rtmUrl) {
      alert('This map does not have a download URL.');
      return;
    }

    if (downloadManager.isDownloading(map.mapsetId)) {
      return;
    }

    try {
      followProgress(map.mapsetId);

      const result = await downloadManager.downloadMap(
        map.mapsetId,
        map.rtmUrl,
        map as DownloadMetadata
      );

      if (result.success) {
        const downloadedMap = mapLoader.getMap(map.mapsetId);
        onComplete?.(map.mapsetId, downloadedMap ?? null);
      } else {
        alert(`Failed to download map: ${(result as { error?: unknown }).error}`);
      }
    } catch (error) {
      alert(`Download failed: ${(error as Error).message}`);
    } finally {
      // A failed download may never report its end
      downloadUnsubscribers.current.get(map.mapsetId)?.();
      downloadUnsubscribers.current.delete(map.mapsetId);
    }
  };

  useEffect(() => {
    const activeDownloads = downloadManager.getActiveDownloads();
    Object.keys(activeDownloads).forEach(followProgress);
    setDownloadProgress(activeDownloads);

    // One Map for the hook's whole life, which handleDownload adds to too
    const unsubscribers = downloadUnsubscribers.current;
    return () => {
      unsubscribers.forEach(unsubscribe => unsubscribe());
      unsubscribers.clear();
    };
  }, []);

  return {
    downloadProgress,
    handleDownload
  };
};
