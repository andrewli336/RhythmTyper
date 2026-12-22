// Social reads shared by several screens (favourites: the profile tab, map page and browse filter)
import api from '../services/api';
import { keys } from './keys';
import type { QueryId } from './keys';
import type { RemoteMap } from '../systems/maps/mapLoader';

// Under keys.user(uid), since toggling a favourite invalidates the player's queries
export const userFavoritesQuery = (uid: QueryId) => ({
  queryKey: [...keys.user(uid), 'favorites'] as const,
  staleTime: 60 * 60_000,
  enabled: Boolean(uid),
  queryFn: (): Promise<{ favorites: RemoteMap[] }> => api.get<{ favorites: RemoteMap[] }>(`/getUserFavorites/${uid}`),
});
