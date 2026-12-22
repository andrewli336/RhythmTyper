import { useMemo } from 'react';
import { getMapId, parseSearchQuery, difficultyMatches, textMatches } from '../../ui/features/selection/selectionHelpers';
import collectionsManager from '../../core/managers/collectionsManager';
import { resolveStatus, NAMED_STATUSES } from '../../constants/mapStatus';
import { MAP_STATUS, type MapStatus } from '../../../shared/mapStatus';
import type { Collection } from '../../core/managers/collectionsManager';
import type { RenderDifficulty, RenderMap } from './useMapsForRender';
import type { MapSortBy } from '../../ui/features/selection/selectionConstants';
import type { ParsedSearchQuery } from '../../ui/features/selection/selectionHelpers';

// A list row: a mapset card, or when sorting by difficulty, a card for one difficulty of a map
export type ListEntry = RenderMap & {
  _isDifficultyEntry?: true;
  _difficultyIndex?: number;
  _selectedDifficulty?: RenderDifficulty;
};

type ListComparator = (a: ListEntry, b: ListEntry) => number;

export const useMapSorting = (
  mapsForRender: readonly RenderMap[], searchQuery: string, sortBy: MapSortBy, selectedCollection: string | null,
  multiplayerMode = false, freeplayMapsetId: string | null = null, collections: Collection[] | null = null
): { filteredMaps: ListEntry[] } => {
  // Filter by collection, multiplayer mode and freeplay mapset first
  const collectionFiltered = useMemo(() => {
    let filtered = mapsForRender;
    if (freeplayMapsetId) {
      filtered = filtered.filter(b => b.mapsetId === freeplayMapsetId);
    } else if (multiplayerMode) {
      filtered = filtered.filter(b => b.status !== 'local');
    }
    if (selectedCollection) {
      filtered = filtered.filter(map => {
        const id = getMapId(map);
        return collectionsManager.hasMap(selectedCollection, id!);
      });
    }
    return filtered;
  // `collections` isn't read, but collectionsManager.hasMap is, so a membership change
  // in the ACTIVE collection filters again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapsForRender, selectedCollection, multiplayerMode, freeplayMapsetId, collections]);

  const filteredMaps = useMemo(() => {
    const applyFilters = (map: ListEntry, { starFilters, statusFilters, keyFilters, textQuery }: ParsedSearchQuery) => {
      if (starFilters.length > 0 || keyFilters.length > 0) {
        // A difficulty entry checks its own difficulty, a map matches if ANY of its difficulties do
        const diffFilters = { starFilters, keyFilters };
        const hasMatchingDifficulty = map._isDifficultyEntry
          ? difficultyMatches(map._selectedDifficulty, diffFilters)
          : map.difficulties?.some(diff => difficultyMatches(diff, diffFilters));
        if (!hasMatchingDifficulty) return false;
      }

      if (statusFilters.length > 0) {
        // One resolved status per map, so the filters split the library up cleanly
        const status = resolveStatus(map);
        const matchesStatus = statusFilters.some(statusCode => {
          switch (statusCode) {
            case 'r': return status === MAP_STATUS.RANKED;
            case 'q': return status === MAP_STATUS.QUALIFIED;
            case 'l': return status === MAP_STATUS.LOVED;
            case 'lc': return status === MAP_STATUS.LOCAL;
            case 'c': return status === MAP_STATUS.CUSTOM; // custom keys
            // catch-all, so an unexpected old value still shows up somewhere
            case 'u': return !NAMED_STATUSES.includes(status as MapStatus);
            default:
              return false;
          }
        });
        if (!matchesStatus) return false;
      }

      return textMatches(map, textQuery);
    };

    const parsedQuery = searchQuery ? parseSearchQuery(searchQuery.toLowerCase()) : null;

    const flattenedDifficultySort = (comparator: ListComparator) => {
      const flattened: ListEntry[] = [];
      collectionFiltered.forEach((map) => {
        if (map.difficulties && map.difficulties.length > 0) {
          map.difficulties.forEach((diff, diffIndex) => {
            flattened.push({
              ...map, _isDifficultyEntry: true, _difficultyIndex: diffIndex, _selectedDifficulty: diff
            });
          });
        }
      });

      let filtered = flattened;
      if (parsedQuery) {
        filtered = flattened.filter(entry => applyFilters(entry, parsedQuery));
      }

      return filtered.sort(comparator);
    };

    const flattenedSorts: Partial<Record<MapSortBy, ListComparator>> = {
      difficulties: (a, b) => {
        const starsA = a._selectedDifficulty?.starRating || 0;
        const starsB = b._selectedDifficulty?.starRating || 0;
        return starsA - starsB;
      },
      length: (a, b) => {
        const lengthA = a._selectedDifficulty?.stats?.length || 0;
        const lengthB = b._selectedDifficulty?.stats?.length || 0;
        return lengthA - lengthB;
      },
      od: (a, b) => {
        return (a._selectedDifficulty?.overallDifficulty ?? 0) - (b._selectedDifficulty?.overallDifficulty ?? 0);
      }
    };

    if (flattenedSorts[sortBy]) {
      return flattenedDifficultySort(flattenedSorts[sortBy]);
    }

    let filtered: readonly ListEntry[] = collectionFiltered;
    if (parsedQuery) {
      filtered = collectionFiltered.filter(map => applyFilters(map, parsedQuery));
    }

    const sorted = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.songName.localeCompare(b.songName);
        case 'date': {
          // Newest download first, with untimestamped maps in list order
          const timeA = a.downloadedAt || 0;
          const timeB = b.downloadedAt || 0;

          if (timeA || timeB) {
            return timeB - timeA;
          }

          const indexA = collectionFiltered.indexOf(a);
          const indexB = collectionFiltered.indexOf(b);
          return indexA - indexB; // Default maps: a lower index means older
        }
        case 'bpm': {
          const bpmA = a.bpm || 0;
          const bpmB = b.bpm || 0;
          return bpmB - bpmA; // Highest BPM first
        }
        default:
          return 0;
      }
    });

    return sorted;
  }, [collectionFiltered, searchQuery, sortBy]);

  return { filteredMaps };
};
