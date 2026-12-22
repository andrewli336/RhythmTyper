import { useCallback, useState } from 'react';
import { getPanelYPosition } from '../uiScaling';
import TopBar from '../shared/TopBar';
import { soundManager } from "../../core/managers/soundManager";
import LoginModal from '../shared/LoginModal';
import MapLeaderboard from '../features/mapInfo/MapLeaderboard';
import MapComments from '../features/mapInfo/MapComments';
import { hasLeaderboard } from '../../../shared/mapStatus';
import { useAnchoredMenu } from '../../hooks/useAnchoredMenu';
import { useMapInfoData } from '../../hooks/mapInfo/useMapInfoData';
import { useAudioPreview } from '../../hooks/mapInfo/useAudioPreview';
import { useMapActions } from '../../hooks/mapInfo/useMapActions';
import { useMapComments } from '../../hooks/mapInfo/useMapComments';
import { useEntryState } from '../../hooks/navigation/useEntryState';
import { audioManager } from '../../core/managers/audioManager';
import styles from '../features/mapInfo/MapInfoScreen.module.css';
import headerStyles from '../features/mapInfo/MapInfoHeader.module.css';
import { Icon } from '../shared/Icon';
import { queryClient } from '../../core/query/queryClient';
import { mapsetIdFromPath } from '../../core/navigation/navigationStack';
import { mapFavoritersQuery } from '../../core/query/mapInfo';
import MapInfoTab from '../features/mapInfo/MapInfoTab';
import MapInfoDialogs from '../features/mapInfo/MapInfoDialogs';
import MapHeaderInfo from '../features/mapInfo/MapHeaderInfo';
import MapHeaderActions from '../features/mapInfo/MapHeaderActions';
import type { MouseEvent } from 'react';
import type { MapInfoInput } from '../../hooks/mapInfo/useMapInfoData';
import type { MapHeaderInfoProps } from '../features/mapInfo/MapHeaderInfo';
import type { FollowersCursor } from '../../core/query/profile';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo, GoBack } from '../../hooks/navigation/useNavigation';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';

interface MapInfoScreenProps {
  onNavigate: NavigateTo;
  user: SessionUser | null;
  mapData: MapInfoInput;
  isAdmin?: boolean;
  onMapDownloaded?: () => void;
  goBack: GoBack;
}

