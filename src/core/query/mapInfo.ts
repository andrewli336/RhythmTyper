// The map page and browse lists as queries
// They sit under keys.map(mapsetId) and keys.maps(), so a status change, upload or delete
// refreshes them
import api from '../services/api';
import { infoKey, commentsKey, favoritersKey, browseKey } from './mapWrites';
import { profilePictureCache } from './profilePictures';
import { isMapDownloaded } from '../systems/maps/mapDownload';
import { browseParams, formatOnlineMaps, nextBrowsePage } from './browseRequest';
import type { BrowseFilters, BrowsePage, BrowsePageParam, OnlineMap, RecommendedRange } from './browseRequest';
import type { MapComment, MapInfoRow } from './mapWrites';
import type { QueryId } from './keys';
import type { FollowersCursor, FollowersPage } from './profile';

// The server's row for one map (the browse card shape), or null if it doesn't have one
export const mapInfoQuery = (mapsetId: QueryId) => ({
  queryKey: infoKey(mapsetId),
  staleTime: 60_000,
  enabled: Boolean(mapsetId),
  queryFn: async (): Promise<MapInfoRow | null> => {
    const data = await api.get('/getMaps', { limit: 1, mapsetId }) as { maps?: MapInfoRow[] } | null;
    return data?.maps?.[0] ?? null;
  },
});

// Up to 50, newest first, with this viewer's `liked` flags (so resetForViewer clears them)
export const mapCommentsQuery = (mapsetId: QueryId) => ({
  queryKey: commentsKey(mapsetId),
  staleTime: 60_000,
  enabled: Boolean(mapsetId),
  queryFn: async (): Promise<MapComment[]> => {
    const data = await api.get<{ comments?: MapComment[] } | null>(`/getComments/${mapsetId}`, { limit: 50 });
    const comments = data?.comments || [];
    if (comments.length === 0) return comments;

    const userIds = [...new Set(comments.map(c => c.uid).filter(Boolean))];
    try {
      const pictures = await profilePictureCache.batchFetchProfilePictures(userIds);
      // New pictures win over stored ones
      return comments.map(comment => ({
        ...comment,
        profilePictureUrl: pictures[comment.uid] || comment.profilePictureUrl || null,
      }));
    } catch {
      return comments;
    }
  },
});

// One page of who favourited a map, from the previous page's nextCursor (null for the first)
export const mapFavoritersQuery = (mapsetId: QueryId, cursor: FollowersCursor | null = null) => ({
  queryKey: favoritersKey(mapsetId, cursor),
  staleTime: 5 * 60_000,
  queryFn: (): Promise<FollowersPage> => api.get<FollowersPage>(`/getMapFavorites/${mapsetId}`, cursor || {}),
});

// A browse list, 12 maps a page, kept for the whole session since writes refresh it themselves
// A favourites list changes with every toggle, so it's only kept for a few minutes
export const browseQuery = (filters: BrowseFilters) => ({
  queryKey: [...browseKey(), filters] as const,
  staleTime: filters.favoritesOf ? 5 * 60_000 : Infinity,
  gcTime: filters.favoritesOf ? 10 * 60_000 : Infinity,
  initialPageParam: null as BrowsePageParam | null,
  queryFn: async ({ pageParam }: { pageParam: BrowsePageParam | null }): Promise<BrowsePage> => {
    const params = pageParam
      ? browseParams({ ...filters, recommendedRange: pageParam.recommendedRange }, { cursor: pageParam.cursor })
      : browseParams(filters);
    const data = await api.get('/getMaps', params) as {
      maps?: OnlineMap[]; nextCursor?: string | null; hasMore?: boolean; recommendedRange?: RecommendedRange | null;
    } | null;
    return {
      maps: await formatOnlineMaps(data?.maps, isMapDownloaded),
      nextCursor: data?.nextCursor || null,
      hasMore: Boolean(data?.hasMore),
      // Only the first page works it out, and later pages send it back
      recommendedRange: data?.recommendedRange || pageParam?.recommendedRange || null,
    };
  },
  getNextPageParam: nextBrowsePage,
});
