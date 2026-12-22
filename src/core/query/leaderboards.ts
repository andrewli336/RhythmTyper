// The global boards as queries, 50 rows a page, with the server capping each at 500
import api from '../services/api';
import { keys } from './keys';
import type { PlayersBoardFilters, TopPlaysBoardFilters } from './keys';

// A players board row the way /v2/leaderboard sends it
interface ApiBoardPlayer {
  userId: string;
  username: string;
  totalPP: number;
  accuracy: number;
  playCount: number;
  rankedScore: number;
  playTime: number;
  country: string;
  profilePictureUrl: string | null;
  rankChange: number | null;
  previousRank: number | null;
}

// A players board row the way the rankings screen draws it
export interface PlayersBoardRow {
  id: string;
  userId: string;
  username: string;
  rank: number;
  totalPP: number;
  accuracy: number;
  playCount: number;
  totalPlays: number;
  rankedScore: number;
  totalPlaytime: number;
  country: string;
  profilePictureUrl: string | null;
  rankChange: number | null;
  previousRank: number | null;
}

// A top plays board row: GET /v2/leaderboard/plays (functions/src/repos/leaderboard.ts boardPage)
export interface TopPlayRow {
  scoreId: string;
  rank: number;
  country: string | null;
  userId: string;
  username: string;
  profilePictureUrl: string | null;
  mapId: string;
  mapTitle: string;
  mapArtist: string;
  difficultyName: string;
  maxCombo: number;
  accuracy: number;
  pp: number;
  playedAt: string;
  mods: string[] | null;
}

// A countries board row: GET /v2/leaderboard/countries (functions/src/repos/leaderboard.ts countriesPage)
export interface CountryBoardRow {
  countryCode: string;
  rank: number;
  totalPP: number;
  totalScore: number;
  totalPlayCount: number;
  playerCount: number;
}

// Every board answers with this
interface BoardPage<Row> {
  rows: Row[];
  pages: number;
}

// Any board's page, depending on the sort
export type RankingsPage = BoardPage<PlayersBoardRow | TopPlayRow | CountryBoardRow>;

interface RankingsFilters extends PlayersBoardFilters, TopPlaysBoardFilters {}

const BOARD_PAGE_SIZE = 50;
const BOARD_STALE_MS = 5 * 60_000;
// The players board doesn't report a total, and 500 ranks is its cap
const PLAYERS_BOARD_PAGES = 10;

const playerRow = (page: number) => (player: ApiBoardPlayer, index: number): PlayersBoardRow => ({
  id: player.userId,
  userId: player.userId,
  username: player.username,
  rank: (page - 1) * BOARD_PAGE_SIZE + index + 1,
  totalPP: player.totalPP,
  accuracy: player.accuracy,
  playCount: player.playCount,
  totalPlays: player.playCount,
  rankedScore: player.rankedScore,
  totalPlaytime: player.playTime,
  country: player.country,
  profilePictureUrl: player.profilePictureUrl,
  rankChange: player.rankChange,
  previousRank: player.previousRank,
});

// { rows, pages }, since every board answers with the same shape
const playersBoardQuery = ({ country, sort, page }: PlayersBoardFilters) => ({
  queryKey: keys.playersBoard({ country, sort, page }),
  staleTime: BOARD_STALE_MS,
  queryFn: async (): Promise<BoardPage<PlayersBoardRow>> => {
    const data: ApiBoardPlayer[] = await api.get('/v2/leaderboard', {
      limit: BOARD_PAGE_SIZE,
      offset: (page - 1) * BOARD_PAGE_SIZE,
      country: country !== 'all' ? country : null,
      sortBy: sort,
    });
    return { rows: data.map(playerRow(page)), pages: PLAYERS_BOARD_PAGES };
  },
});

// Top plays and countries report a real total, so they page from that
const pagesOf = (total: number | null | undefined): number => Math.max(1, Math.ceil(Math.min(total ?? 0, 500) / BOARD_PAGE_SIZE));

const topPlaysBoardQuery = ({ page, unique }: TopPlaysBoardFilters) => ({
  queryKey: keys.topPlaysBoard({ page, unique }),
  staleTime: BOARD_STALE_MS,
  queryFn: async (): Promise<BoardPage<TopPlayRow>> => {
    const params: { limit: number; offset: number; unique?: string } = { limit: BOARD_PAGE_SIZE, offset: (page - 1) * BOARD_PAGE_SIZE };
    if (unique) params.unique = 'true';
    const data = await api.get<{ plays?: TopPlayRow[]; total?: number } | null>('/v2/leaderboard/plays', params);
    return { rows: data?.plays ?? [], pages: pagesOf(data?.total) };
  },
});

const countriesBoardQuery = ({ page }: { page: number }) => ({
  queryKey: keys.countriesBoard({ page }),
  staleTime: BOARD_STALE_MS,
  queryFn: async (): Promise<BoardPage<CountryBoardRow>> => {
    const data = await api.get<{ countries?: CountryBoardRow[]; total?: number } | null>('/v2/leaderboard/countries', {
      limit: BOARD_PAGE_SIZE, offset: (page - 1) * BOARD_PAGE_SIZE, sortBy: 'totalPP',
    });
    return { rows: data?.countries ?? [], pages: pagesOf(data?.total) };
  },
});

// The board a rankings screen shows for its filters
export function rankingsQuery({ country, sort, page, unique }: RankingsFilters) {
  if (sort === 'topPlays') return topPlaysBoardQuery({ page, unique });
  if (sort === 'countries') return countriesBoardQuery({ page });
  return playersBoardQuery({ country, sort, page });
}
