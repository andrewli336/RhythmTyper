// A player's profile and tabs, all under keys.user(uid) so invalidateUser refreshes them at once
import api from '../services/api';
import { keys } from './keys';
import type { QueryId } from './keys';
import type { RemoteMap } from '../systems/maps/mapLoader';
import type { RecordedModSettings } from '../systems/gameplay/gameplayConfig';

// A play in the API's short field names
// First places, from firstPlaceEntry, send `score` instead of `sc`, plus a tie flag
export interface ProfilePlay {
  sid: string;
  gr?: string;
  bid?: string;
  bt?: string;
  ba?: string;
  diff?: string;
  at?: string | null;
  mods?: string[];
  modSettings?: RecordedModSettings | null;
  sc?: number;
  acc?: number;
  pp: number;
  cb?: number;
  score?: number;
  isTiedFor1st?: boolean;
}

// One entry in a player's recentActivity (functions/src/db/activity.ts): a kind and its own fields
export interface ProfileActivity {
  type?: string;
  mapId?: string;
  mapTitle?: string;
  mapArtist?: string;
  difficultyName?: string;
  mapper?: string;
  timestamp?: string;
}

// GET /v2/profile/:userId (functions/src/routes/profile.ts)
export interface UserProfile {
  userId: string;
  username: string;
  country: string;
  region: string | null;
  totalPP: number;
  accuracy: number;
  playCount: number;
  rankedScore: number;
  playTime: number;
  grades: Record<string, number>;
  recentActivity: ProfileActivity[];
  rankHistory: { date: string; rank: number; pp: number }[];
  topPlays: ProfilePlay[];
  pinnedPlays: ProfilePlay[];
  recentPlays: ProfilePlay[];
  profileDescription: string;
  followerCount: number;
  profilePictureUrl: string | null;
  globalRank: number;
  countryRank: number | null;
  createdAt: string | null;
}

// GET /getMostPlayedMaps/:uid's rows (functions/src/repos/social.ts mostPlayedMaps)
export interface MostPlayedRow {
  mapsetId: string;
  title: string;
  artist: string;
  difficultyName: string;
  backgroundImageUrl: string | null;
  playCount: number;
}

const FIVE_MIN = 5 * 60_000;
const HOUR = 60 * 60_000;

export const userProfileKey = (uid: QueryId) => [...keys.user(uid), 'profile'] as const;

export const userProfileQuery = (uid: QueryId) => ({
  queryKey: userProfileKey(uid),
  staleTime: FIVE_MIN,
  enabled: Boolean(uid),
  queryFn: (): Promise<UserProfile> => api.get<UserProfile>(`/v2/profile/${uid}`),
});

// The overview's #1s, a separate request so the profile can show without them
export const userFirstPlacesQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'firstPlaces'] as const,
  staleTime: FIVE_MIN,
  enabled: Boolean(uid),
  queryFn: async (): Promise<ProfilePlay[]> =>
    (await api.get<{ scores?: ProfilePlay[] } | null>(`/v2/user/${uid}/firstPlaceScores`))?.scores || [],
});

// A page's nextCursor, sent back as query parameters for the next page
export type FollowersCursor = Record<string, string | number>;

// GET /getUserFollowers/:uid and /getMapFavorites/:mapsetId (functions/src/repos/social.ts fetchUserListPage)
export interface FollowersPage {
  users: { uid: string; username: string }[];
  nextCursor: FollowersCursor | null;
}

// One page of followers, from a previous page's nextCursor
export const userFollowersQuery = (uid: QueryId, cursor: FollowersCursor | null = null) => ({
  queryKey: [...keys.user(uid), 'followers', cursor] as const,
  staleTime: FIVE_MIN,
  queryFn: (): Promise<FollowersPage> => api.get<FollowersPage>(`/getUserFollowers/${uid}`, cursor || {}),
});

// The raw rows, which useProfileTabs renames into the cards' compact keys
export const userMostPlayedQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'mostPlayed'] as const,
  staleTime: HOUR,
  enabled: Boolean(uid),
  queryFn: async (): Promise<MostPlayedRow[]> =>
    (await api.get<{ mostPlayed?: MostPlayedRow[] } | null>(`/getMostPlayedMaps/${uid}`, { limit: 50 }))?.mostPlayed || [],
});

