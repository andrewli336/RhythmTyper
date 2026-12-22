// Editor layers group things while mapping and are saved in the .rtm, but gameplay ignores them
// Which layers are visible, active or collapsed is React state that only lasts the session

import { memoByArray } from '../notes/noteTimeIndex';
import type { Layer } from '../../../../types/notes';
import type { DifficultyObjectField, EditorDifficulty } from '../editorDocument';

// Anything a layer can hold: notes, typing sections and bursts
export interface Layered {
  layer?: string;
}

export const DEFAULT_LAYER_ID = 'layer1';

export const createDefaultLayers = (): Layer[] => [{ id: DEFAULT_LAYER_ID, name: 'Layer 1' }];

// The highest existing N + 1, so ids stay unique after deleting layers
export function nextLayerId(layers: readonly (Partial<Layer> | null | undefined)[] = []): string {
  let max = 0;
  for (const l of layers) {
    const m = /^layer(\d+)$/.exec(l?.id || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `layer${max + 1}`;
}

// Missing layer (pre-layers maps) means the default layer
export function getNoteLayer(obj: Layered | null | undefined): string {
  return obj?.layer || DEFAULT_LAYER_ID;
}

// Hidden objects are invisible and unselectable, but still block note placement
export function isOnHiddenLayer(
  obj: Layered | null | undefined, layersEnabled: boolean | null | undefined, hiddenLayerIds: ReadonlySet<string> | null | undefined
): boolean {
  return !!layersEnabled && (hiddenLayerIds?.size ?? 0) > 0 && hiddenLayerIds!.has(getNoteLayer(obj));
}

// Memoized on the arguments themselves, because the timeline runs this every frame
// Caches further along key on the returned array, so it has to stay the same object
const filterVisible = memoByArray((
  objects: readonly Layered[], layersEnabled: boolean | null | undefined, hiddenLayerIds: ReadonlySet<string> | null | undefined
): readonly Layered[] => {
  if (!layersEnabled || !hiddenLayerIds || hiddenLayerIds.size === 0) return objects;
  return objects.filter(obj => !hiddenLayerIds.has(getNoteLayer(obj)));
});

// The objects that are drawn: the same array when nothing is hidden
export const filterVisibleLayerObjects = <T extends Layered>(
  objects: readonly T[], layersEnabled: boolean | null | undefined, hiddenLayerIds: ReadonlySet<string> | null | undefined
): T[] => filterVisible(objects, layersEnabled, hiddenLayerIds) as T[];

export function visibleDifficultyObjects<F extends DifficultyObjectField>(
  difficulty: EditorDifficulty | null | undefined, field: F, hiddenLayerIds: ReadonlySet<string> | null | undefined
): NonNullable<EditorDifficulty[F]> {
  return filterVisibleLayerObjects<Layered>(difficulty?.[field] || [], difficulty?.layersEnabled, hiddenLayerIds) as NonNullable<EditorDifficulty[F]>;
}
