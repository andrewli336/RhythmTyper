import { useEffect } from 'react';
import { queryClient } from '../../core/query/queryClient';
import { mapInfoQuery } from '../../core/query/mapInfo';
import { mapsetIdFromPath } from '../../core/navigation/navigationStack';
import type { Screen } from '../../core/navigation/navigationStack';
import type { MapInfoRow } from '../../core/query/mapWrites';

// A deep link to /map/{mapsetId} loads that map's row for the info screen
export function useDeepLinkMapInfo(
  currentScreen: Screen,
  mapInfoData: { map?: { mapsetId?: string } | null } | null | undefined,
  setMapInfoData: (data: { map: MapInfoRow }) => void,
): void {
  useEffect(() => {
    const loadMapInfo = async () => {
      const mapsetId = mapsetIdFromPath(window.location.pathname);
      if (!mapsetId || currentScreen !== 'mapInfo') return;
      if (mapInfoData?.map?.mapsetId === mapsetId) return; // We've already loaded the right map

      try {
        // Use the page's own row query, so the page can render it without a second request
        const map = await queryClient.fetchQuery(mapInfoQuery(mapsetId));
        if (map) setMapInfoData({ map });
      } catch (error) {
        console.error(error);
      }
    };

    void loadMapInfo();
    // Only on entering, or a new loaded map could refetch the URL's map over a newer one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScreen]);
}
