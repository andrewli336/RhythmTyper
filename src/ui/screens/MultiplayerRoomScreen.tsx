import navigationStack from '../../core/navigation/navigationStack';
import { useState, useEffect, useCallback } from 'react';
import { useMultiplayerRoom } from '../../hooks/multiplayer/useMultiplayerRoom';
import { multiplayerService } from '../../core/services/multiplayerService';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { modsManager, modRank } from '../../core/systems/mods/modsSystem';
import MapCardCanvas from '../features/multiplayer/MapCardCanvas';
import TopBar from '../shared/TopBar';
import { useSettingsCategories } from '../../hooks/useSetting';
import { useCanvasSetup } from '../../hooks/useCanvasSetup';
import { useCanvasHitTest } from '../../hooks/useCanvasHitTest';
import { s } from '../uiScaling';
import { renderRoom, getElementAtPosition as getRoomElementAtPosition, getContentX, PANEL_TOP, CONTENT_WIDTH } from '../features/multiplayer/MultiplayerRoomRenderer';
import { renderResults, getElementAtPosition as getResultsElementAtPosition } from '../features/multiplayer/MultiplayerResultsRenderer';
import ScoreDetailsOverlay from '../shared/ScoreDetailsOverlay';
import RoomChat from '../features/multiplayer/RoomChat';
import RoomNameDialog from '../features/multiplayer/RoomNameDialog';
import RoomPlayerList from '../features/multiplayer/RoomPlayerList';
import { useRoomCountdown } from '../../hooks/multiplayer/useRoomCountdown';
import { useRoomFeeds } from '../../hooks/multiplayer/useRoomFeeds';
import { useRoomMap } from '../../hooks/multiplayer/useRoomMap';
import { buildDisplayEntries, scoreOverlayOf } from '../features/multiplayer/roomResults';
import { roomCan, nextRoomStatus } from '../../core/services/multiplayer/roomStatus';
import styles from './MultiplayerRoomScreen.module.css';
import type { MouseEvent } from 'react';
import type { RoomContextMenu } from '../features/multiplayer/MultiplayerRoomRenderer';
import type { RoomRoundSelection } from '../../hooks/multiplayer/useRoomCountdown';
import type { RoomStatus } from '../../core/services/multiplayer/roomData';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo } from '../../hooks/navigation/useNavigation';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';

// Host settings you toggle by clicking their switch on the canvas
const ROOM_TOGGLES = {
  freeplayToggle: 'toggleFreeplay',
  freemodToggle: 'toggleFreemod',
  allowSpeedModsToggle: 'toggleAllowSpeedMods',
  scoreV2Toggle: 'toggleScoreV2',
} as const;
type RoomToggle = keyof typeof ROOM_TOGGLES;

interface MultiplayerRoomScreenProps {
  onNavigate: NavigateTo;
  onSelectMap: (selection: RoomRoundSelection) => void;
  user: SessionUser | null;
  roomCode: string | null;
  showResults?: boolean;
}

