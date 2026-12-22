import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { mapLoader } from "../../core/systems/maps/mapLoader";
import { downloadManager } from "../../core/systems/maps/downloadManager";
import { offlineDetector } from "../../core/services/offlineDetector";
import { mapInfoQuery } from "../../core/query/mapInfo";
import { userFavoritesQuery } from "../../core/query/social";
import { useOverlay } from "./useOverlay";
import type { Dispatch, SetStateAction } from 'react';
import type { MapInfoRow } from '../../core/query/mapWrites';
import type { MapStatus } from '../../../shared/mapStatus';
import type { DateInput } from '../../lib/utils/ui/dateFormat';
import type { SetOverlay } from './useOverlay';

interface MapPageDifficulty {
  name: string;
  starRating?: number | null;
  overallDifficulty?: number | null;
  tapCount?: number | null;
  noteCount?: number | null;
  catchCount?: number | null;
  length?: number | null;
}

interface VersionEntry {
  version: number | string;
  patchNotes?: string | null;
  timestamp: DateInput;
}

interface Nomination {
  nominatorUsername: string;
  nominatedAt: DateInput;
}

// The info page's map, from a browse card, song select or a deep link, with the server's
// row laid on top
// Only the fields read here are typed, and the rest pass through
export interface MapInfoMap {
  mapsetId?: string;
  id?: string;
  songName?: string;
  artistName?: string;
  mapper?: string;
  mapperId?: string;
  status?: MapStatus;
  version?: number;
  rtmUrl?: string;
  isLocal?: boolean;
  isOnline?: boolean;
  favoriteCount?: number;
  audioPreviewUrl?: string | null;
  previewTime?: number | null;
  backgroundImageUrl?: string | null;
  backgroundFiles?: { url: string }[];
  hasVideo?: boolean;
  language?: string | null;
  explicit?: boolean;
  description?: string | null;
  tags?: unknown;
  playCount?: number | null;
  uploadedAt?: DateInput;
  rankedDate?: DateInput;
  lovedDate?: DateInput;
  difficulties?: MapPageDifficulty[];
  versionHistory?: VersionEntry[];
  nominations?: Nomination[];
  [field: string]: unknown;
}

// What the page is opened with: the map, or navigation params that hold it
export type MapInfoInput = (MapInfoMap & { map?: MapInfoMap | null }) | null | undefined;

interface UseMapInfoDataResult {
  map: MapInfoMap | null | undefined;
  patchMap: (fields: Partial<MapInfoMap>) => void;
  isDownloaded: boolean;
  setIsDownloaded: Dispatch<SetStateAction<boolean>>;
  isFavorited: boolean;
  setIsFavorited: SetOverlay<boolean>;
  downloadProgress: number | null;
}

// Lays a server copy over the one on screen, keeping any local properties it doesn't have
const mergeServerMap = (prev: MapInfoMap, data: MapInfoRow): MapInfoMap => ({
  ...prev,
  ...data,
  backgroundFiles: data.backgroundImageUrl ? [{ url: data.backgroundImageUrl }] : prev.backgroundFiles,
  uploadedAt: data.uploadedAt || prev.uploadedAt,
  rankedDate: data.rankedDate || prev.rankedDate
});

export const useMapInfoData = (mapData: MapInfoInput, user: { uid: string } | null | undefined): UseMapInfoDataResult => {
  const [base, setBase] = useState(mapData?.map || mapData);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const mapsetId = base?.mapsetId;

  // Pick up data that arrives after mount
  // Opening a /map/:id link directly renders before App's fetch finishes, and the useState
  // initializer only runs once
  useEffect(() => {
    const incoming = mapData?.map || mapData;
    if (incoming?.mapsetId && incoming.mapsetId !== mapsetId) {
      setBase(incoming);
    }
  }, [mapData, mapsetId]);

  // A complete local copy is shown as is, and anything online or partial is filled from the server
  const needsServer = Boolean(base && (base.isOnline || !base.difficulties || !base.backgroundImageUrl));
  const info = useQuery({ ...mapInfoQuery(mapsetId), enabled: Boolean(mapsetId) && needsServer });

  const favoritesQuery = userFavoritesQuery(user?.uid);
  const favorites = useQuery({
    ...favoritesQuery,
    enabled: favoritesQuery.enabled && Boolean(mapsetId) && !offlineDetector.isOffline(),
  });

  // The status and favourite count shown before the server confirms, and the favourited flag
  const [mapPatch, setMapPatch] = useOverlay<Partial<MapInfoMap>>(info.dataUpdatedAt, mapsetId);
  const [favoritedPatch, setFavoritedPatch] = useOverlay<boolean>(favorites.dataUpdatedAt, mapsetId);

  const map = useMemo(() => {
    if (!base) return base;
    const merged = info.data ? mergeServerMap(base, info.data) : base;
    return mapPatch ? { ...merged, ...mapPatch } : merged;
  }, [base, info.data, mapPatch]);

  const serverFavorited = Boolean(favorites.data?.favorites?.some(fav => fav.mapsetId === mapsetId));
  const isFavorited = favoritedPatch ?? serverFavorited;

  useEffect(() => {
    if (!mapsetId) return;
    setIsDownloaded(mapLoader.hasMap(mapsetId));
    if (downloadManager.isDownloading(mapsetId)) {
      setDownloadProgress(downloadManager.getProgress(mapsetId)!);
    }
  }, [mapsetId]);

  useEffect(() => {
    if (!mapsetId) return;

    const unsubscribe = downloadManager.subscribe(mapsetId, (progress) => {
      if (progress === undefined) {
        setDownloadProgress(null);
        setIsDownloaded(mapLoader.hasMap(mapsetId));
      } else {
        setDownloadProgress(progress);
      }
    });

    return () => unsubscribe();
  }, [mapsetId]);

  return {
    map,
    // Fields laid over the map until its row is fetched again
    patchMap: (fields: Partial<MapInfoMap>) => setMapPatch(prev => ({ ...prev, ...fields })),
    isDownloaded,
    setIsDownloaded,
    isFavorited,
    // true/false until the player's favourites are fetched again, and null clears it
    setIsFavorited: setFavoritedPatch,
    downloadProgress,
  };
};
