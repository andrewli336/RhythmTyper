import { useLayoutEffect, useMemo, useRef } from 'react';
import { followSelectedDifficulty, getMapId } from '../../ui/features/selection/selectionHelpers';
import type { FollowedDifficulty } from '../../ui/features/selection/selectionHelpers';
import type { RenderDifficulty, RenderMap } from './useMapsForRender';
import type { SelectionMap, SelectionScope } from './selectionScope';

export interface ResolvedSelection {
  mapById: Map<string | null | undefined, SelectionMap>;
  selectedMap: SelectionMap | null;
  selectedRenderMap: RenderMap | null;
  selectedRenderDifficulty: RenderDifficulty | null;
}

// The selected map, resolved from the id the selection state holds, both the way the
// loader has it and the way the renderer draws it
export const useResolvedSelection = ({
  maps, mapsForRender, selectedMapId, selectedDifficulty, setSelectedDifficulty
}: SelectionScope): ResolvedSelection => {
  // Resolved from identity once, so re-sorting or deleting can't point the selection elsewhere
  const mapById = useMemo(
    () => new Map(maps.map(map => [getMapId(map), map])),
    [maps]
  );
  const selectedMap = selectedMapId ? mapById.get(selectedMapId) ?? null : null;

  // The renderer's slimmed-down copy, with difficulties in draw order
  // selectedDifficulty is an index into this list
  const selectedRenderMap = useMemo(
    () => (selectedMapId ? mapsForRender.find(b => getMapId(b) === selectedMapId) ?? null : null),
    [mapsForRender, selectedMapId]
  );
  const selectedRenderDifficulty = selectedRenderMap?.difficulties?.[selectedDifficulty] ?? null;

  // After a reorder, keep the same difficulty selected rather than the same position
  // This runs before paint, so the wrong row is never drawn
  const followedDifficultyRef = useRef<FollowedDifficulty | null>(null);
  useLayoutEffect(() => {
    const list = selectedRenderMap?.difficulties ?? null;
    const index = followSelectedDifficulty(followedDifficultyRef.current, list, selectedMapId, selectedDifficulty);
    if (index !== null) {
      followedDifficultyRef.current = { ...followedDifficultyRef.current, list };
      setSelectedDifficulty(index);
      return;
    }
    followedDifficultyRef.current = { list, mapId: selectedMapId, diffId: list?.[selectedDifficulty]?.diffId ?? null };
  }, [selectedRenderMap, selectedMapId, selectedDifficulty, setSelectedDifficulty]);

  return { mapById, selectedMap, selectedRenderMap, selectedRenderDifficulty };
};