function MultiplayerRoomScreen({ onNavigate, onSelectMap, user, roomCode, showResults: initialShowResults }: MultiplayerRoomScreenProps) {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } = useKeyboardCustomization();
  const {
    room, players, results, countdown, status, isHost, error,
    hasMap, anyPlayerReady, anyPlayerPlaying, canStart,
    toggleReady, startGame, leaveRoom, closeRoom, cancelCountdown,
  } = useMultiplayerRoom(roomCode);

  const settings = useSettingsCategories('ui');
  const [chatInput, setChatInput] = useState('');
  const [contextMenu, setContextMenu] = useState<RoomContextMenu | null>(null);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [showResults, setShowResults] = useState(initialShowResults || false);
  const [selectedScore, setSelectedScore] = useState<ReturnType<typeof scoreOverlayOf> | null>(null);
  const [resultsScrollOffset, setResultsScrollOffset] = useState(0);
  const [showRoomNameDialog, setShowRoomNameDialog] = useState(false);

  const { canvasRef, ctx } = useCanvasSetup();

  const countdownSeconds = useRoomCountdown({
    status, countdown, room, roomCode: roomCode as string, players, isHost, cancelCountdown,
    onNavigate, onSelectMap, initialShowResults,
    setShowResults, setResultsScrollOffset,
  });

  // "Copied" shows for a moment after the room code is clicked
  useEffect(() => {
    if (!copiedRoomCode) return undefined;
    const t = setTimeout(() => setCopiedRoomCode(false), 1500);
    return () => clearTimeout(t);
  }, [copiedRoomCode]);

  useEffect(() => {
    if (status === 'kicked') {
      onNavigate('multiplayerLobby');
      return;
    }
    if (status === 'closed') {
      const t = setTimeout(() => onNavigate('multiplayerLobby'), 2000);
      return () => clearTimeout(t);
    }
  }, [status, onNavigate]);

  const { chatMessages, liveScores } = useRoomFeeds({ roomCode, status, showResults });

  const rankByScoreV2 = !!room?.settings?.scoreV2;
  const displayEntries = buildDisplayEntries(results, liveScores, rankByScoreV2, user?.uid);

  const mapName = room?.map ? `${room.map.songName} - ${room.map.difficultyName}` : null;

  const handleBackToRoom = () => {
    if (isHost && roomCan(status, 'back')) {
      multiplayerService.setRoomStatus(nextRoomStatus(status, 'back') as RoomStatus).catch((error) => console.error(error));
    }
    multiplayerService.setPlayerStatus('waiting').catch((error) => console.error(error));
    setShowResults(false);
    setResultsScrollOffset(0);
  };

  const { apiMap, downloadUrl, downloadProgress, handleDownloadMap } = useRoomMap(room);

  // Leaves the room, or closes it for the host, and invalidates every navigation entry for it
  // That way Back can't return you there
  const handleLeave = async () => {
    await (isHost ? closeRoom : leaveRoom)();
    navigationStack.prune(entry => entry.params?.roomCode === roomCode ||
                                   entry.params?.multiplayerRoomCode === roomCode);
    onNavigate('multiplayerLobby');
  };

  const currentPlayer = players.find(p => p.isCurrentUser);
  const mapsetId = room?.map?.mapsetId;
  const fullMap = mapsetId ? mapLoader.getMap(mapsetId) : null;
  const displayMap = fullMap || apiMap;
  // Without the map a player only gets Download Map, never Ready, so the countdown can't
  // start a round for them
  const needsDownload = hasMap && !fullMap;
  // A room stores mod ids in the order they were picked, so show them in MOD_ORDER
  const modDefsOf = (ids: readonly string[]) => ids.map(modId => modsManager.modDefinitions.get(modId)).filter(Boolean)
    .sort((a, b) => modRank(a!.shortName) - modRank(b!.shortName));
  const roomMods = modDefsOf(room?.map?.mods || []);

  const displayDifficultyName = (room?.settings?.freeplay && currentPlayer?.freeplay?.difficultyName) || room?.map?.difficultyName;
  const displayMods = (room?.settings?.freemod && currentPlayer?.freemod?.mods)
    ? modDefsOf(currentPlayer.freemod.mods)
    : roomMods;

  const isLoading = !room && status !== 'closed' && status !== 'kicked';
  const isCountingDown = status === 'countdown' && countdownSeconds! > 0;

  const onCanvasClick = (element: string | null) => {
    // Overlays are drawn over the buttons, but the buttons' hit rects are still registered
    if (isCountingDown) return;
    if (status === 'closed' && element !== 'closedBack') return;
    if (element?.startsWith('ctx_makeHost_')) {
      multiplayerService.transferHost(element.replace('ctx_makeHost_', '')).catch(error => console.warn(error));
      setContextMenu(null);
      return;
    }
    if (element?.startsWith('ctx_kick_')) {
      multiplayerService.kickPlayer(element.replace('ctx_kick_', '')).catch(error => console.warn(error));
      setContextMenu(null);
      return;
    }
    if (contextMenu) { setContextMenu(null); return; }

    if (element === 'ready') toggleReady().catch((error) => console.error(error));
    else if (element === 'start') startGame().catch((error) => console.error(error));
    else if (element === 'download') void handleDownloadMap();
    else if (element === 'leave') void handleLeave();
    else if (element === 'roomName') setShowRoomNameDialog(true);
    else if (ROOM_TOGGLES[element as RoomToggle]) multiplayerService[ROOM_TOGGLES[element as RoomToggle]]().catch(error => console.warn(error));
    else if (element === 'selectDifficulty') {
      multiplayerService.keepAlive = true;
      onNavigate('mapSelection', {
        multiplayerMode: true,
        multiplayerRoomCode: roomCode,
        freeplayMapsetId: room?.map?.mapsetId,
        freeplayEnabled: !!room?.settings?.freeplay,
        freemodEnabled: !!room?.settings?.freemod,
        allowSpeedMods: !!room?.settings?.allowSpeedMods,
      });
    }
    else if (element === 'selectMap' || element === 'changeMap') {
      multiplayerService.keepAlive = true;
      onNavigate('mapSelection', { multiplayerMode: true, multiplayerRoomCode: roomCode });
    }
    else if (element === 'roomCode') {
      navigator.clipboard.writeText(roomCode as string).catch((error) => console.error(error));
      setCopiedRoomCode(true);
    }
    else if (element === 'closedBack') onNavigate('multiplayerLobby');
    else if (element === 'backToRoom') handleBackToRoom();
    else if (element?.startsWith('result-')) {
      const uid = element.slice('result-'.length);
      const entry = displayEntries.find(e => e.uid === uid);
      if (entry) setSelectedScore(scoreOverlayOf(entry, rankByScoreV2));
    }
  };

  const { hoveredElement, handleMouseMove: handleCanvasMouseMove, handleClick: handleCanvasClick } = useCanvasHitTest(
    canvasRef,
    showResults ? getResultsElementAtPosition : getRoomElementAtPosition,
    onCanvasClick,
  );

  const handleContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isHost) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-uid]');
    if (!row) { setContextMenu(null); return; }
    const uid = row.dataset.uid;
    const player = players.find(p => p.uid === uid);
    if (player && !player.isHost && !player.isCurrentUser) {
      setContextMenu({
        x: e.clientX, y: e.clientY,
        items: [
          { id: `makeHost_${player.uid}`, label: 'Make host' },
          { id: `kick_${player.uid}`, label: 'Kick', color: '#ef4444' },
        ],
      });
    } else {
      setContextMenu(null);
    }
  };

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    if (showResults) {
      setResultsScrollOffset(prev => {
        const maxScroll = renderResults._maxScroll || 0;
        return Math.max(0, Math.min(maxScroll, prev + e.deltaY * 3));
      });
    }
  }, [showResults]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [handleWheel, canvasRef]);

  useEffect(() => {
    if (!ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;

    if (showResults) {
      renderResults(ctx, width, height, {
        displayEntries, mapName, hoveredElement, scrollOffset: resultsScrollOffset, rankByScoreV2,
      });
      return;
    }

    if (isLoading) {
      ctx.clearRect(0, 0, width, height);
      return;
    }

    renderRoom(ctx, width, height, {
      isHost, hasMap, room, currentPlayer,
      needsDownload, canDownload: !!downloadUrl, downloadProgress, canStart, anyPlayerReady, anyPlayerPlaying,
      hoveredElement, status, countdownSeconds: countdownSeconds as number, roomCode, contextMenu, copiedRoomCode, error,
    });
  }, [ctx, room, isHost, hasMap, currentPlayer,
      needsDownload, downloadUrl, downloadProgress, canStart, anyPlayerReady, anyPlayerPlaying,
      hoveredElement, status, countdownSeconds, settings.ui.scale, contextMenu, copiedRoomCode,
      showResults, displayEntries, mapName, resultsScrollOffset, rankByScoreV2, roomCode, error, isLoading]);

  const closeScore = () => setSelectedScore(null);
  const dimmed = isCountingDown ? 0.15 : 1;

  return (
    <div className={styles.screen} onContextMenu={handleContextMenu} onMouseMove={handleCanvasMouseMove} onClick={handleCanvasClick}>
      <canvas ref={canvasRef} className={styles.canvas} />

      {!isLoading && !showResults && (
        <>
          <div style={{ opacity: dimmed, pointerEvents: isCountingDown ? 'none' : 'auto' }}>
            <TopBar onColorSkinOpen={openColorSkin} onCustomLayoutOpen={openCustomLayout} onNavigate={onNavigate} currentScreen="multiplayerRoom" user={user} />
          </div>
          {keyboardModals}

          <RoomPlayerList players={players} room={room} contextMenu={contextMenu} isCountingDown={isCountingDown} />

          {hasMap && displayMap && (
            <div style={{
              position: 'absolute',
              top: s(PANEL_TOP) + s(24),
              left: getContentX(window.innerWidth),
              width: s(CONTENT_WIDTH),
              pointerEvents: 'none',
              zIndex: 10,
              opacity: dimmed,
            }}>
              <MapCardCanvas map={displayMap} difficultyName={displayDifficultyName} activeMods={displayMods} />
            </div>
          )}
        </>
      )}

      {error && status !== 'closed' && (
        <div onClick={e => e.stopPropagation()} className={styles.error}>{error}</div>
      )}

      {!showResults && (
        <RoomChat
          chatMessages={chatMessages}
          chatInput={chatInput}
          setChatInput={setChatInput}
          isCountingDown={isCountingDown}
        />
      )}

      {showRoomNameDialog && (
        <RoomNameDialog initialName={room?.name || ''} onClose={() => setShowRoomNameDialog(false)} />
      )}

      {showResults && selectedScore && (
        <ScoreDetailsOverlay
          score={selectedScore}
          map={room?.map ? { songName: room.map.songName, artistName: room.map.artistName } : undefined}
          difficulty={room?.map ? { name: room.map.difficultyName, starRating: room.map.starRating } : undefined}
          onClose={closeScore}
          onNavigateToProfile={(userId: string) => {
            closeScore();
            onNavigate('profile', { userId });
          }}
        />
      )}
    </div>
  );
}

export default MultiplayerRoomScreen;