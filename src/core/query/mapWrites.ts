// The cache keys for the map page and browse lists, and the edits a write makes to them directly
// This is kept apart from the queries, so the API client can import it without a circular import
import { queryClient } from './queryClient';
import { keys } from './keys';
import type { Query } from '@tanstack/react-query';
import type { QueryId } from './keys';
import type { FollowersCursor } from './profile';
import type { BrowseCard, BrowseFilters, BrowsePage, BrowsePageParam } from './browseRequest';

// A browse list the way useInfiniteQuery caches it
interface BrowseListData {
  pages: BrowsePage[];
  pageParams: (BrowsePageParam | null)[];
}

// A comment row: GET /getComments/:mapsetId (functions/src/repos/social.ts commentsPage)
export interface MapComment {
  id: string;
  mapId: string;
  uid: string;
  username: string;
  profilePictureUrl: string | null;
  comment: string;
  likes: number;
  liked: boolean;
  createdAt: string | null;
}

// The server's row for one map (mapInfoQuery), typed where a field is written here or merged by the page
export interface MapInfoRow {
  playCount?: number;
  backgroundImageUrl?: string | null;
  // ISO timestamps
  uploadedAt?: string | null;
  rankedDate?: string | null;
  difficulties?: { name: string; playCount?: number; [field: string]: unknown }[];
  [field: string]: unknown;
}

export const infoKey = (mapsetId: QueryId) => [...keys.map(mapsetId), 'info'] as const;
export const commentsKey = (mapsetId: QueryId) => [...keys.map(mapsetId), 'comments'] as const;
export const favoritersKey = (mapsetId: QueryId, cursor: FollowersCursor | null = null) =>
  [...keys.map(mapsetId), 'favorites', cursor] as const;
// Followed by the list's filters object
export const browseKey = () => [...keys.maps(), 'browse'] as const;

// A browse list's filters, taken from its key
export const filtersOf = (q: Query): Partial<BrowseFilters> => (q.queryKey[2] ?? {}) as Partial<BrowseFilters>;

// Applies fn (null drops the map) to every cached browse list, or those `which(filters)` picks
export function updateBrowseLists(fn: (map: BrowseCard) => BrowseCard | null,
  which: (filters: Partial<BrowseFilters>) => boolean = () => true) {
  queryClient.setQueriesData<BrowseListData>(
    { queryKey: browseKey(), predicate: (q) => which(filtersOf(q)) },
    (data) => data && {
      ...data,
      pages: data.pages.map(page => ({ ...page, maps: page.maps.map(fn).filter(Boolean) as BrowseCard[] })),
    },
  );
}

// A deleted map leaves every list right away, instead of showing until the refetch
export function removeFromBrowseLists(mapsetId: string) {
  updateBrowseLists(b => (b.mapsetId === mapsetId ? null : b));
}

// Edits one map's cached comments
// It first stops any refetch in progress, so an old list can't land on top of the change
// Pass cancel: false when the refetch is the write's own
export async function updateComments(mapsetId: QueryId, fn: (comments: MapComment[]) => MapComment[],
  { cancel = true }: { cancel?: boolean } = {}) {
  if (cancel) await queryClient.cancelQueries({ queryKey: commentsKey(mapsetId) });
  queryClient.setQueryData<MapComment[]>(commentsKey(mapsetId), (list) => (list ? fn(list) : list));
}

// A submitted play counts on the map's page before we ask the server again
export function bumpInfoPlayCount(mapsetId: QueryId, difficultyName: string) {
  queryClient.setQueryData<MapInfoRow | null>(infoKey(mapsetId), (row) => row && {
    ...row,
    playCount: (row.playCount || 0) + 1,
    difficulties: row.difficulties?.map(d => (d.name === difficultyName
      ? { ...d, playCount: (d.playCount || 0) + 1 } : d)),
  });
}
