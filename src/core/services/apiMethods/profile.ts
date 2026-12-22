// User profiles and their per-user lists, mixed into APIClient (see api.ts)
import { auth } from '../firebase';
import { offlineDetector } from '../offlineDetector';
import { IDEMPOTENT_RETRIES } from './retryPolicy';
import { invalidateUser } from '../../query/invalidate';
import type { APIClient } from '../api';

// GET /v2/user/:userId/topbar
interface TopBarData {
  profilePictureUrl: string | null;
  globalRank: number;
  country: string;
}

interface ProfileEditResponse {
  success: true;
  message: string;
}

export const profileMethods = {
  async getUserTopBarData(this: APIClient, userId: string): Promise<TopBarData | null> {
    if (offlineDetector.isOffline()) {
      return null;
    }

    return this.rawGet<TopBarData>(`/v2/user/${userId}/topbar`);
  },

  async updateProfileDescription(this: APIClient, description: string): Promise<ProfileEditResponse> {
    const { uid } = this.requireUser();

    const result = await this.put<ProfileEditResponse>(`/v2/profile/${uid}/description`, { description }, { retries: IDEMPOTENT_RETRIES });
    invalidateUser(uid);

    return result;
  },

  async setScorePinned(this: APIClient, scoreId: string, pinned: boolean): Promise<{ pinned: boolean }> {
    const { uid } = this.requireUser();

    // Pinning sets a value instead of toggling it, so a retry can't undo it
    const path = `/v2/score/${scoreId}/pin`;
    const retryable = { retries: IDEMPOTENT_RETRIES };
    const result = pinned
      ? await this.put<{ pinned: boolean }>(path, {}, retryable)
      : await this.delete<{ pinned: boolean }>(path, retryable);
    invalidateUser(uid);

    return result;
  },

  async updateRegion(this: APIClient, region: string | null | undefined): Promise<{ success: true; region: string | null }> {
    const { uid } = this.requireUser();

    const result = await this.post<{ success: true; region: string | null }>('/updateRegion', { region: region || null }, { retries: IDEMPOTENT_RETRIES });
    invalidateUser(uid);

    return result;
  },

  // Takes the image as a Blob and sends it as raw bytes
  async uploadProfilePicture(this: APIClient, imageBlob: Blob): Promise<{ success: true; profilePictureUrl: string }> {
    const result = await this.request<{ success: true; profilePictureUrl: string }>('/uploadProfilePicture', {
      method: 'POST',
      body: imageBlob,
      headers: { 'Content-Type': imageBlob.type || 'image/jpeg' },
    });

    const currentUser = auth.currentUser;
    if (currentUser) {
      invalidateUser(currentUser.uid);
    }

    return result;
  },
};