const MapInfoScreen = ({ onNavigate, user, mapData, isAdmin = false, onMapDownloaded, goBack }: MapInfoScreenProps) => {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } = useKeyboardCustomization();
  // The tab is saved on the stack entry, so coming back reopens it
  // The login modal isn't saved, so it doesn't reopen
  const [savedTab, setActiveTab] = useEntryState('tab', 'info');
  const [showLoginModal, setShowLoginModal] = useState(false);
  // Which difficulty Edit opens: whichever one the leaderboard tab is showing
  const [leaderboardDifficulty, setLeaderboardDifficulty] = useState<string | null>(null);

  const {
    map, patchMap, isDownloaded, setIsDownloaded, isFavorited, setIsFavorited,
    downloadProgress
  } = useMapInfoData(mapData, user);
  // A saved leaderboard tab has nothing to show once the map has no leaderboard
  const activeTab = savedTab === 'leaderboard' && !hasLeaderboard(map?.status) ? 'info' : savedTab;

  const {
    isPlayingPreview, previewProgress, togglePreview, stopPreview
  } = useAudioPreview(map);

  const {
    openDialog, setOpenDialog, closeDialog, isDeleting, handlePlay, changeStatus,
    handleDelete, handleEdit, toggleFavorite
  } = useMapActions({
    map: map!, patchMap, isDownloaded, setIsDownloaded, isFavorited, setIsFavorited, user,
    isAdmin, onNavigate, onMapDownloaded, stopPreview, leaderboardDifficulty
  });

  const commentsHook = useMapComments(map, user);
  const { comments, commentsLoaded } = commentsHook;

  // goBack() only goes to the parent screen, browse, when the page was opened from a link
  const handleBack = useCallback(() => {
    audioManager.playButtonsound();
    stopPreview();
    goBack();
  }, [stopPreview, goBack]);

  // The favourites context menu, attached to the header's icon buttons
  const { menu: favoritesMenu, anchorRef: headerIconButtonsRef, openAt: openFavoritesMenu, close: closeFavoritesMenu } = useAnchoredMenu<HTMLDivElement>();

  const handleFavoriteContextMenu = useCallback((e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!map?.mapsetId) return;
    openFavoritesMenu(e);
  }, [map?.mapsetId, openFavoritesMenu]);

  const fetchFavoritesPage = useCallback<MapHeaderInfoProps['fetchFavoritesPage']>(
    (cursor: FollowersCursor | null) => queryClient.fetchQuery(mapFavoritersQuery(map?.mapsetId, cursor)),
    [map?.mapsetId]
  );

  const topBar = (
    <>
      <TopBar onColorSkinOpen={openColorSkin} onCustomLayoutOpen={openCustomLayout} onNavigate={onNavigate} onAuthOpen={() => setShowLoginModal(true)} currentScreen="mapInfo" user={user} />
      {keyboardModals}
    </>
  );

  const openProfile = (userId: string) => {
    soundManager.playButtonsound();
    onNavigate('profile', { userId });
  };

  if (!map) {
    const isLoadingFromUrl = Boolean(mapsetIdFromPath(window.location.pathname));
    return (
      <>
        {topBar}
        <div className={styles.container} style={{ paddingTop: `${getPanelYPosition()}px` }}>
          <div className={styles.errorMessage}>
            {isLoadingFromUrl ? 'Loading map...' : 'No map data available'}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {topBar}
      <div className={styles.container} style={{ paddingTop: `${getPanelYPosition()}px` }}>
        {(map.backgroundFiles && map.backgroundFiles.length > 0) || map.backgroundImageUrl ? (
          <div className={styles.backgroundContainer} style={{ top: `${getPanelYPosition()}px` }}>
            <img
              src={map.backgroundImageUrl || map.backgroundFiles![0]!.url}
              alt=""
              className={styles.backgroundImage}
            />
            <div className={styles.backgroundOverlay} />
          </div>
        ) : null}

        <div className={styles.content}>
          <button className={styles.backButton} onClick={handleBack}>
            <Icon name="arrow-left" size={16} /> Back
          </button>

          <div className={headerStyles.header}>
            <MapHeaderInfo
              map={map}
              onNavigate={onNavigate}
              downloadProgress={downloadProgress}
              isDownloaded={isDownloaded}
              onPlay={handlePlay}
              isFavorited={isFavorited}
              toggleFavorite={toggleFavorite}
              handleFavoriteContextMenu={handleFavoriteContextMenu}
              headerIconButtonsRef={headerIconButtonsRef}
              favoritesMenu={favoritesMenu}
              fetchFavoritesPage={fetchFavoritesPage}
              closeFavoritesMenu={closeFavoritesMenu}
            />

            <MapHeaderActions
              map={map}
              user={user}
              isAdmin={isAdmin}
              isPlayingPreview={isPlayingPreview}
              previewProgress={previewProgress}
              togglePreview={togglePreview}
              setOpenDialog={setOpenDialog}
              onEdit={handleEdit}
            />
          </div>

          <div className={styles.tabs}>
            <button
              className={`${styles.tab} ${activeTab === 'info' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('info')}
            >
              Info
            </button>
            {hasLeaderboard(map.status) && (
              <button
                className={`${styles.tab} ${activeTab === 'leaderboard' ? styles.activeTab : ''}`}
                onClick={() => setActiveTab('leaderboard')}
              >
                Leaderboard
              </button>
            )}
            <button
              className={`${styles.tab} ${activeTab === 'comments' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('comments')}
            >
              Comments{commentsLoaded ? ` (${comments.length >= 50 ? '50+' : comments.length})` : ''}
            </button>
          </div>

          <div className={styles.tabContent}>
            {activeTab === 'info' && <MapInfoTab map={map} />}

            {activeTab === 'leaderboard' && (
              <div className={styles.leaderboardContent}>
                <MapLeaderboard
                  mapId={map.mapsetId}
                  defaultDifficulty={map.difficulties?.[0]?.name || 'Normal'}
                  onDifficultyChange={setLeaderboardDifficulty}
                  status={map.status}
                  onUserClick={openProfile}
                />
              </div>
            )}

            {activeTab === 'comments' && (
              <MapComments
                {...commentsHook}
                user={user}
                isAdmin={isAdmin}
                onUserClick={openProfile}
              />
            )}
          </div>
        </div>

        <MapInfoDialogs
          map={map}
          openDialog={openDialog}
          onClose={closeDialog}
          onChangeStatus={changeStatus}
          onDelete={handleDelete}
          isDeleting={isDeleting}
        />

        <LoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
        />
      </div>
    </>
  );
};

export default MapInfoScreen;
