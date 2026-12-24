// The shape of `s`, the object song select builds every render for every selection hook:
// the screen's props, the store's state, and what each hook adds

import type { MutableRefObject, ReactNode } from 'react';
import type { Screen, NavigationParams } from '../../core/navigation/navigationStack';
import type { LibraryMap, DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo } from '../navigation/useNavigation';
import type { Collection } from '../../core/managers/collectionsManager';
import type { ModId } from '../../core/systems/mods/modsSystem';
import type { ReplayNav } from '../../core/navigation/startReplay';
import type { LayoutEditData } from '../settings/useKeyboardCustomization';
import type { MapIdentity } from '../../ui/features/selection/layout';
import type { LastSelectedMap } from '../../ui/features/selection/selectionHelpers';
import type { MapSelectionPayload } from './selectionActions';
import type { SelectionStore } from './useSelectionStore';
import type { SelectionInit } from './useSelectionInit';
import type { RenderMap } from './useMapsForRender';
import type { ResolvedSelection } from './useResolvedSelection';
import type { BoardQuery } from './useScoreManagement';
import type { SelectionAudio } from './useSelectionAudio';
import type { ListEntry } from './useMapSorting';
import type { SelectionHelpers } from './useSelectionHelpers';
import type { SelectionEventHandlers } from './useEventHandlers';

// A library map the way song select holds it: the loader's copy, with its background decoded
export type SelectionMap = LibraryMap & { backgroundImage?: HTMLImageElement };

// What other screens open song select with, besides the URL's params
export interface SelectionNavigationData extends NavigationParams {
  selectedMapId?: string | null;
  fromScreen?: Screen | null;
  freeplayMapsetId?: string | null;
  multiplayerMode?: boolean;
  freeplayEnabled?: boolean;
  freemodEnabled?: boolean;
  allowSpeedMods?: boolean;
}

// The props App gives MapSelectionScreen
export interface MapSelectionScreenProps {
  onNavigate: NavigateTo;
  onSelectMap: (selection: MapSelectionPayload) => void;
  onMenuMapChange?: (map: SelectionMap) => void;
  user: SessionUser | null;
  lastSelectedMap: LastSelectedMap | null;
  isVisible?: boolean;
  navigationData: SelectionNavigationData | null;
  menuMap: { mapsetId?: string } | null;
  onStartReplay: (replay: ReplayNav) => void;
  preloadedMaps?: SelectionMap[] | null;
  onMapDeleted?: () => void;
  onMapDownloaded?: () => void;
  multiplayerRoomCode?: string | null;
}

export interface SelectionScope extends Omit<MapSelectionScreenProps, 'isVisible'>,
  SelectionStore, ResolvedSelection, SelectionAudio, SelectionHelpers, SelectionEventHandlers {
  isVisible: boolean;
  getMapId: (map: MapIdentity | null | undefined) => string | null | undefined;
  getPanelYPosition: () => number;
  getCardHeightValue: () => number;

  // useMultiplayerSelection
  multiplayerMode: boolean;
  freeplayMapsetId: string | null;
  restrictedMods: ModId[] | null;

  // useKeyboardCustomization
  openColorSkin: () => void;
  openCustomLayout: (layoutData: LayoutEditData | null) => void;
  keyboardModalOpen: boolean;
  keyboardModals: ReactNode;

  init: SelectionInit;
  collections: Collection[];
  mapsForRender: RenderMap[];
  boardQuery: BoardQuery;
  scrollToMapRef: MutableRefObject<SelectionHelpers['scrollToMap'] | null>;
  selectedSongDifficulty: DifficultyMeta | undefined;
  filteredMaps: ListEntry[];
  resizeStateRef: MutableRefObject<SelectionScope>;
}
