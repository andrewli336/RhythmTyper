// Every query's name, nested so a write can refresh a whole group at once
// keys.map(id) covers everything about one map, and keys.user(uid) everything about one player

// A query built before its id is known, which stays disabled until then, gets a key without the id
export type QueryId = string | null | undefined;

export interface PlayersBoardFilters {
  country: string;
  sort: string;
  page: number;
}

export interface TopPlaysBoardFilters {
  page: number;
  unique?: boolean;
}

export interface MapBoardFilters {
  difficulty: string | null | undefined;
  sort: string;
  // Short names of exactly the mods shown ([] means nomod), or null for every play
  mods?: readonly string[] | null;
  limit: number;
}

export const keys = {
  leaderboard: () => ['leaderboard'] as const,
  playersBoard: ({ country, sort, page }: PlayersBoardFilters) => ['leaderboard', 'players', { country, sort, page }] as const,
  topPlaysBoard: ({ page, unique }: TopPlaysBoardFilters) => ['leaderboard', 'plays', { page, unique }] as const,
  countriesBoard: ({ page }: { page: number }) => ['leaderboard', 'countries', { page }] as const,

  maps: () => ['maps'] as const,
  map: (mapsetId: QueryId) => ['map', mapsetId] as const,
  mapBoard: (mapsetId: QueryId, { difficulty, sort, mods, limit }: MapBoardFilters) =>
    ['map', mapsetId, 'board', { difficulty, sort, mods: mods ?? null, limit }] as const,
  mapDifficulties: (mapsetId: QueryId) => ['map', mapsetId, 'difficulties'] as const,

  user: (uid: QueryId) => ['user', uid] as const,
  // The signed-in player's own users row (auth.ts)
  account: (uid: QueryId) => ['user', uid, 'account'] as const,
};
