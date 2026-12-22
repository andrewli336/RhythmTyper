// A player's global rank and total pp, under keys.user(uid) so submitting a score refreshes it
import api from '../services/api';
import { queryClient } from './queryClient';
import { keys } from './keys';
import type { QueryId } from './keys';

interface PlayerRank {
  rank: number | null;
  totalPP: number;
}

const rankKey = (uid: QueryId) => [...keys.user(uid), 'rank'] as const;

export const rankQuery = (uid: QueryId) => ({
  queryKey: rankKey(uid),
  staleTime: 60 * 60_000,
  enabled: Boolean(uid),
  queryFn: async (): Promise<PlayerRank> => {
    const data = await api.rawGet(`/v2/user/${uid}/rank`) as PlayerRank | null;
    // rawGet answers null when it fails, and throwing keeps the last known rank
    if (!data) throw new Error('rank unavailable');
    return { rank: data.rank, totalPP: data.totalPP };
  },
});

// The same entry for callers outside React
export const rankCache = {
  getCachedDataSync(uid: string | null | undefined): PlayerRank | null {
    return uid ? queryClient.getQueryData<PlayerRank>(rankKey(uid)) ?? null : null;
  },

  // Rounded like /rank's own answer, or the two would flip the top bar's counter up and down
  updateCache(uid: string | null | undefined, data: PlayerRank | null | undefined): void {
    if (!uid || !data) return;
    queryClient.setQueryData(rankKey(uid), { rank: data.rank, totalPP: Math.round(data.totalPP) });
  },

  clearUser(uid: string | null | undefined): void {
    if (uid) queryClient.removeQueries({ queryKey: rankKey(uid) });
  },
};
