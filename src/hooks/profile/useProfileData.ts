import { useEffect, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { userProfileQuery, userProfileKey } from "../../core/query/profile";
import { rankCache } from "../../core/query/rank";
import type { ApiError } from '../../core/services/api';
import type { UserProfile } from '../../core/query/profile';
import type { PageMetaData } from '../../lib/utils/ui/metaTags';

type ProfileUser = NonNullable<PageMetaData['user']>;
type ProfileStats = NonNullable<PageMetaData['playerStats']>;

type ProfileDataUpdater = UserProfile | null | ((prev: UserProfile | undefined) => UserProfile | null | undefined);
export type SetProfileData = (updater: ProfileDataUpdater) => void;
export type OnUserDataLoaded = (userData: ProfileUser, playerStats: ProfileStats) => void;

interface UseProfileDataResult {
  profileData: UserProfile | null;
  loading: boolean;
  error: string | null;
  countryRank: number | null;
  setProfileData: SetProfileData;
}

// The profile on screen, invalidated under keys.user(uid) by a submit or a profile edit
export function useProfileData(
  displayUserId: string | null | undefined,
  user: { uid: string } | null | undefined,
  onUserDataLoaded?: OnUserDataLoaded,
): UseProfileDataResult {
  const queryClient = useQueryClient();
  const query = useQuery(userProfileQuery(displayUserId));
  const profileData = query.data ?? null;

  // The top bar's rank counter reads rankCache, so keep it in step with my own profile
  const ownUid = user?.uid;
  useEffect(() => {
    if (!profileData || !ownUid || displayUserId !== ownUid) return;
    rankCache.updateCache(ownUid, {
      rank: profileData.globalRank || 0,
      totalPP: profileData.totalPP || 0,
    });
  }, [profileData, ownUid, displayUserId]);

  // Once per player shown, not on every refetch
  const reportedForRef = useRef<string | null | undefined>(null);
  useEffect(() => {
    if (!profileData || !onUserDataLoaded || reportedForRef.current === displayUserId) return;
    reportedForRef.current = displayUserId;
    onUserDataLoaded(
      { username: profileData.username, profilePicture: profileData.profilePictureUrl },
      { globalRank: profileData.globalRank, pp: profileData.totalPP, playCount: profileData.playCount },
    );
  }, [profileData, onUserDataLoaded, displayUserId]);

  // Optimistic edits (follower count, region, picture) write into the cache
  const setProfileData = useCallback((updater: ProfileDataUpdater) => {
    queryClient.setQueryData(userProfileKey(displayUserId), (prev: UserProfile | undefined) =>
      typeof updater === 'function' ? updater(prev) : updater);
  }, [queryClient, displayUserId]);

  // A 404 shows "Profile not found" like before, and anything else gets shown as it is
  const error = query.isError && (query.error as ApiError | null)?.status !== 404 ? query.error.message : null;

  return {
    profileData,
    loading: query.isPending,
    error,
    countryRank: profileData?.countryRank ?? null,
    setProfileData
  };
}
