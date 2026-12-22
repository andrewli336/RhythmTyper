import { useState, useEffect, useRef, memo, useMemo } from 'react';
import { useInfiniteQuery, useQuery, keepPreviousData } from '@tanstack/react-query';
import { useBrowseFilters } from '../../hooks/browse/useBrowseFilters';
import { getPanelYPosition } from '../uiScaling';
import TopBar from '../shared/TopBar';
import LoginModal from '../shared/LoginModal';
import BrowseHeader from '../features/browse/BrowseHeader';
import MapGrid from '../features/browse/MapGrid';
import { useBrowseAudioPreview } from '../../hooks/browse/useBrowseAudioPreview';
import { useDownloadManager } from '../../hooks/browse/useDownloadManager';
import { audioManager } from "../../core/managers/audioManager";
import { eventBus, EVENTS } from "../../lib/utils/eventBus";
import { useEscapeToBack } from "../../hooks/navigation/useEscapeToBack";
import { isMapDownloaded } from "../../core/systems/maps/mapDownload";
import api from "../../core/services/api";
import { offlineDetector } from "../../core/services/offlineDetector";
import { browseQuery } from "../../core/query/mapInfo";
import { updateBrowseLists } from "../../core/query/mapWrites";
import { userFavoritesQuery } from "../../core/query/social";
import { useOverlay } from "../../hooks/mapInfo/useOverlay";
import { useSettingsCategories } from '../../hooks/useSetting';
import styles from './MapBrowseScreen.module.css';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';
import type { MouseEvent } from 'react';
import type { BrowseCard } from "../../core/query/browseRequest";
import type { BrowseCardMap } from '../features/browse/BrowseMapCard';
import type { DownloadComplete } from '../../hooks/browse/useDownloadManager';
import type { SessionUser } from "../../core/services/auth";
import type { NavigateTo, GoBack } from "../../hooks/navigation/useNavigation";
import type { NavigationParams, Screen } from "../../core/navigation/navigationStack";

// What's changed in the library since a card was fetched
interface LocalChange {
  isDownloaded?: boolean;
}

interface MapBrowseScreenProps {
  onNavigate: NavigateTo;
  goBack: GoBack;
  user: SessionUser | null;
  onMapDownloaded: () => unknown;
}

const NO_MAPS: BrowseCard[] = [];

