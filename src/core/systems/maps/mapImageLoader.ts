// Attaches background Images to maps, reusing any that are already attached

import { loadBackgroundImage } from './mapAssets';
import type { MapAssetsSource } from './mapAssets';

// The parts of a map the image cache reads
type ImageMap = MapAssetsSource & { mapsetId: string; assetRevision?: number; backgroundImage?: HTMLImageElement };

// Keyed on assetRevision (which goes up on every re-save) so re-downloaded art gets decoded again
const reuseKey = (map: ImageMap): string => `${map.mapsetId}:${map.assetRevision ?? 0}`;

export async function attachBackgroundImages<T extends ImageMap>(maps: readonly T[], existingMaps: readonly ImageMap[] = []): Promise<(T & { backgroundImage?: HTMLImageElement })[]> {
  const existingImages = new Map<string, HTMLImageElement>();
  for (const b of existingMaps) {
    if (b.backgroundImage && b.mapsetId) {
      existingImages.set(reuseKey(b), b.backgroundImage);
    }
  }

  return Promise.all(maps.map(async (map) => {
    const existing = existingImages.get(reuseKey(map));
    if (existing) {
      return { ...map, backgroundImage: existing };
    }
    try {
      const image = await loadBackgroundImage(map);
      return image ? { ...map, backgroundImage: image } : map;
    } catch {
      return map;
    }
  }));
}
