// What the browse screen sends and how a page comes back
// The filters object is also the cache key, so every filter we send is part of the key

// A map as /getMaps lists it (the cards read more than what's named here)
export interface OnlineMap {
  mapsetId: string;
  backgroundImageUrl?: string | null;
  mapper?: string | null;
  [field: string]: unknown;
}

// A browse card: the API's row, shaped like a library map
export interface BrowseCard extends OnlineMap {
  id: string;
  backgroundFiles: { url: string }[];
  isOnline: true;
  isDownloaded: boolean;
  mapper: string;
}

// The first page's recommended star range, which later pages send back
export interface RecommendedRange {
  min: number;
  max: number;
}

// The browse screen's one filters object, which is also its query key
export interface BrowseFilters {
  status: string;
  sortBy: string;
  showExplicit: boolean;
  language: string;
  search?: string;
  keys?: string;
  unplayedBy?: string | null;
  favoritesOf?: string | null;
  recommendedFor?: string | null;
  recommendedRange?: RecommendedRange | null;
}

type BrowseParams = Record<string, string | number | undefined>;

export interface BrowsePage {
  maps: BrowseCard[];
  nextCursor: string | null;
  hasMore: boolean;
  recommendedRange: RecommendedRange | null;
}

export interface BrowsePageParam {
  cursor: string;
  recommendedRange: RecommendedRange | null | undefined;
}

// `isDownloaded` is passed in so this module doesn't need IndexedDB
export const formatOnlineMaps = (maps: readonly OnlineMap[] | null | undefined,
  isDownloaded: (mapsetId: string) => Promise<boolean>): Promise<BrowseCard[]> => Promise.all(
  (maps || []).map(async (map): Promise<BrowseCard> => ({
    ...map,
    id: map.mapsetId,
    backgroundFiles: map.backgroundImageUrl ? [{ url: map.backgroundImageUrl }] : [],
    isOnline: true,
    isDownloaded: await isDownloaded(map.mapsetId),
    mapper: map.mapper || 'Unknown Mapper'
  }))
);

export const browseParams = (filters: BrowseFilters, extra: BrowseParams = {}): BrowseParams => {
  const params: BrowseParams = {
    limit: 12,
    status: filters.status,
    sortBy: filters.sortBy,
    showExplicit: String(filters.showExplicit),
    language: filters.language,
    ...extra,
  };
  if (filters.search) params.search = filters.search;
  // Mapsets with a difficulty in this key mode (30/31/40/41)
  if (filters.keys && filters.keys !== 'all') params.keys = filters.keys;
  // Mapsets with a difficulty this player doesn't have a score on
  if (filters.unplayedBy) params.unplayedBy = filters.unplayedBy;
  // Only this player's favorites
  if (filters.favoritesOf) params.favoritesOf = filters.favoritesOf;
  // 'guest' means no player
  // Later pages send back the first page's star range, so the server doesn't work it out again
  if (filters.recommendedFor) {
    params.recommendedFor = filters.recommendedFor;
    if (filters.recommendedRange) {
      params.recommendedMin = String(filters.recommendedRange.min);
      params.recommendedMax = String(filters.recommendedRange.max);
    }
  }
  return params;
};

// The page after `last` (its cursor plus the first page's range), or undefined at the end
export const nextBrowsePage = (last: Partial<BrowsePage> | null | undefined): BrowsePageParam | undefined => (last?.hasMore && last.nextCursor
  ? { cursor: last.nextCursor, recommendedRange: last.recommendedRange }
  : undefined);
