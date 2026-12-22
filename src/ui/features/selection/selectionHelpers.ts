import { getSelectionView } from './selectionView';
import { getMapId } from './layout';
import { boardModSet, boardModsMatch } from '../../../../shared/scoring/odCalculations';
import { keyCountOf } from '../../../core/systems/maps/keyMode';
import type { KeyModeSource } from '../../../core/systems/maps/keyMode';
import type { MapIdentity } from './layout';
import type { SelectionView } from './selectionView';
import type { BoardSort } from './selectionConstants';
import type { SelectionNavigationData } from '../../../hooks/selection/selectionScope';
import type { Judgments } from '../../../../shared/types';

// Re-exported from layout.ts because most of the screen imports it from here
export { getMapId };

// How these helpers tell difficulties apart: by diffId, or by name if there's none
interface DifficultyIdentity {
  diffId?: string;
  name?: string;
}

// What followSelectedDifficulty keeps track of between rebuilds of the rendered list
export interface FollowedDifficulty {
  list: readonly DifficultyIdentity[] | null;
  mapId?: string | null;
  diffId?: string | null;
}

// A rebuild that reorders the list, like new star ratings, would move the selection to
// another difficulty, so we find it again by diffId
// A move within the same list was the player's own pick, so it's left alone
export const followSelectedDifficulty = (
  prev: FollowedDifficulty | null, list: readonly DifficultyIdentity[] | null, mapId: string | null, index: number
): number | null => {
  if (!prev?.list || !list || list === prev.list || prev.mapId !== mapId || !prev.diffId) return null;
  const found = list.findIndex(d => d.diffId === prev.diffId);
  return found >= 0 && found !== index ? found : null;
};

// `index` is a position in the list as drawn
// The row's diffId is used first, and the index only for rows without one
export const resolveDifficulty = <D extends DifficultyIdentity>(
  map: { difficulties?: readonly D[] } | null | undefined,
  renderedDifficulty: { diffId?: string | null } | null | undefined,
  index: number
): D | undefined => {
  const byId = renderedDifficulty?.diffId
    ? map?.difficulties?.find(d => d.diffId === renderedDifficulty.diffId)
    : null;
  return byId || map?.difficulties?.[index] || map?.difficulties?.[0];
};

// Matched by diffId, falling back to the name
// Never by array position, because a star rating recalc reorders the array
export const difficultyFor = (
  map: (MapIdentity & { difficulties?: readonly DifficultyIdentity[] }) | null | undefined,
  { saved, lastSelectedMap }: { saved?: SelectionView | null; lastSelectedMap?: LastSelectedMap | null } = {}
): number => {
  if (!map) return 0;

  const indexOfId = (diffId: string | null | undefined): number =>
    diffId ? (map.difficulties?.findIndex(d => d.diffId === diffId) ?? -1) : -1;

  const mapId = getMapId(map);
  if (saved && mapId && saved.selectedMapId === mapId) {
    const bySavedId = indexOfId(saved.selectedDiffId);
    if (bySavedId >= 0) return bySavedId;
  }

  const last = lastSelectedMap;
  if (last?.map && getMapId(last.map) === getMapId(map) && last.difficulty) {
    const byLastId = indexOfId(last.difficulty.diffId);
    if (byLastId >= 0) return byLastId;

    const name = last.difficulty.name;
    const byName = map.difficulties?.findIndex(d => d.name === name) ?? -1;
    if (byName >= 0) return byName;
  }

  return 0;
};

// The selection only moves when the selected map itself is deleted
// Returns null for an empty library
export const nextSelectionAfterDelete = (
  maps: readonly MapIdentity[], deletedId: string, selectedId: string | null
): string | null => {
  if (selectedId !== deletedId) return selectedId;

  const deletedIndex = maps.findIndex(b => getMapId(b) === deletedId);
  const remaining = maps.filter(b => getMapId(b) !== deletedId);
  return getMapId(remaining[Math.min(deletedIndex, remaining.length - 1)]) ?? null;
};

// Random's history stores map ids the way getMapId returns them
export type RandomHistoryId = string | null | undefined;

