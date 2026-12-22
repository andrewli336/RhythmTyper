import { useQuery } from '@tanstack/react-query';
import {
  userMappedQuery, userNominatedQuery, userChartsQuery, userMostPlayedQuery
} from "../../core/query/profile";
import { userFavoritesQuery } from "../../core/query/social";
import { decodeHTMLEntities } from "../../ui/features/profile/profileHelpers";
import type { MostPlayedRow } from '../../core/query/profile';
import type { RemoteMap } from '../../core/systems/maps/mapLoader';

const NONE: never[] = [];

export interface MostPlayedCard {
  bid: string;
  bt: string;
  ba: string;
  diff: string;
  backgroundImageUrl: string | null | undefined;
  playCount: number;
}

interface UseProfileTabsResult {
  mappedMaps: RemoteMap[];
  loadingMapped: boolean;
  nominatedMaps: RemoteMap[];
  loadingNominations: boolean;
  chartData: unknown;
  loadingCharts: boolean;
  favoriteMaps: RemoteMap[];
  loadingFavorites: boolean;
  mostPlayedMaps: MostPlayedCard[];
  loadingMostPlayed: boolean;
}

// Just renames into the compact keys the most-played cards read
const toMostPlayedCards = (rows: MostPlayedRow[]): MostPlayedCard[] => rows.map(item => ({
  bid: item.mapsetId,
  bt: decodeHTMLEntities(item.title),
  ba: decodeHTMLEntities(item.artist),
  diff: decodeHTMLEntities(item.difficultyName || 'Unknown'),
  backgroundImageUrl: item.backgroundImageUrl,
  playCount: item.playCount || 0
}));

const toFavorites = (r: { favorites?: RemoteMap[] } | null | undefined): RemoteMap[] => r?.favorites || NONE;

// Each tab's list loads the first time its tab is open, including a tab restored by Back
export function useProfileTabs(displayUserId: string | null | undefined, activeTab: string): UseProfileTabsResult {
  const onTab = (tab: string) => Boolean(displayUserId) && activeTab === tab;

  const mapped = useQuery({ ...userMappedQuery(displayUserId), enabled: onTab('mapped') });
  const nominated = useQuery({ ...userNominatedQuery(displayUserId), enabled: onTab('mapped') });
  const charts = useQuery({ ...userChartsQuery(displayUserId, 'heatmap'), enabled: onTab('charts') });
  const favorites = useQuery({
    ...userFavoritesQuery(displayUserId),
    enabled: onTab('favorites'),
    select: toFavorites,
  });
  const mostPlayed = useQuery({
    ...userMostPlayedQuery(displayUserId),
    enabled: onTab('mostPlayed'),
    select: toMostPlayedCards,
  });

  return {
    mappedMaps: mapped.data ?? NONE,
    loadingMapped: mapped.isLoading,
    nominatedMaps: nominated.data ?? NONE,
    loadingNominations: nominated.isLoading,
    chartData: charts.data ?? null,
    loadingCharts: charts.isLoading,
    favoriteMaps: favorites.data ?? NONE,
    loadingFavorites: favorites.isLoading,
    mostPlayedMaps: mostPlayed.data ?? NONE,
    loadingMostPlayed: mostPlayed.isLoading,
  };
}
