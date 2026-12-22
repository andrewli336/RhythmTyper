import { useEffect } from 'react';
import { updateMetaTags, getPageMetaTags } from '../../lib/utils/ui/metaTags';
import type { PageMetaData } from '../../lib/utils/ui/metaTags';
import type { Screen } from '../../core/navigation/navigationStack';

// Sets the document's meta tags for the current screen (a profile's player, a map's info)
export function usePageMetaTags(
  currentScreen: Screen,
  profileUserData: PageMetaData['user'],
  profileStats: PageMetaData['playerStats'],
  mapInfoData: PageMetaData | null | undefined,
): void {
  useEffect(() => {
    let metaData: PageMetaData = {};
    if (currentScreen === 'profile' && (profileUserData || profileStats)) {
      metaData = { user: profileUserData, playerStats: profileStats };
    } else if (currentScreen === 'mapInfo' && mapInfoData) {
      metaData = mapInfoData;
    }
    updateMetaTags(getPageMetaTags(currentScreen, metaData));
  }, [currentScreen, profileUserData, profileStats, mapInfoData]);
}
