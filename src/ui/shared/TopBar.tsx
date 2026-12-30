import { useState, useEffect, useRef, useCallback, useSyncExternalStore, type CSSProperties } from 'react';
import type { SessionUser } from '../../core/services/auth';
import type { VersionInfo } from '../../core/services/versionCheckService';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';
import type { LayoutEditData } from '../../hooks/settings/useKeyboardCustomization';
import { useRankCounter } from '../../hooks/profile/useRankCounter';
import { fullscreenOwner, onFullscreenOwnerChange, toggleFullscreen } from '../../core/services/gameFullscreen';

import { audioManager } from "../../core/managers/audioManager";
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import SettingsPanel from './settings/SettingsPanel';
import { onlinePlayersRtdb } from "../../core/services/onlinePlayersRtdb";
import { offlineDetector } from "../../core/services/offlineDetector";
import { versionCheckService } from "../../core/services/versionCheckService";
import { globalChat } from "../../core/services/globalChatService";
import { rankCache } from "../../core/query/rank";
import { rankingsTarget } from '../features/leaderboard/rankingsTarget';
import OfflineInfoModal from './topBar/OfflineInfoModal';
import UserListContextMenu from './UserListContextMenu';
import PlayerRow from './PlayerRow';
import TopBarUserStats from './topBar/TopBarUserStats';
import { useTopBarAvatar } from '../../hooks/profile/useTopBarAvatar';
import GlobalChatPanel from './topBar/GlobalChatPanel';
import { s } from '../uiScaling';
import { Icon } from './Icon';
import { useSettingsCategories } from '../../hooks/useSetting';
import styles from './TopBar.module.css';

const ONLINE_MENU_WIDTH = 230;

// Safari on iPhone doesn't support element fullscreen at all
const canFullscreen = typeof document !== 'undefined' &&
  !!(document.fullscreenEnabled || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled);

const EXIT_FULLSCREEN_TITLES = { game: 'Exit fullscreen (F11)', browser: 'Press F11 to exit fullscreen' };

// Module-level so UserListContextMenu, which refetches when they change, gets the same ones every time
const fetchOnlineUsersPage = async () => ({ users: await onlinePlayersRtdb.getOnlineUsers(), nextCursor: null });
const closeChat = () => globalChat.setOpen(false);

// Plays the button sound, then runs the action
const clicked = <A extends unknown[]>(action: (...args: A) => void) => (...args: A) => {
  audioManager.playButtonsound();
  action(...args);
};

// The navigation the bar can do (a screen's NavigateTo fits this)
type TopBarNavigate = (screen: Screen, data?: NavigationParams) => void;

interface TopBarProps {
  onNavigate: TopBarNavigate;
  onColorSkinOpen: () => void;
  onCustomLayoutOpen: (layoutData: LayoutEditData | null) => void;
  onAuthOpen?: () => void;
  currentScreen?: Screen;
  user: SessionUser | null | undefined;
  selectedMapOnlineOffset?: number | null;
  selectedMapsetId?: string | null;
}

