// Replaces downloaded maps their mapper has re-uploaded since, as found by the status sync

import { deleteMapEverywhere } from './mapDB';
import { downloadManager } from './downloadManager';
import { eventBus, EVENTS } from '../../../lib/utils/eventBus';
import type { LibraryMap } from './mapParts';
import type { MapLibrary, OutdatedMap } from './mapStatusSync';
import type { MapLoader } from './mapLoader';

// The new version's file
// A map row with no file falls back to the old copy's path
// Its ?v= stops the CDN serving the old one, since the mapset path never changes
const updateUrl = (map: LibraryMap, statusInfo: OutdatedMap['statusInfo']): string | null => statusInfo.rtmUrl
  ?? (map.rtmUrl ? `${map.rtmUrl.split('?')[0]}?v=${statusInfo.version}` : null);

// Downloads over the old copy, which stays playable meanwhile
// The old copy also stays if the download fails, so the next full check finds it again
// Collections and local scores key on the mapset id, so they carry over
export async function updateOutdatedMaps(loader: MapLibrary & Pick<MapLoader, 'saveDownloadedMap'>, outdated: readonly OutdatedMap[]): Promise<void> {
  for (const { mapsetId, statusInfo } of outdated) {
    const map = loader.maps.get(mapsetId);
    const url = map && updateUrl(map, statusInfo);
    if (!url) continue;
    try {
      await downloadManager.downloadMap(mapsetId, url, {
        status: statusInfo.status, rankedDate: statusInfo.rankedDate,
        onlineOffset: statusInfo.onlineOffset, version: statusInfo.version,
        mapper: statusInfo.mapper, mapperId: map.mapperId,
        difficulties: statusInfo.difficulties, rtmUrl: url
      }, { loader });
      // The new copy goes under the mapset id, so an older key's rows would be left behind
      if (map.key && map.key !== mapsetId) await deleteMapEverywhere(map.key);
      eventBus.emit(EVENTS.MAP_LIBRARY_CHANGED, { mapsetId });
    } catch {
      // downloadManager already logged it
    }
  }
}