export const userMappedQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'mapped'] as const,
  staleTime: FIVE_MIN,
  enabled: Boolean(uid),
  queryFn: async (): Promise<RemoteMap[]> => (await api.get<{ maps?: RemoteMap[] } | null>(`/getMapperMaps/${uid}`))?.maps || [],
});

export const userNominatedQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'nominated'] as const,
  staleTime: FIVE_MIN,
  enabled: Boolean(uid),
  queryFn: async (): Promise<RemoteMap[]> => (await api.get<{ maps?: RemoteMap[] } | null>(`/getNominatedMaps/${uid}`))?.maps || [],
});

export const userChartsQuery = (uid: QueryId, type = 'heatmap') => ({
  queryKey: [...keys.user(uid), 'charts', type] as const,
  staleTime: HOUR,
  enabled: Boolean(uid),
  queryFn: (): Promise<unknown> => api.get(`/v2/stats/${uid}/charts`, { type }),
});

// Whether the viewer follows target, under the viewer's keys since the answer depends on who asks
export const followingKey = (viewerUid: QueryId, targetUid: QueryId) => [...keys.user(viewerUid), 'following', targetUid] as const;

export const followingQuery = (viewerUid: QueryId, targetUid: QueryId) => ({
  queryKey: followingKey(viewerUid, targetUid),
  staleTime: 60_000,
  enabled: Boolean(viewerUid && targetUid && viewerUid !== targetUid),
  queryFn: async (): Promise<boolean> =>
    Boolean((await api.get(`/checkFollowing/${targetUid}`) as { following?: boolean } | null)?.following),
});

// A score's page, not kept under a player, since we only know the player once it loads
// Pinning a score refreshes this itself
export interface ScoreDetail {
  scoreId: string;
  shortId?: string;
  userId?: string;
  username?: string;
  mapId?: string;
  mapTitle?: string;
  mapArtist?: string;
  difficultyName?: string;
  grade?: string;
  score?: number;
  accuracy?: number;
  pp: number | null;
  maxCombo?: number;
  mods?: string[] | null;
  modSettings?: RecordedModSettings | null;
  judgments?: { perfect?: number; good?: number; ok?: number; miss?: number; caught?: number | null; catch_miss?: number | null };
  // An ISO string (null if the row has no time)
  playedAt?: string | null;
  hasReplay?: boolean;
  isPinned?: boolean;
}

export const scoreKey = (scoreId: QueryId) => ['score', scoreId] as const;

export const scoreQuery = (scoreId: QueryId) => ({
  queryKey: scoreKey(scoreId),
  staleTime: 60_000,
  enabled: Boolean(scoreId),
  queryFn: (): Promise<ScoreDetail> => api.get<ScoreDetail>(`/v2/score/${scoreId}`),
});

// A profile card's short id → the score's id, where a 404 throws so it isn't cached
export const scoreIdByShortIdQuery = (shortId: string, userId: QueryId) => ({
  queryKey: ['score', 'byShortId', shortId, userId] as const,
  staleTime: 60_000,
  queryFn: async (): Promise<string | null> =>
    (await api.get(`/v2/score/by-short-id/${shortId}`, { userId }) as { scoreId?: string } | null)?.scoreId || null,
});

// Whether a player is an admin, under the player so a new viewer starts from nothing
export const adminQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'admin'] as const,
  staleTime: FIVE_MIN,
  enabled: Boolean(uid),
  queryFn: (): Promise<{ isAdmin: boolean }> => api.get<{ isAdmin: boolean }>(`/checkAdmin/${uid}`),
});

// A row of GET /v2/users/search (functions/src/routes/users.ts)
export interface UserSearchResult {
  userId: string;
  username: string;
  profilePicture: string | null;
  totalPP: number;
  globalRank: number;
  country: string;
}

// The rankings' player search
export const userSearchQuery = (query: string, limit = 10) => ({
  queryKey: ['users', 'search', query, limit] as const,
  staleTime: 60_000,
  queryFn: (): Promise<UserSearchResult[]> => api.get<UserSearchResult[]>('/v2/users/search', { query, limit }),
});
