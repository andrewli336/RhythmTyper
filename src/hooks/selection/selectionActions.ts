// What song select actually does (API calls, picking files, launching, deleting), kept out
// of useEventHandlers, which only decides what was clicked

import { mapLoader } from "../../core/systems/maps/mapLoader";
import { deleteMapFromStorage } from "../../core/systems/maps/mapDownload";
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import { modsManager } from "../../core/systems/mods/modsSystem";
import { handleSelectionFileUpload } from "./uploadHandlers";
import { pickFile } from "../../lib/utils/pickFile";
import { getMapId, nextSelectionAfterDelete, resolveDifficulty } from '../../ui/features/selection/selectionHelpers';
import { queryClient } from "../../core/query/queryClient";
import { mapInfoQuery } from "../../core/query/mapInfo";
import type { Dispatch, SetStateAction } from 'react';
import type { DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { ModDefinition } from '../../core/systems/mods/modsSystem';
import type { Screen } from '../../core/navigation/navigationStack';
import type { SelectionBoardRow, BoardQuery } from './useScoreManagement';
import type { ListEntry } from './useMapSorting';
import type { SelectionMap } from './selectionScope';
import type { NavigateTo } from '../navigation/useNavigation';

// What starting a play passes to App as its selectedMap: the map and difficulty, the mods,
// and the board on screen, which gameplay's leaderboard and a retry read again
export interface MapSelectionPayload {
  map: SelectionMap;
  difficulty: DifficultyMeta;
  activeMods: (ModDefinition | undefined)[];
  scoreMultiplier: number;
  backgroundImage: HTMLImageElement | null;
  leaderboardScores: SelectionBoardRow[];
  boardQuery: BoardQuery;
}

// Online maps might not have the mapper id, so then we look it up by mapset
export const openMapperProfile = async (
  map: { mapperId?: string; userId?: string; mapsetId?: string } | null, onNavigate: NavigateTo | undefined
): Promise<void> => {
  if (!map || !onNavigate) return;

  const mapperId = map.mapperId || map.userId;
  if (mapperId) {
    onNavigate('profile', { userId: mapperId });
    return;
  }
  if (!map.mapsetId) return;

  try {
    const row = await queryClient.fetchQuery(mapInfoQuery(map.mapsetId));
    const mapper = row?.mapperId as string | undefined;
    if (mapper) onNavigate('profile', { userId: mapper });
  } catch (error) {
    console.error(error);
  }
};

// A .zip is accepted too, since the importer reads the contents, not the extension
export const importMapFile = async (
  { setUploadedMapId, onMapDownloaded }: { setUploadedMapId: (mapsetId: string) => void; onMapDownloaded?: () => void }
): Promise<void> => {
  const file = await pickFile('.rtm,.zip,application/zip,application/x-zip-compressed,.rtr,.json');
  if (file) void handleSelectionFileUpload(file, { setUploadedMapId, onMapDownloaded });
};

// `map` might be the slimmed-down copy used for drawing, so fetch the loader's full copy
// It picks the difficulty by `diffId`, falling back to the index
// Returns whether the game was entered
export const startGame = ({ map, diffIndex, diffId = null, onSelectMap,
                            backgroundImage, leaderboardScores, boardQuery, handleNavigation }: {
  map: SelectionMap | null | undefined;
  diffIndex: number;
  diffId?: string | null;
  onSelectMap: ((selection: MapSelectionPayload) => void) | null | undefined;
  backgroundImage: HTMLImageElement | null;
  leaderboardScores: SelectionBoardRow[];
  boardQuery: BoardQuery;
  handleNavigation: (screen: Screen) => void;
}): boolean => {
  if (!onSelectMap || !map) return false;

  const fullMap: SelectionMap = mapLoader.getMap(map.mapsetId) || map;
  const difficulty = resolveDifficulty(fullMap, { diffId }, diffIndex);
  if (!difficulty) return false;

  onSelectMap({
    map: fullMap,
    difficulty,
    activeMods: modsManager.getActiveMods(),
    scoreMultiplier: 1.0,
    backgroundImage,
    leaderboardScores,
    boardQuery
  });
  handleNavigation('loading');
  return true;
};

// The list and selection update straight away, and the storage cleanup runs in the background
export const deleteMap = ({ map, maps, selectedMapId, setMaps,
                                setSelectedMapId, onMapDeleted }: {
  map: ListEntry;
  maps: SelectionMap[];
  selectedMapId: string | null;
  setMaps: Dispatch<SetStateAction<SelectionMap[]>>;
  setSelectedMapId: Dispatch<SetStateAction<string | null>>;
  onMapDeleted?: () => void;
}): void => {
  const deletedId = getMapId(map);
  if (!deletedId) return;

  if (selectedMapId === deletedId) void backgroundMusicManager.stop(true);

  setMaps(maps.filter(b => getMapId(b) !== deletedId));
  setSelectedMapId(nextSelectionAfterDelete(maps, deletedId, selectedMapId));

  deleteMapFromStorage(deletedId).catch(error => {
    console.error(error);
  });

  // Let the parent invalidate its preloaded copy of the library
  onMapDeleted?.();
};
