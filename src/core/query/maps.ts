// One map's board and difficulty tabs, both under keys.map(mapsetId) so invalidateMap refreshes both
import api from '../services/api';
import { offlineDetector } from '../services/offlineDetector';
import { keys } from './keys';
import type { MapBoardFilters, QueryId } from './keys';
import type { Grade, Judgments } from '../../../shared/types';

// A map board row: GET /v2/map/:mapsetId/leaderboard (functions/src/repos/mapInfo.ts boardEntry)
export interface MapBoardRow {
  rank: number;
  sid: string | null;
  uid: string;
  username: string;
  pp: number;
  acc: number;
  sc: number;
  cb: number;
  gr: Grade | null;
  mods: string[];
  at: string | null;
  judgments: Judgments | null;
  replayId: string | null;
}

// A difficulty tab: GET /v2/map/:mapsetId/difficulties
interface MapDifficultyTab {
  id: string;
  name: string;
  starRating: number;
  backgroundUrl: string | null;
  keyCount: number;
}

// mods: short names for plays with exactly that set ([] means nomod), or null for all
export const mapBoardQuery = (mapsetId: QueryId,
  { difficulty, sort = 'score', mods = null, limit = 50 }: Pick<MapBoardFilters, 'difficulty'> & Partial<MapBoardFilters>) => ({
  queryKey: keys.mapBoard(mapsetId, { difficulty, sort, mods, limit }),
  staleTime: 5 * 60_000,
  enabled: Boolean(mapsetId && difficulty),
  queryFn: async (): Promise<MapBoardRow[]> => {
    if (offlineDetector.isOffline()) return [];
    const rows = await api.get<MapBoardRow[]>(`/v2/map/${mapsetId}/leaderboard`, {
      difficulty, limit, sort, mods: mods ? mods.join(',') : null,
    });
    return Array.isArray(rows) ? rows : [];
  },
});

export const mapDifficultiesQuery = (mapsetId: QueryId) => ({
  queryKey: keys.mapDifficulties(mapsetId),
  staleTime: 30 * 60_000,
  enabled: Boolean(mapsetId),
  queryFn: (): Promise<MapDifficultyTab[]> => api.get<MapDifficultyTab[]>(`/v2/map/${mapsetId}/difficulties`),
});
