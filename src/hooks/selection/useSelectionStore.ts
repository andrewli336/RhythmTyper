import { useState, useEffect, useRef, useCallback } from 'react';
import { getSelectionView } from '../../ui/features/selection/selectionView';
import { BOARD_SORT_OPTIONS } from '../../ui/features/selection/selectionConstants';
import { lastBackgroundImage } from './useSelectedBackground';
import { setCanvasInputFocused } from '../../lib/utils/ui/canvasInputFocus';
import type { ModDefinition } from '../../core/systems/mods/modsSystem';
import type { BoardSort, MapSortBy } from '../../ui/features/selection/selectionConstants';
import type { RandomHistoryId } from '../../ui/features/selection/selectionHelpers';
import type { HoverTarget } from '../../ui/features/selection/hitTest';
import type { SelectionBoardRow } from './useScoreManagement';
import type { SelectionContextMenu } from './usePointerInput';
import type { ListEntry } from './useMapSorting';
import type { SelectionMap } from './selectionScope';

export type LeaderboardMode = 'global' | 'local';
// The canvas's only text input
type FocusedInput = 'search';

// Song select's own state
// Search, sort and scroll come back with the navigation entry
// The board's mode, sort and mods filter, and the collection, are kept in localStorage
const saved = (key: string): string | null => localStorage.getItem(key);

