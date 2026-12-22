import { useRef, useMemo } from 'react';
import { getMapId } from '../features/selection/selectionHelpers';
import { boardModSet } from '../../../shared/scoring/odCalculations';
import { getPanelYPosition, getCardHeight } from "../uiScaling";
import { useSelectionStore } from '../../hooks/selection/useSelectionStore';
import { useSelectionInit } from '../../hooks/selection/useSelectionInit';
import { useMapSorting } from '../../hooks/selection/useMapSorting';
import { useEventHandlers } from '../../hooks/selection/useEventHandlers';
import { useSelectionAudio } from '../../hooks/selection/useSelectionAudio';
import { useSelectionShortcuts } from '../../hooks/selection/useSelectionShortcuts';
import { useScoreManagement } from '../../hooks/selection/useScoreManagement';
import { useMapLoading } from '../../hooks/selection/useMapLoading';
import { useCanvasInitialization } from '../../hooks/selection/useCanvasInitialization';
import { useMapsForRender } from '../../hooks/selection/useMapsForRender';
import { useSelectionHelpers } from '../../hooks/selection/useSelectionHelpers';
import { useScrollEffects } from '../../hooks/selection/useScrollEffects';
import { useEventListeners } from '../../hooks/selection/useEventListeners';
import { useMultiplayerSelection } from '../../hooks/selection/useMultiplayerSelection';
import { useSelectionObservability } from '../../hooks/selection/useSelectionObservability';
import { useSelectedBackground } from '../../hooks/selection/useSelectedBackground';
import { useEscapeToMenu, useRedrawTriggers, useLibraryRefresh } from '../../hooks/selection/useScreenEvents';
import { useSelectionRender } from '../../hooks/selection/useSelectionRender';
import { useCollections } from '../../hooks/selection/useCollections';
import { useResolvedSelection } from '../../hooks/selection/useResolvedSelection';
import { useOwnAudioReplay } from '../../hooks/selection/useOwnAudioReplay';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';
import SelectionScreenView from '../features/selection/SelectionScreenView';
import type { MapSelectionScreenProps, SelectionScope } from '../../hooks/selection/selectionScope';

// Song select, where `s` is everything the screen knows this render
// The fields each hook takes out of it are that hook's inputs
const MapSelectionScreen = (props: MapSelectionScreenProps) => {
  // The hooks below fill this in, in order, and each one only reads what came before it
  const s = { ...props, isVisible: props.isVisible ?? true, getMapId, getPanelYPosition, getCardHeightValue: getCardHeight } as SelectionScope;

  // In multiplayer, picking a map sets it for the room instead of starting a game
  Object.assign(s, useMultiplayerSelection(s));

  // The colour/skin and custom layout modals that the TopBar opens
  const keyboard = useKeyboardCustomization();
  Object.assign(s, {
    openColorSkin: keyboard.openColorSkin, openCustomLayout: keyboard.openCustomLayout,
    keyboardModalOpen: keyboard.isOpen, keyboardModals: keyboard.modals
  });

  Object.assign(s, useSelectionStore(props.preloadedMaps));
  // Start-up state: what's been selected, scrolled to and navigated to so far
  s.init = useSelectionInit();
  s.collections = useCollections(s.selectedCollection, s.setSelectedCollection);

  // A lightweight copy of the library for drawing, and the selection looked up in it
  s.mapsForRender = useMapsForRender(s.maps);
  Object.assign(s, useResolvedSelection(s));

  // The board on screen, passed to gameplay with its rows so a retry can read it again
  // `mods` is the filter: the selected mods' set, or null for all plays
  const { leaderboardMode, leaderboardSort, boardModsOnly, activeMods } = s;
  s.boardQuery = useMemo(() => ({
    mode: leaderboardMode,
    sort: leaderboardSort,
    mods: boardModsOnly ? boardModSet((activeMods || []).map(mod => mod!.shortName)) : null
  }), [leaderboardMode, leaderboardSort, boardModsOnly, activeMods]);

  s.scrollToMapRef = useRef(null);
  Object.assign(s, useSelectionAudio(s));
  s.selectedSongDifficulty = useOwnAudioReplay(s);

  s.filteredMaps = useMapSorting(
    s.mapsForRender, s.searchQuery, s.sortBy, s.selectedCollection, s.multiplayerMode,
    s.freeplayMapsetId, s.collections
  ).filteredMaps;

  Object.assign(s, useSelectionHelpers(s));
  Object.assign(s, useEventHandlers(s));

  useScoreManagement(s);
  useMapLoading(s);
  useEscapeToMenu(s);
  useRedrawTriggers(s);
  useLibraryRefresh(s.maps, s.setMaps);
  useSelectionObservability(s);
  useSelectionShortcuts(s);
  useScrollEffects(s);

  // The resize handler reads the current values through this ref
  s.resizeStateRef = useRef(s);
  s.resizeStateRef.current = s;
  useCanvasInitialization(s);

  useSelectedBackground(s.selectedMap, s.selectedSongDifficulty, s.backgroundImage, s.setBackgroundImage);
  useEventListeners(s);
  useSelectionRender(s);

  return <SelectionScreenView {...s} />;
};

export default MapSelectionScreen;