const TopBar = ({ onNavigate, onColorSkinOpen, onCustomLayoutOpen, onAuthOpen, currentScreen = 'menu', user, selectedMapOnlineOffset = null, selectedMapsetId = null }: TopBarProps) => {
  // On the map selection screen, typing goes into its search
  const settings = useSettingsCategories('ui');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState<boolean | null>(false);
  const { displayRank, displayPP, rankAnimationClass, ppAnimationClass } = useRankCounter(user);
  const fullscreen = useSyncExternalStore(onFullscreenOwnerChange, fullscreenOwner);
  const shownPictureUrl = useTopBarAvatar(user);
  const [onlineCount, setOnlineCount] = useState(0);
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [onlineMenu, setOnlineMenu] = useState<{ x: number; y: number } | null>(null);
  // Only set while there's a newer version out
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);

  useEffect(() => {
    const checkPlayingState = () => setIsPlaying(backgroundMusicManager.isPlaying());
    checkPlayingState();
    // We poll this because backgroundMusicManager doesn't emit events
    const interval = setInterval(checkPlayingState, 100);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => onlinePlayersRtdb.subscribeToOnlineCount(setOnlineCount), []);

  useEffect(() => versionCheckService.subscribe((isOutdated) => {
    setVersionInfo(isOutdated ? versionCheckService.getVersionInfo() : null);
  }), []);

  const offline = offlineDetector.isOffline();

  // The outside-click check goes by onlineCounterRef, so a second click on it closes the menu
  const onlineCounterRef = useRef<HTMLDivElement>(null);
  const handleOnlineCounterClick = clicked(() => {
    if (offlineDetector.isOffline()) {
      setShowOfflineModal(true);
      return;
    }
    // Below the counter, because covering it would stop a second click from closing the menu
    // It's also kept inside the right edge
    const rect = onlineCounterRef.current!.getBoundingClientRect();
    const x = Math.min(rect.left, window.innerWidth - s(ONLINE_MENU_WIDTH) - s(8));
    setOnlineMenu(prev => prev ? null : { x, y: rect.bottom + s(4) });
  });

  const closeOnlineMenu = useCallback(() => setOnlineMenu(null), []);

  // The chat state outlives this bar (each screen mounts its own), so only signing out closes it
  const chatUid = user?.profile?.username ? user.uid : null;
  useEffect(() => {
    globalChat.connect(chatUid);
  }, [chatUid]);
  const { open: chatOpen, unread: chatUnread } = useSyncExternalStore(globalChat.subscribe, globalChat.getSnapshot);
  // Without a profile it opens the sign-in modal, same as the avatar
  const handleChatClick = clicked(() => {
    if (chatUid) globalChat.setOpen(!chatOpen);
    else onAuthOpen?.();
  });

  const handleHomeClick = clicked(() => {
    if (currentScreen !== 'menu') onNavigate('menu');
  });

  const handleSettingsClick = clicked(() => setSettingsOpen(true));

  const hasProfile = !!user?.profile?.username;
  const handleProfileClick = clicked(() => {
    // No profile means there's no row to show, so send them back to the modal to finish signing up
    if (user?.uid && hasProfile) onNavigate('profile', { userId: user.uid });
    else onAuthOpen?.();
  });

  const handleMusicClick = clicked(() => {
    if (isPlaying) backgroundMusicManager.pause();
    else backgroundMusicManager.resume();
  });

  // The final rank, not the counter partway through its animation
  const openLeaderboards = clicked(() => {
    const rank = rankCache.getCachedDataSync(user?.uid)?.rank ?? displayRank;
    onNavigate('leaderboards', rankingsTarget({ rank, userId: user?.uid }));
  });

  const scaleStyle = { '--ui-scale': settings.ui.scale } as CSSProperties;
  const onlineClass = offline ? styles.offline : styles.online;

  return (
    <>
      <div className={styles.topBar} style={scaleStyle}>
        <div className={styles.leftButtons}>
          <button className={styles.button} onClick={handleHomeClick} disabled={currentScreen === 'menu'}>
            <Icon name="home" size="1.4em" />
          </button>
          <button className={styles.button} onClick={handleSettingsClick}>
            <Icon name="settings" size="1.4em" />
          </button>
          {canFullscreen && (
            <button
              className={styles.button}
              onClick={clicked(() => void toggleFullscreen())}
              title={fullscreen ? EXIT_FULLSCREEN_TITLES[fullscreen] : 'Enter fullscreen (F11)'}
            >
              <Icon name={fullscreen ? 'minimize' : 'maximize'} size="1.4em" />
            </button>
          )}
          <button
            className={`${styles.button} ${styles.chatButton} ${chatUid && chatOpen ? styles.active : ''}`}
            onClick={handleChatClick}
            title={chatUid ? (chatUnread ? 'Global chat (new messages)' : 'Global chat') : 'Sign in to chat'}
          >
            <Icon name="chat" size="1.4em" />
            {chatUid && chatUnread && <span className={styles.unreadDot} />}
          </button>
        </div>

        <div
          ref={onlineCounterRef}
          className={`${styles.onlineCounter} ${styles.clickable}`}
          title={offline ? "Click for more info" : "Players currently online"}
          onClick={handleOnlineCounterClick}
        >
          <span className={`${styles.onlineIndicator} ${onlineClass}`}>●</span>
          <span className={`${styles.onlineText} ${onlineClass}`}>
            {offline ? (
              <>Offline <span className={styles.offlineHint}>?</span></>
            ) : (
              <>
                {onlineCount}
                <span className={styles.onlineLabel}> {onlineCount === 1 ? 'player' : 'players'} online</span>
              </>
            )}
          </span>
        </div>

        {versionInfo && settings.ui.alertForUpdates && (
          <div
            className={styles.versionAlert}
            title={`Current: ${versionInfo.current}\nLatest: ${versionInfo.latest}`}
            onClick={clicked(() => window.location.reload())}
          >
            <span className={styles.versionAlertText}>
              Update available<span className={styles.versionAlertLong}>, click to refresh</span>
            </span>
          </div>
        )}

        <div className={styles.rightButtons}>
          <div className={styles.userInfo}>
            <span
              className={`${styles.username} ${user ? styles.clickable : ''}`}
              onClick={user ? handleProfileClick : undefined}
            >
              {user?.profile?.username || 'Guest'}
            </span>
            {user && displayRank! > 0 && (
              <TopBarUserStats
                displayRank={displayRank!}
                displayPP={displayPP}
                rankAnimationClass={rankAnimationClass}
                ppAnimationClass={ppAnimationClass}
                showPP={settings.ui.showPPInTopBar}
                onOpenLeaderboards={openLeaderboards}
              />
            )}
          </div>
          <button
            className={`${styles.profileButton} ${!hasProfile || !shownPictureUrl ? styles.guest : ''}`}
            onClick={handleProfileClick}
          >
            {shownPictureUrl ? (
              <img
                src={shownPictureUrl}
                alt="Profile"
                className={styles.profileImage}
                onError={(e) => {
                  console.error(e);
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <span className={styles.guestIcon}>?</span>
            )}
          </button>
          <button className={styles.button} onClick={handleMusicClick}>
            <Icon name={isPlaying ? 'pause' : 'music'} size="1.4em" />
          </button>
        </div>
      </div>

      <SettingsPanel
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onColorSkinOpen={onColorSkinOpen}
        onCustomLayoutOpen={onCustomLayoutOpen}
        user={user}
        selectedMapOnlineOffset={selectedMapOnlineOffset}
        selectedMapsetId={selectedMapsetId}
      />

      {/* Closing clicks can't bubble, or screens that check bubbled
         events by coordinates would press the canvas button underneath */}
      {settingsOpen && (
        <div
          className={styles.overlay}
          onClick={(e) => { e.stopPropagation(); setSettingsOpen(false); }}
          onMouseMove={(e) => e.stopPropagation()}
        />
      )}

      {chatUid && chatOpen && (
        <GlobalChatPanel user={user!} scaleStyle={scaleStyle} onNavigate={onNavigate} onClose={closeChat} />
      )}

      <OfflineInfoModal isOpen={showOfflineModal} onClose={() => setShowOfflineModal(false)} />

      {onlineMenu && (
        <UserListContextMenu
          x={onlineMenu.x}
          y={onlineMenu.y}
          emptyText="No players online"
          minWidth={ONLINE_MENU_WIDTH}
          fetchPage={fetchOnlineUsersPage}
          onSelectUser={(u) => onNavigate('profile', { userId: u.uid })}
          onClose={closeOnlineMenu}
          closeIgnoreRef={onlineCounterRef}
          renderUser={(u) => (
            <PlayerRow
              username={u.username}
              country={u.country}
              globalRank={u.globalRank}
              profilePictureUrl={u.profilePictureUrl}
              compact
            />
          )}
        />
      )}
    </>
  );
};

export default TopBar;