// The cards Random can land on, leaving out the current map and recent picks
// It starts over once every card has come up
export const randomPool = <T extends MapIdentity>(
  filteredMaps: readonly T[], selectedId: string | null, history: readonly RandomHistoryId[]
): { pool: T[]; historyExhausted: boolean } => {
  const notCurrent = (map: T) => getMapId(map) !== selectedId;
  const fresh = filteredMaps.filter(map => notCurrent(map) && !history.includes(getMapId(map)));
  if (fresh.length > 0) return { pool: fresh, historyExhausted: false };
  return { pool: filteredMaps.filter(notCurrent), historyExhausted: true };
};

// Random's history after `pickedId`, at most half the list and never over 10
export const nextRandomHistory = (
  history: readonly RandomHistoryId[], pickedId: RandomHistoryId, listLength: number
): RandomHistoryId[] => {
  const maxHistory = Math.min(Math.floor(listLength / 2), 10);
  // slice(-0) is the same as slice(0), which is the whole array, so a one-map list remembers nothing
  if (maxHistory <= 0) return [];
  return [...history, pickedId].slice(-maxHistory);
};

// What was last played, which gets handed back to the screen after gameplay (App's selectedMap)
export interface LastSelectedMap {
  map?: MapIdentity | null;
  difficulty?: DifficultyIdentity | null;
}

type InitialSelectionSource = 'none' | 'browse' | 'savedState' | 'menu' | 'lastSelected' | 'default';

interface InitialSelection<T> {
  map: T | null;
  source: InitialSelectionSource;
  deferToEffect?: boolean;
}

// Returns the map itself rather than an index, since an index would have to be looked up again later
export const determineInitialSelection = <T extends MapIdentity>(maps: readonly T[] | null | undefined, {
  navigationData, menuMap, lastSelectedMap, hasSelectedMenuMap, hasInitialized
}: {
  navigationData?: SelectionNavigationData | null;
  menuMap?: { mapsetId?: string } | null;
  lastSelectedMap?: LastSelectedMap | null;
  hasSelectedMenuMap: boolean;
  hasInitialized: boolean;
}): InitialSelection<T> => {
  if (!maps || maps.length === 0) {
    return { map: null, source: 'none' };
  }

  const navMapId = navigationData?.selectedMapId;
  if (navMapId && (navigationData?.fromScreen === 'browse' || navigationData?.fromScreen === 'mapInfo')) {
    // The browse effect handles the selecting and the scroll
    return { map: null, source: 'browse', deferToEffect: true };
  }

  const savedId = getSelectionView()?.selectedMapId;
  const saved = savedId && maps.find(b => getMapId(b) === savedId);
  if (saved) return { map: saved, source: 'savedState' };

  // mapsetId only, since songName could match another version of the song
  if (menuMap && !hasSelectedMenuMap) {
    const fromMenu = maps.find(b => b.mapsetId === menuMap.mapsetId);
    if (fromMenu) {
      return { map: fromMenu, source: 'menu' };
    }
  }

  if (!hasInitialized && lastSelectedMap?.map) {
    const lastId = getMapId(lastSelectedMap.map);
    const last = maps.find(b => getMapId(b) === lastId);
    if (last) return { map: last, source: 'lastSelected' };
  }

  return { map: maps[0], source: 'default' };
};

// One string per mod selection that can be compared, the way leaderboards compare mods
// NC counts as DT
export const modsKeyOf = (mods: readonly string[]): string => boardModSet(mods).join(',');

// The parts of a ScoreRecord a local board sorts and filters on
export interface LocalBoardScore {
  score: number;
  pp?: number | null;
  accuracy?: number;
  judgmentCounts?: Partial<Judgments> | null;
  mods?: unknown;
}

// Matches the server's BOARD_ORDERS in functions/src/repos/mapInfo.ts
// Catch misses count as misses
const missesOf = (score: LocalBoardScore) => (score.judgmentCounts?.miss || 0) + (score.judgmentCounts?.catch_miss || 0);
const LOCAL_BOARD_ORDERS: Record<BoardSort, (a: LocalBoardScore, b: LocalBoardScore) => number> = {
  score: (a, b) => b.score - a.score,
  pp: (a, b) => (b.pp || 0) - (a.pp || 0) || b.score - a.score,
  misses: (a, b) => missesOf(a) - missesOf(b) || b.score - a.score,
  accuracy: (a, b) => (b.accuracy || 0) - (a.accuracy || 0) || b.score - a.score,
};

