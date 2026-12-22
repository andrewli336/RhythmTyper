// Map uploads, status changes, deletes and favourites, mixed into APIClient (see api.ts)
import { auth } from '../firebase';
import { eventBus, EVENTS } from '../../../lib/utils/eventBus';
import { invalidateMap, invalidateUser, invalidateFavoriteLists } from "../../query/invalidate";
import { removeFromBrowseLists } from "../../query/mapWrites";
import type { APIClient } from '../api';

// The admin routes that change a map's status (the map info page's STATUS_ACTIONS)
export type StatusEndpoint = 'rankMap' | 'unrankMap' | 'qualifyMap' | 'disqualifyMap' | 'loveMap' | 'unloveMap';

export const mapsMethods = {
  // Everything about the previous upload is out of date now
  afterMapUpload(mapsetId?: string | null): void {
    invalidateMap(mapsetId);
    invalidateMap();
    const uid = auth.currentUser?.uid;
    // Their Maps tab
    if (uid) invalidateUser(uid);
  },

  // The map's board, difficulty tabs and status caches belong to the old status era
  async changeMapStatus(this: APIClient, endpoint: StatusEndpoint, mapsetId: string): Promise<unknown> {
    const result = await this.post(`/${endpoint}`, { mapsetId });
    invalidateMap(mapsetId);
    invalidateMap();
    eventBus.emit(EVENTS.MAP_STATUS_REFRESHED);
    return result;
  },

  async deleteMap(this: APIClient, mapsetId: string): Promise<{ success: true }> {
    const result = await this.delete<{ success: true }>(`/deleteMap/${mapsetId}`);

    // Gone from every browse list now, and the clear below refetches them
    removeFromBrowseLists(mapsetId);
    invalidateMap(mapsetId);
    invalidateMap();

    const currentUser = auth.currentUser;
    if (currentUser) {
      // Their favourites and most played might have had it
      invalidateUser(currentUser.uid);
    }

    return result;
  },

  async toggleFavorite(this: APIClient, mapsetId: string): Promise<{ favorited: boolean }> {
    const result = await this.post<{ favorited: boolean }>('/toggleFavorite', { mapsetId });

    const currentUser = auth.currentUser;
    if (currentUser) {
      // The player's favourites and the Favourites-only browse lists
      invalidateUser(currentUser.uid);
      invalidateFavoriteLists();
    }

    // Its favourite count and favouriters
    invalidateMap(mapsetId);

    return result;
  },
};