export const useSelectionStore = (preloadedMaps: SelectionMap[] | null | undefined) => {
  const view = getSelectionView();
  const hasPreloaded = !!preloadedMaps?.length;

  // The canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [ctx, setCtx] = useState<CanvasRenderingContext2D | null>(null);
  const [forceRenderKey, setForceRenderKey] = useState(0);

  // The library
  const [maps, setMaps] = useState<SelectionMap[]>(hasPreloaded ? preloadedMaps! : []);
  const [loading, setLoading] = useState(!hasPreloaded);
  const [error, setError] = useState('');
  const [isInitialRenderComplete, setIsInitialRenderComplete] = useState(hasPreloaded);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(lastBackgroundImage);
  const [uploadedMapId, setUploadedMapId] = useState<string | null>(null);
  const [lastRefreshTime, setLastRefreshTime] = useState(Date.now);

  // The map is held by identity, since the list re-sorts under it
  // The difficulty is an index into the list as drawn, worked out from diffId
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null);
  const [selectedDifficulty, setSelectedDifficulty] = useState(0);
  const [isDifficultyReadyToPlay, setIsDifficultyReadyToPlay] = useState(false);
  const [activeMods, setActiveMods] = useState<(ModDefinition | undefined)[]>([]);
  const [randomHistory, setRandomHistory] = useState<RandomHistoryId[]>([]);
  const selectDifficulty = useCallback((diffIndex: number) => {
    setSelectedDifficulty(diffIndex);
    setIsDifficultyReadyToPlay(true);
  }, []);

  // The previous values tell the scroll effects which one changed
  const [searchQuery, setSearchQuery] = useState(() => view?.searchQuery || '');
  // localStorage holds whatever was last saved there, and we trust it to be one of the sorts
  const [sortBy, setSortBy] = useState<MapSortBy>(() => view?.sortBy || (saved('mapSortBy') as MapSortBy | null) || 'date');
  const [selectedCollection, setSelectedCollection] = useState<string | null>(() => saved('mapSelectedCollection') || null);
  const previousSearchRef = useRef(searchQuery);
  const previousSortRef = useRef(sortBy);
  const previousCollectionRef = useRef(selectedCollection);

  // Scrolling
  const [scrollOffset, setScrollOffset] = useState(view?.scrollOffset ?? 0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [shouldRecenterScroll, setShouldRecenterScroll] = useState(false);
  const scrollOffsetRef = useRef(scrollOffset);
  useEffect(() => { scrollOffsetRef.current = scrollOffset; }, [scrollOffset]);

  // The leaderboard
  const [leaderboardMode, setLeaderboardMode] = useState<LeaderboardMode>(() => (saved('leaderboardMode') === 'local' ? 'local' : 'global'));
  const [leaderboardSort, setLeaderboardSort] = useState<BoardSort>(() => {
    const sort = saved('leaderboardSort');
    return BOARD_SORT_OPTIONS.some(option => option.value === sort) ? sort as BoardSort : 'score';
  });
  // Only plays with exactly the selected mods
  const [boardModsOnly, setBoardModsOnly] = useState(() => saved('leaderboardModsOnly') === 'true');
  const [showBoardSortDropdown, setShowBoardSortDropdown] = useState(false);
  const [leaderboardScores, setLeaderboardScores] = useState<SelectionBoardRow[]>([]);
  const [leaderboardScrollOffset, setLeaderboardScrollOffset] = useState(0);
  const [scoresLoading, setScoresLoading] = useState(false);
  const [scoresError, setScoresError] = useState('');

  // Menus, overlays and focus
  const [hoveredElement, setHoveredElement] = useState<HoverTarget | null>(null);
  const [focusedInput, setFocusedInput] = useState<FocusedInput | null>(null);
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showCollectionDropdown, setShowCollectionDropdown] = useState(false);
  const [showMods, setShowMods] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showScoreOverlay, setShowScoreOverlay] = useState(false);
  const [selectedScore, setSelectedScore] = useState<SelectionBoardRow | null>(null);
  const [contextMenu, setContextMenu] = useState<SelectionContextMenu | null>(null);
  const [showCollections, setShowCollections] = useState(false);
  const [collectionsMap, setCollectionsMap] = useState<ListEntry | null>(null);

  useEffect(() => {
    if (preloadedMaps?.length && maps.length === 0) {
      setMaps(preloadedMaps);
      setLoading(false);
      setIsInitialRenderComplete(true);
    }
  }, [preloadedMaps, maps.length]);

  useEffect(() => { localStorage.setItem('mapSortBy', sortBy); }, [sortBy]);
  useEffect(() => {
    if (selectedCollection) localStorage.setItem('mapSelectedCollection', selectedCollection);
    else localStorage.removeItem('mapSelectedCollection');
  }, [selectedCollection]);
  useEffect(() => { localStorage.setItem('leaderboardMode', leaderboardMode); }, [leaderboardMode]);
  useEffect(() => { localStorage.setItem('leaderboardSort', leaderboardSort); }, [leaderboardSort]);
  useEffect(() => { localStorage.setItem('leaderboardModsOnly', String(boardModsOnly)); }, [boardModsOnly]);

  // The fullscreen keybind reads this so it can ignore keys typed into a canvas input
  useEffect(() => {
    setCanvasInputFocused(focusedInput !== null);
    return () => setCanvasInputFocused(false);
  }, [focusedInput]);

  return {
    canvasRef, canvas, setCanvas, ctx, setCtx, forceRenderKey, setForceRenderKey,
    maps, setMaps, loading, setLoading, error, setError, isInitialRenderComplete,
    setIsInitialRenderComplete, backgroundImage, setBackgroundImage, uploadedMapId,
    setUploadedMapId, lastRefreshTime, setLastRefreshTime,
    selectedMapId, setSelectedMapId, selectedDifficulty, setSelectedDifficulty,
    isDifficultyReadyToPlay, selectDifficulty, activeMods, setActiveMods, randomHistory,
    setRandomHistory,
    searchQuery, setSearchQuery, sortBy, setSortBy, selectedCollection, setSelectedCollection,
    previousSearchRef, previousSortRef, previousCollectionRef,
    scrollOffset, setScrollOffset, isAnimating, setIsAnimating, shouldRecenterScroll,
    setShouldRecenterScroll, scrollOffsetRef,
    leaderboardMode, setLeaderboardMode, leaderboardSort, setLeaderboardSort, boardModsOnly,
    setBoardModsOnly, showBoardSortDropdown, setShowBoardSortDropdown, leaderboardScores,
    setLeaderboardScores, leaderboardScrollOffset, setLeaderboardScrollOffset, scoresLoading,
    setScoresLoading, scoresError, setScoresError,
    hoveredElement, setHoveredElement, focusedInput, setFocusedInput, showSortDropdown,
    setShowSortDropdown, showCollectionDropdown, setShowCollectionDropdown, showMods,
    setShowMods, showLoginModal, setShowLoginModal, showScoreOverlay, setShowScoreOverlay,
    selectedScore, setSelectedScore, contextMenu, setContextMenu, showCollections,
    setShowCollections, collectionsMap, setCollectionsMap
  };
};

export type SelectionStore = ReturnType<typeof useSelectionStore>;