// Unlike the server's board, local plays don't get deduped per player
export const localBoard = <S extends LocalBoardScore>(
  scores: S[], { sort = 'score', mods = null }: { sort?: BoardSort; mods?: readonly string[] | null } = {}
): S[] =>
  scores
    .filter(score => mods === null || boardModsMatch(mods, score.mods))
    .sort(LOCAL_BOARD_ORDERS[sort] || LOCAL_BOARD_ORDERS.score);

type StarOperator = '>' | '<' | '>=' | '<=' | '=';

interface StarFilter {
  operator: StarOperator;
  value: number;
}

export interface ParsedSearchQuery {
  starFilters: StarFilter[];
  statusFilters: string[];
  keyFilters: number[];
  textQuery: string;
}

// What a text search looks at on a list row, which is either a map or a single-difficulty card
interface SearchableRow {
  songName?: string;
  artistName?: string;
  mapper?: string;
  tags?: string;
  _isDifficultyEntry?: boolean;
  _selectedDifficulty?: { name?: string } | null;
  difficulties?: readonly { name?: string }[];
}

// sr>4, sr<3, stars>=5, stars<=2, sr=4
const STAR_FILTER = '(sr|stars?)(>=|<=|>|<|=)([\\d.]+)';
// status=r (ranked), q (qualified), l (loved), lc (local), u (unranked), c (custom)
const STATUS_FILTER = 'status=(lc|[rlquc])';
// keys=40 (or keys=40k): a difficulty in that key mode (30, 31, 40 or 41)
const KEYS_FILTER = 'keys?=(\\d+)k?\\b';

// `query` has to be lowercased already, because the text match relies on it
export function parseSearchQuery(query: string): ParsedSearchQuery {
  const starFilters = [...query.matchAll(new RegExp(STAR_FILTER, 'gi'))]
    .map(match => ({ operator: match[2] as StarOperator, value: parseFloat(match[3]) }));
  const statusFilters = [...query.matchAll(new RegExp(STATUS_FILTER, 'gi'))]
    .map(match => match[1]);
  const keyFilters = [...query.matchAll(new RegExp(KEYS_FILTER, 'gi'))]
    .map(match => parseInt(match[1], 10));
  const textQuery = query
    .replace(new RegExp(STAR_FILTER, 'gi'), '')
    .replace(new RegExp(STATUS_FILTER, 'gi'), '')
    .replace(new RegExp(KEYS_FILTER, 'gi'), '')
    .replace(/\s+/g, ' ')
    .trim();
  return { starFilters, statusFilters, keyFilters, textQuery };
}

// Star and key filters must pass on the same difficulty, so "sr>5 keys=40" means a
// 40K difficulty above 5 stars
// With several keys= filters, matching any one of them is enough
export function difficultyMatches(
  diff: (KeyModeSource & { starRating?: number | null }) | null | undefined,
  { starFilters = [], keyFilters = [] }: { starFilters?: readonly StarFilter[]; keyFilters?: readonly number[] }
): boolean {
  if (!starsMatch(diff?.starRating || 0, starFilters)) return false;
  return keyFilters.length === 0 || keyFilters.includes(keyCountOf(diff));
}

// When each difficulty has its own row, a difficulty's name only matches its own row
// `textQuery` must be lowercase
export function textMatches(row: SearchableRow, textQuery: string): boolean {
  if (!textQuery) return true;
  const has = (value: string | null | undefined) => (value || '').toLowerCase().includes(textQuery);
  if (has(row.songName) || has(row.artistName) || has(row.mapper) || has(row.tags)) return true;
  const difficulties = row._isDifficultyEntry ? [row._selectedDifficulty] : (row.difficulties || []);
  return difficulties.some(diff => has(diff?.name));
}

// Whether a star rating passes every star filter ('=' means within 0.1)
function starsMatch(stars: number, starFilters: readonly StarFilter[]): boolean {
  return starFilters.every(filter => {
    switch (filter.operator) {
      case '>': return stars > filter.value;
      case '<': return stars < filter.value;
      case '>=': return stars >= filter.value;
      case '<=': return stars <= filter.value;
      case '=': return Math.abs(stars - filter.value) < 0.1;
      default: return true;
    }
  });
}
