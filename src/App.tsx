import { useState, useEffect, useRef, useCallback, useSyncExternalStore, Suspense } from "react";
import './lib/utils/ui/fontLoader';
import navigationStack from './core/navigation/navigationStack';
import { applyScreenTransition } from './core/navigation/screenTransition';
import { startReplay } from './core/play/startReplay';
import styles from './App.module.css';
import ErrorBoundary from "./ui/shared/ErrorBoundary";
import MainMenu from "./ui/screens/MainMenu";
import ProfileScreen from "./ui/screens/ProfileScreen";
import LeaderboardScreen from "./ui/screens/LeaderboardScreen";
import MapSelectionScreen from "./ui/screens/MapSelectionScreen";
import ScoreDetailsScreen from "./ui/screens/ScoreDetailsScreen";
import MapBrowseScreen from "./ui/screens/MapBrowseScreen";
import MapInfoScreen from "./ui/screens/MapInfoScreen";
import MultiplayerLobbyScreen from "./ui/screens/MultiplayerLobbyScreen";
import MultiplayerRoomScreen from "./ui/screens/MultiplayerRoomScreen";
import { getCurrentVersions } from "./core/systems/formulas/calculator";
import { SkinProvider } from "./ui/shared/SkinProvider";
import { offlineDetector } from "./core/services/offlineDetector";

import { useNavigation } from "./hooks/navigation/useNavigation";
import { useUrlRouting } from "./hooks/navigation/useUrlRouting";
import { useBackgroundMusic } from "./hooks/audio/useBackgroundMusic";
import { useMapPreloading } from "./hooks/maps/useMapPreloading";
import { useAuthState } from "./hooks/auth/useAuthState";
import { useScrollMemory } from "./hooks/navigation/useScrollMemory";
import { useNavDebugHandle } from "./hooks/navigation/useNavDebugHandle";
import { useMultiplayerRoomCodeSync } from "./hooks/app/useMultiplayerRoomCodeSync";
import { useStartMapHandle } from "./hooks/app/useStartMapHandle";
import { useDeepLinkMapInfo } from "./hooks/app/useDeepLinkMapInfo";
import { usePageMetaTags } from "./hooks/app/usePageMetaTags";
import { useDiscordStatus } from "./hooks/app/useDiscordStatus";
import { lazyScreen } from "./ui/shared/lazyScreen";
import type { Screen, NavigationParams } from './core/navigation/navigationStack';
import type { ScreenTransitionContext } from './core/navigation/screenTransition';
import type { ReplayData, ReplayMapSelection, ReplayNav } from './core/play/startReplay';
import type { GameAssets } from './core/systems/maps/assetPreloader';
import type { PageMetaData } from './lib/utils/ui/metaTags';
import type { OnUserDataLoaded } from './hooks/profile/useProfileData';
import type { MapInfoInput } from './hooks/mapInfo/useMapInfoData';
import type { GameScreenSelection } from './ui/screens/GameScreen';
import type { LoadingMapSelection } from './ui/screens/GameLoadingScreen';

// The map a play starts from (song select, a replay, a room
// or window.startMap), read by the loading and game screens
type SelectedMap = GameScreenSelection & LoadingMapSelection;

// The editor and play screens load when they're needed (see lazyScreen)
const [MapEditor, prefetchEditor] = lazyScreen(() => import("./ui/screens/MapEditor"));
const [GameScreen, prefetchGameScreen] = lazyScreen(() => import("./ui/screens/GameScreen"));
const [GameLoadingScreen, prefetchGameLoadingScreen] = lazyScreen(() => import("./ui/screens/GameLoadingScreen"));
const prefetchPlayScreens = () => {
  prefetchGameLoadingScreen().catch((error) => console.error(error));
  prefetchGameScreen().catch((error) => console.error(error));
  prefetchEditor().catch((error) => console.error(error));
};

// Bound once, since a new subscribe function every render makes React resubscribe
const subscribeNavigation = navigationStack.subscribe.bind(navigationStack);
const navigationSnapshot = navigationStack.getSnapshot.bind(navigationStack);

if (__DEV__) {
  await import("./lib/admin/adminDebug");
}

