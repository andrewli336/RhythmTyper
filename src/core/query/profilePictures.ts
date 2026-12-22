// Profile pictures for lists of players in one batch request, cached under keys.user(uid) so
// changing an avatar marks them out of date

import api from '../services/api';
import { queryClient } from './queryClient';
import { keys } from './keys';

// Unwatched, so the cache drops them after 10 idle minutes, and a picture is trusted for an hour
const PROFILE_PICTURE_TTL = 3600000;
// A picture's URL, or null for none (or a failed fetch)
type ProfilePictureUrl = string | null;

const pictureKey = (userId: string) => [...keys.user(userId), 'picture'];

class ProfilePictureCache {
  pendingRequests = new Map<string, Promise<Record<string, ProfilePictureUrl>>>();

  // Undefined if it's unknown, out of date or invalidated, and then it gets fetched again
  getProfilePicture(userId: string): ProfilePictureUrl | undefined {
    const state = queryClient.getQueryState<ProfilePictureUrl>(pictureKey(userId));
    if (!state || state.isInvalidated || state.data === undefined) return undefined;
    if (Date.now() - state.dataUpdatedAt > PROFILE_PICTURE_TTL) return undefined;
    return state.data;
  }

  setProfilePicture(userId: string, url: ProfilePictureUrl): void {
    queryClient.setQueryData(pictureKey(userId), url);
  }

  async batchFetchProfilePictures(userIds: readonly (string | null | undefined)[] | null | undefined): Promise<Record<string, ProfilePictureUrl>> {
    if (!userIds) return {};

    const results: Record<string, ProfilePictureUrl> = {};
    const toFetch: string[] = [];
    for (const userId of userIds) {
      if (!userId) continue;
      const cached = this.getProfilePicture(userId);
      // null means "no picture" or a failed fetch, so we ask again
      if (cached !== undefined && cached !== null) {
        results[userId] = cached;
      } else {
        toFetch.push(userId);
      }
    }
    if (toFetch.length === 0) return results;

    const pendingKey = toFetch.sort().join(',');
    const pending = this.pendingRequests.get(pendingKey);
    if (pending) return { ...results, ...await pending };

    const requestPromise = this.fetchFromAPI(toFetch);
    this.pendingRequests.set(pendingKey, requestPromise);
    try {
      for (const [userId, url] of Object.entries(await requestPromise)) {
        if (userId && url !== undefined) {
          this.setProfilePicture(userId, url);
          results[userId] = url;
        }
      }
      return results;
    } finally {
      this.pendingRequests.delete(pendingKey);
    }
  }

  // A failed fetch answers null for each one
  async fetchFromAPI(userIds: string[]): Promise<Record<string, ProfilePictureUrl>> {
    try {
      const queryParams = new URLSearchParams({ userIds: userIds.join(',') });
      const response = await api.fetchRaw(`/v2/users/profilePictures?${queryParams}`, { cache: 'no-store' }, { auth: false });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return { ...await response.json() as Record<string, ProfilePictureUrl> };
    } catch (error) {
      console.error(error);
      return Object.fromEntries(userIds.map(userId => [userId, null]));
    }
  }

  invalidateUser(userId: string): void {
    queryClient.removeQueries({ queryKey: pictureKey(userId) });
  }
}

export const profilePictureCache = new ProfilePictureCache();
