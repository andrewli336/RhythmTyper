// The room's map when it isn't in the local library: its API row, and downloading it
import { useState, useEffect, useCallback } from 'react';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { queryClient } from '../../core/query/queryClient';
import { mapInfoQuery } from '../../core/query/mapInfo';
import { downloadManager } from '../../core/systems/maps/downloadManager';
import { onOurCdn } from '../../lib/utils/trustedUrls';
import type { Room } from '../../core/services/multiplayer/roomData';
import type { MapInfoRow } from '../../core/query/mapWrites';
import type { DownloadMetadata } from '../../core/systems/maps/mapLoader';

interface UseRoomMapResult {
  apiMap: MapInfoRow | null;
  downloadProgress: number | null;
  // Where the room's map can be downloaded from, or null while that isn't known
  downloadUrl: string | null;
  handleDownloadMap: () => Promise<void>;
}

export function useRoomMap(room: Room | null): UseRoomMapResult {
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [apiMap, setApiMap] = useState<MapInfoRow | null>(null);

  useEffect(() => {
    const mapsetId = room?.map?.mapsetId;
    if (!mapsetId) { setApiMap(null); return; }
    if (mapLoader.getMap(mapsetId)) { setApiMap(null); return; }
    let cancelled = false;
    // The last map's row would otherwise stay, and its download URL with it
    setApiMap(null);
    queryClient.fetchQuery(mapInfoQuery(mapsetId)).then(row => {
      if (cancelled) return;
      // A copy, because the row belongs to the cache
      const found = row && (row.backgroundImageUrl && !row.backgroundFiles
        ? { ...row, backgroundFiles: [{ url: row.backgroundImageUrl }] }
        : row);
      setApiMap(found || null);
    }).catch(error => console.error(error));
    return () => { cancelled = true; };
  }, [room?.map?.mapsetId]);

  // The host writes the room's map, so we only trust its URL if it's on our CDN
  const roomUrl = room?.map?.rtmUrl;
  const downloadUrl = (apiMap?.rtmUrl as string | undefined) || (onOurCdn(roomUrl) ? roomUrl! : null);

  const handleDownloadMap = useCallback(async () => {
    const mapsetId = room?.map?.mapsetId;
    const rtmUrl = downloadUrl;
    if (!mapsetId || !rtmUrl || downloadProgress !== null) return;
    setDownloadProgress(0);
    const unsub = downloadManager.subscribe(mapsetId, (progress) => {
      if (progress === undefined) {
        setDownloadProgress(null);
      } else {
        setDownloadProgress(progress);
      }
    });
    try {
      await downloadManager.downloadMap(mapsetId, rtmUrl, (apiMap ?? undefined) as DownloadMetadata | undefined);
    } catch {
      setDownloadProgress(null);
    }
    unsub();
  }, [room?.map, apiMap, downloadUrl, downloadProgress]);

  return { apiMap, downloadUrl, downloadProgress, handleDownloadMap };
}
