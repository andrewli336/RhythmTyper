import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../core/services/api';
import { followingQuery, followingKey } from '../../core/query/profile';
import type { SetProfileData } from './useProfileData';
import type { UserProfile } from '../../core/query/profile';

interface UseProfileActionsResult {
  isFollowing: boolean;
  followLoading: boolean;
  toggleFollow: () => Promise<void>;
  isEditingRegion: boolean;
  setIsEditingRegion: Dispatch<SetStateAction<boolean>>;
  savingRegion: boolean;
  handleRegionChange: (region: string) => Promise<void>;
}

export const useProfileActions = (
  displayUserId: string,
  user: { uid: string } | null | undefined,
  profileData: UserProfile | null,
  setProfileData: SetProfileData,
): UseProfileActionsResult => {
  const queryClient = useQueryClient();
  const viewerUid = user?.uid;
  const following = useQuery(followingQuery(viewerUid, displayUserId));
  const isFollowing = following.data ?? false;
  const followLoading = following.isLoading;

  const toggleFollow = async () => {
    if (!user?.uid) {
      alert('Please log in to follow users');
      return;
    }

    if (user.uid === displayUserId) {
      alert('Cannot follow yourself');
      return;
    }

    // Optimistic and reverted on error, then api.toggleFollow's invalidation refetches the real count
    const key = followingKey(viewerUid, displayUserId);
    const wasAlreadyFollowing = isFollowing;
    queryClient.setQueryData(key, !wasAlreadyFollowing);

    const previousCount = profileData?.followerCount || 0;
    const newCount = wasAlreadyFollowing ? Math.max(0, previousCount - 1) : previousCount + 1;
    setProfileData(prev => prev && ({ ...prev, followerCount: newCount }));

    try {
      await api.toggleFollow(displayUserId);
    } catch (error) {
      console.error(error);

      queryClient.setQueryData(key, wasAlreadyFollowing);
      setProfileData(prev => prev && ({ ...prev, followerCount: previousCount }));

      alert('Failed to update follow status: ' + (error as Error).message);
    }
  };

  const [isEditingRegion, setIsEditingRegion] = useState(false);
  const [savingRegion, setSavingRegion] = useState(false);

  const handleRegionChange = async (newRegion: string) => {
    if (savingRegion) return;
    setSavingRegion(true);
    try {
      await api.updateRegion(newRegion || null);
      setProfileData(prev => prev && ({
        ...prev,
        region: newRegion || null
      }));
      setIsEditingRegion(false);
    } catch (error) {
      console.error(error);
    } finally {
      setSavingRegion(false);
    }
  };

  return {
    isFollowing, followLoading, toggleFollow,
    isEditingRegion, setIsEditingRegion, savingRegion, handleRegionChange,
  };
};
