import { useEffect } from 'react';
import { setActiveMapOffsets, clearActiveMapOffsets } from '../../core/play/onlineOffset';
import { getMapOffset } from '../../core/play/mapOffsets';
import { mapLoader } from '../../core/systems/maps/mapLoader';

interface UseActiveOnlineOffsetOptions {
  testMode: boolean;
  isReplayMode: boolean;
  map: { mapsetId?: string; onlineOffset?: number } | null | undefined;
}

export function useActiveOnlineOffset({ testMode, isReplayMode, map }: UseActiveOnlineOffsetOptions): void {
  // Added to the judgment clock
  // Never in editor test-play, because the mapper is checking the map's own timing
  // Replays don't need it either, since their inputs already include the offset they were
  // recorded with
  const onlineOffsetMs = (testMode || isReplayMode) ? 0
    : (mapLoader.getMap(map?.mapsetId)?.onlineOffset ?? map?.onlineOffset ?? 0);
  const playerOffsetMs = (testMode || isReplayMode) ? 0 : getMapOffset(map?.mapsetId);
  useEffect(() => {
    setActiveMapOffsets(onlineOffsetMs, playerOffsetMs);
    return clearActiveMapOffsets;
  }, [onlineOffsetMs, playerOffsetMs]);
}