const MapBrowseScreen = ({ onNavigate, goBack, user, onMapDownloaded }: MapBrowseScreenProps) => {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } =
    useKeyboardCustomization();
  const uiScale = useSettingsCategories('ui').ui.scale;

  const {
    statusFilter, setStatusFilter, keysFilter, setKeysFilter, showExplicit, setShowExplicit,
    languageFilter, setLanguageFilter, sortBy, setSortBy,
    favoritesOnly, setFavoritesOnly, unplayedOnly, setUnplayedOnly,
    recommendedOnly, setRecommendedOnly, favoritesOf, unplayedBy, recommendedFor,
  } = useBrowseFilters(user);

  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');

  // The query in the same shape as browseParams, which is also the list's query key
  // So a new filter goes both here and in browseParams
  const filters = useMemo(() => ({
    search: debouncedSearchQuery, status: statusFilter, keys: keysFilter, sortBy, language: languageFilter,
    showExplicit, unplayedBy, recommendedFor, favoritesOf,
  }), [debouncedSearchQuery, statusFilter, keysFilter, sortBy, languageFilter, showExplicit, unplayedBy, recommendedFor, favoritesOf]);

  // Each filter set keeps its list for the session, and
  // the old list stays dimmed until a new one arrives
  const browse = useInfiniteQuery({ ...browseQuery(filters), placeholderData: keepPreviousData });
  const pages = browse.data?.pages;
  const serverMaps = useMemo(() => (pages ? pages.flatMap(page => page.maps) : NO_MAPS), [pages]);
  const recommendedRange = pages?.[0]?.recommendedRange ?? null;
  const hasMore = browse.hasNextPage;
  const loadingMore = browse.isFetchingNextPage;
  const fetchingFresh = browse.isFetching && !loadingMore && (browse.isPending || browse.isPlaceholderData);
  const rateLimited = browse.error && (browse.error as Error & { status?: number }).status === 429;
  const error = rateLimited ? 'Too many requests. Please wait a moment before refreshing.'
    : browse.error ? 'Failed to load maps. Please try again.' : null;

  // Changes since the list was fetched, from downloads or library edits
  // It holds { isDownloaded } by mapsetId
  const [localChanges, setLocalChanges] = useState<Record<string, LocalChange>>({});
  const maps = useMemo(() => serverMaps.map(b => (
    localChanges[b.mapsetId] ? { ...b, ...localChanges[b.mapsetId] } : b
  )), [serverMaps, localChanges]);

  const loading = fetchingFresh && maps.length === 0;
  const isSearching = fetchingFresh && maps.length > 0;

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Text that's typed but not searched yet, while the debounce waits
  // Once the search runs, fetchingFresh does the dimming
  const isSearchPending = searchQuery !== debouncedSearchQuery;
  const mapsRef = useRef(maps);

  // The hearts: the player's favourites, with any toggle shown on top until they refetch
  const favoritesQuery = userFavoritesQuery(user?.uid);
  const favorites = useQuery({ ...favoritesQuery, enabled: favoritesQuery.enabled && !offlineDetector.isOffline() });
  const [favoriteToggles, setFavoriteToggles] = useOverlay<Record<string, boolean>>(favorites.dataUpdatedAt, user?.uid ?? null);
  const userFavorites = useMemo(() => {
    const ids = new Set<string>(user?.uid ? (favorites.data?.favorites?.map(f => f.mapsetId) || []) : []);
    for (const [mapsetId, on] of Object.entries(favoriteToggles || {})) {
      if (on) ids.add(mapsetId); else ids.delete(mapsetId);
    }
    return ids;
  }, [user?.uid, favorites.data, favoriteToggles]);

  const { previewingMapId, previewProgress, toggleAudioPreview, stopAudioPreview } = useBrowseAudioPreview();
  const { downloadProgress, handleDownload } = useDownloadManager();

  useEffect(() => {
    mapsRef.current = maps;
  }, [maps]);

  useEffect(() => {
    if (!searchQuery) {
      setDebouncedSearchQuery('');
      return;
    }
    const timeout = setTimeout(() => setDebouncedSearchQuery(searchQuery), 500);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  // A new set of filters starts back at the top
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    if (prevFiltersRef.current === filters) return;
    prevFiltersRef.current = filters;
    window.scrollTo(0, 0);
  }, [filters]);

  // The library can change under a cached list, from downloads or deletes in song select
  // So read it again when the list changes and every 2s
  useEffect(() => {
    let cancelled = false;
    const checkDownloadStatus = async () => {
      const changed: Record<string, boolean> = {};
      await Promise.all(
        mapsRef.current.map(async map => {
          if (!map.isOnline) return;
          const downloaded = await isMapDownloaded(map.mapsetId);
          if (downloaded !== map.isDownloaded) changed[map.mapsetId] = downloaded;
        })
      );

      // Applied to the current changes, not the snapshot, so changes made at the same time aren't lost
      if (!cancelled && Object.keys(changed).length > 0) {
        setLocalChanges(prev => {
          const next = { ...prev };
          for (const [mapsetId, isDownloaded] of Object.entries(changed)) {
            next[mapsetId] = { ...next[mapsetId], isDownloaded };
          }
          return next;
        });
      }
    };

    void checkDownloadStatus();
    const interval = setInterval(checkDownloadStatus, 2000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [serverMaps]);

  const { fetchNextPage } = browse;
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Starts loading the next page 500px before the end of the list comes into view
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !loadingMore && hasMore) void fetchNextPage();
    }, { rootMargin: '500px' });
    observer.observe(target);
    return () => observer.unobserve(target);
  }, [loadingMore, hasMore, fetchNextPage]);

  const handleMapClick = (map: BrowseCardMap) => {
    audioManager.playButtonsound();
    stopAudioPreview();
    onNavigate('mapInfo', { map });
  };

  useEscapeToBack(goBack, stopAudioPreview);

  const toggleFavorite = async (e: MouseEvent, map: BrowseCardMap) => {
    e.stopPropagation();

    if (!user) {
      alert('Please log in to favorite maps');
      return;
    }

    const wasAlreadyFavorited = userFavorites.has(map.mapsetId);
    const { mapsetId } = map;
    const shiftCount = (delta: number) => updateBrowseLists(b => (b.mapsetId === mapsetId
      ? { ...b, favoriteCount: Math.max(0, ((b.favoriteCount as number | undefined) || 0) + delta) }
      : b));

    // This shows until the refetch the toggle kicks off comes back with it
    setFavoriteToggles(prev => ({ ...prev, [mapsetId]: !wasAlreadyFavorited }));
    if (favoritesOnly && wasAlreadyFavorited) {
      updateBrowseLists(b => (b.mapsetId === mapsetId ? null : b), f => Boolean(f.favoritesOf));
    } else {
      shiftCount(wasAlreadyFavorited ? -1 : 1);
    }

    try {
      await api.toggleFavorite(mapsetId);
    } catch (error) {
      console.error(error);
      setFavoriteToggles(prev => ({ ...prev, [mapsetId]: wasAlreadyFavorited }));
      if (favoritesOnly && wasAlreadyFavorited) {
        void browse.refetch();
      } else {
        shiftCount(wasAlreadyFavorited ? 1 : -1);
      }
    }
  };

  const handleDownloadComplete: DownloadComplete = async (mapsetId) => {
    setLocalChanges(prev => ({
      ...prev,
      [mapsetId]: {
        ...prev[mapsetId],
        isDownloaded: true,
      }
    }));

    await onMapDownloaded();
    eventBus.emit(EVENTS.MAP_DOWNLOADED, { mapsetId });
  };

  const handleNavigateToMap = (map: BrowseCardMap) => {
    stopAudioPreview();
    onNavigate('mapSelection', {
      selectedMapId: map.mapsetId,
      fromScreen: 'browse'
    });
  };

  // The first load of a filter set shows the header disabled over a loading message,
  // with no modals mounted
  const initialLoad = loading && !isSearchPending;

  return (
    <>
      <TopBar
        onNavigate={(screen: Screen, data?: NavigationParams | null) => {
          stopAudioPreview();
          if (screen !== 'browse') window.scrollTo(0, 0);
          onNavigate(screen, data);
        }}
        onAuthOpen={() => setShowLoginModal(true)}
        onColorSkinOpen={openColorSkin}
        onCustomLayoutOpen={openCustomLayout}
        currentScreen="browse"
        user={user}
      />
      <div className={styles.container} style={{ paddingTop: `${getPanelYPosition()}px` }}>
        <BrowseHeader
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          keysFilter={keysFilter}
          setKeysFilter={setKeysFilter}
          showExplicit={showExplicit}
          setShowExplicit={setShowExplicit}
          languageFilter={languageFilter}
          setLanguageFilter={setLanguageFilter}
          sortBy={sortBy}
          setSortBy={setSortBy}
          favoritesOnly={favoritesOnly}
          setFavoritesOnly={setFavoritesOnly}
          unplayedOnly={unplayedOnly}
          recommendedOnly={recommendedOnly}
          setRecommendedOnly={setRecommendedOnly}
          recommendedRange={recommendedRange}
          setUnplayedOnly={setUnplayedOnly}
          isLoggedIn={!!user}
          disabled={initialLoad}
          uiScale={uiScale}
        />

        {initialLoad ? (
          <div className={styles.resultsCount} style={{ paddingTop: `${uiScale}rem`, paddingBottom: `${uiScale}rem`, fontSize: `${0.9 * uiScale}rem` }}>
            <div className={styles.loading} style={{ fontSize: `${1.5 * uiScale}rem` }}>Loading maps...</div>
          </div>
        ) : (
          <MapGrid
            maps={maps as BrowseCardMap[]}
            loading={loading}
            error={error}
            loadingMore={loadingMore}
            isSearchPending={isSearchPending}
            isSearching={isSearching}
            currentUser={user}
            userFavorites={userFavorites}
            previewingMapId={previewingMapId}
            previewProgress={previewProgress}
            downloadProgress={downloadProgress}
            onMapClick={handleMapClick}
            onTogglePreview={toggleAudioPreview}
            onToggleFavorite={toggleFavorite}
            onDownload={(map) => handleDownload(map, handleDownloadComplete)}
            onNavigateToMap={handleNavigateToMap}
            loadMoreRef={loadMoreRef}
            statusFilter={statusFilter}
            uiScale={uiScale}
          />
        )}
      </div>

      {!initialLoad && (
        <>
          <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />
          {keyboardModals}
        </>
      )}
    </>
  );
};

export default memo(MapBrowseScreen);