function App() {
  useEffect(() => {
    void offlineDetector.checkHealth();
    getCurrentVersions().catch(error => console.error(error));
    const prefetchTimer = setTimeout(prefetchPlayScreens, 2000);
    return () => clearTimeout(prefetchTimer);
  }, []);

  // The navigation stack is the source of where we are, so don't keep a copy in state
  const { screen: currentScreen, params: navigationData } = useSyncExternalStore(subscribeNavigation, navigationSnapshot);

  const [selectedMap, setSelectedMap] = useState<SelectedMap | null>(null);
  const [loadedAssets, setLoadedAssets] = useState<GameAssets | null>(null);
  const [gameReady, setGameReady] = useState(false);
  const [replayData, setReplayData] = useState<ReplayData | null>(null);
  const [mapInfoData, setMapInfoData] = useState<NavigationParams | null>(null);
  const [gameSessionId, setGameSessionId] = useState(0);
  const [multiplayerRoomCode, setMultiplayerRoomCode] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [profileUserData, setProfileUserData] = useState<PageMetaData['user']>(null);
  const [profileStats, setProfileStats] = useState<PageMetaData['playerStats']>(null);

  // Stable, since navigateTo depends on it
  const clearMessages = useCallback(() => {
    setError("");
    setSuccess("");
  }, []);

  const { user, loading, isAdmin } = useAuthState();

  const { menuMap, setMenuMap } = useBackgroundMusic(currentScreen);

  const {
    preloadedMaps, clearPreloadedMaps, refreshPreloadedMaps
  } = useMapPreloading(currentScreen, menuMap);

  // A screen transition depends only on which screen we leave and which we enter
  // It runs for in-app navigation and for browser Back, and reads a ref so neither sees an old map
  const currentScreenRef = useRef(currentScreen);
  currentScreenRef.current = currentScreen;
  const transitionCtx = useRef<ScreenTransitionContext>(null);
  transitionCtx.current = { selectedMap, menuMap, setGameSessionId, setGameReady };
  const applyTransition = useCallback(
    (from: Screen, to: Screen) => applyScreenTransition(from, to, transitionCtx.current!),
    []
  );

  const { navigateTo, goBack } = useNavigation({
    currentScreen, setMapInfoData, setReplayData, clearMessages, applyTransition
  });

  useUrlRouting({
    setMapInfoData, applyTransition, currentScreenRef
  });

  useScrollMemory();

  useNavDebugHandle(currentScreen, navigationData);

  useMultiplayerRoomCodeSync(navigationData, currentScreen, setMultiplayerRoomCode);

  const handleSelectMap = (selection: SelectedMap) => {
    setSelectedMap(selection);
    setReplayData(null);
  };

  useStartMapHandle(navigateTo, handleSelectMap);

  const handleStartReplay = useCallback(async (nav: ReplayNav) => {
    const result: { error?: string; replayData?: ReplayData; mapSelection?: ReplayMapSelection } = await startReplay(nav);
    // Stay on the screen that asked for the replay and show an alert, like song select does
    // The error state can't be used here because it only shows on the main menu
    if (result.error) {
      alert(result.error);
      return;
    }
    setReplayData(result.replayData!);
    // Its difficulty falls back to the map's first one, and a stored map always has one
    setSelectedMap(result.mapSelection as SelectedMap);
    navigateTo('loading');
  }, [navigateTo]);

  // A play's video frames and hitsounds belong to the game screen, so leaving it frees them
  // The song stays loaded in audioManager because song select may still play it
  useEffect(() => {
    if (currentScreen === 'game' || currentScreen === 'loading' || !loadedAssets) return;
    const video = loadedAssets.videoElement;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    setLoadedAssets(null);
  }, [currentScreen, loadedAssets]);

  useDeepLinkMapInfo(currentScreen, mapInfoData, setMapInfoData as Parameters<typeof useDeepLinkMapInfo>[2]);

  usePageMetaTags(currentScreen, profileUserData, profileStats, mapInfoData as PageMetaData | null);

  useDiscordStatus(currentScreen);

  const handleProfileDataLoaded = useCallback<OnUserDataLoaded>((userData, stats) => {
    setProfileUserData(userData);
    setProfileStats(stats);
  }, []);

  const renderScreen = () => {
    // Keep song select mounted (hidden) under loading so it doesn't flash from a remount
    if (currentScreen === 'mapSelection' || currentScreen === 'loading' || currentScreen === 'game') {
      // Only when song select started the load, or a hidden
      // mount would start its map's music over the loading one
      const keepSelectionMounted = currentScreen === 'mapSelection' ||
        (currentScreen === 'loading' && navigationStack.current()?.screen === 'mapSelection');
      return (
        <>
          {keepSelectionMounted && (
            <div style={{ display: currentScreen === 'mapSelection' ? 'block' : 'none' }}>
              <MapSelectionScreen
                onNavigate={navigateTo}
                onSelectMap={handleSelectMap}
                onMenuMapChange={setMenuMap}
                user={user}
                lastSelectedMap={selectedMap}
                isVisible={currentScreen === 'mapSelection'}
                navigationData={navigationData}
                menuMap={menuMap}
                onStartReplay={handleStartReplay}
                preloadedMaps={preloadedMaps}
                onMapDeleted={clearPreloadedMaps}
                onMapDownloaded={refreshPreloadedMaps}
                multiplayerRoomCode={multiplayerRoomCode}
              />
            </div>
          )}
          {/* Keep the loading screen up until the game is ready */}
          {(currentScreen === 'loading' || (currentScreen === 'game' && !gameReady)) && (
            <GameLoadingScreen
              mapSelection={selectedMap}
              onLoadingComplete={setLoadedAssets}
              onNavigate={navigateTo}
              replayData={replayData}
            />
          )}
          {/* Mount the game screen when we navigate to it, but keep it hidden until it's ready */}
          {currentScreen === 'game' && loadedAssets && (
            <div style={{ display: gameReady ? 'block' : 'none' }}>
              <GameScreen
                key={gameSessionId}
                onNavigate={navigateTo}
                selectedMap={selectedMap}
                loadedAssets={loadedAssets}
                user={user}
                replayData={replayData}
                navigationData={navigationData}
                onReady={() => setGameReady(true)}
                multiplayerRoomCode={multiplayerRoomCode}
              />
            </div>
          )}
        </>
      );
    }

    switch (currentScreen) {
      case "editor":
        return <MapEditor onNavigate={navigateTo} user={user} navigationData={navigationData} />;
      case "profile":
        // Keyed by whose profile it is, otherwise the tabs keep the previous player's state
        return <ProfileScreen
          key={navigationData?.userId || user?.uid || "self"}
          onNavigate={navigateTo}
          goBack={goBack}
          user={user}
          targetUserId={navigationData?.userId}
          onUserDataLoaded={handleProfileDataLoaded}
        />;
      case "scoreDetails":
        return <ScoreDetailsScreen
          onNavigate={navigateTo}
          user={user}
          goBack={goBack}
          scoreId={navigationData?.scoreId}
          navigationData={navigationData}
        />;
      case "leaderboards":
        // Clicking a new rank remounts it on that page, even from the rankings
        return <LeaderboardScreen key={(navigationData?.focusAt as number | undefined) || 'rankings'} onNavigate={navigateTo} goBack={goBack} user={user} navigationData={navigationData} />;
      case "browse":
        return <MapBrowseScreen
          onNavigate={navigateTo}
          goBack={goBack}
          user={user}
          onMapDownloaded={refreshPreloadedMaps}
        />;
      case "mapInfo":
        return <MapInfoScreen
          onNavigate={navigateTo}
          user={user}
          mapData={mapInfoData as MapInfoInput}
          isAdmin={isAdmin}
          onMapDownloaded={refreshPreloadedMaps}
          goBack={goBack}
        />;
      case "multiplayerLobby":
        return <MultiplayerLobbyScreen
          onNavigate={navigateTo}
          user={user}
        />;
      case "multiplayerRoom":
        return <MultiplayerRoomScreen
          onNavigate={navigateTo}
          onSelectMap={handleSelectMap}
          user={user}
          roomCode={multiplayerRoomCode}
          showResults={navigationData?.showResults as boolean | undefined}
        />;
      case "menu":
      default:
        return (
          <MainMenu
            user={user}
            onNavigate={navigateTo}
            error={error}
            success={success}
            setError={setError}
            setSuccess={setSuccess}
          />
        );
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Loading...</div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <SkinProvider>
        <div className={styles.container}>
          <Suspense fallback={null}>
            {renderScreen()}
          </Suspense>
        </div>
      </SkinProvider>
    </ErrorBoundary>
  );
}

export default App;