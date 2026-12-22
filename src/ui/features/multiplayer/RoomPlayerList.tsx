import { s } from '../../uiScaling';
import PlayerRow from '../../shared/PlayerRow';
import { getPlayersX, PANEL_TOP, PLAYERS_PANEL_WIDTH, PLAYERS_MAX_HEIGHT } from './MultiplayerRoomRenderer';
import styles from './MultiplayerRoom.module.css';
import { modLabel, sortMods } from '../../../core/systems/mods/modUtils';
import type { Room } from '../../../core/services/multiplayer/roomData';
import type { RoomListPlayer } from '../../../hooks/multiplayer/useMultiplayerRoom';
import type { RoomContextMenu } from './MultiplayerRoomRenderer';

interface RoomPlayerListProps {
  players: readonly RoomListPlayer[];
  room: Room | null;
  contextMenu: RoomContextMenu | null;
  isCountingDown: boolean;
}

// "difficulty · mods" under a player's name when theirs differ from the room's
function playerSubline(player: RoomListPlayer, room: Room | null) {
  const diffName = player.freeplay?.difficultyName !== room?.map?.difficultyName ? player.freeplay?.difficultyName : null;
  const freemod = player.freemod;
  const modNames = freemod?.modNames?.length
    ? sortMods(freemod.modNames).map(mod => modLabel(mod, freemod.modSettings)).join(', ')
    : null;
  const parts = [diffName, modNames].filter(Boolean).join(' · ');
  return parts ? <span style={{ fontSize: s(11), color: 'var(--text-dim)', marginTop: -2 }}>{parts}</span> : null;
}

// Left-clicks must not reach the canvas, except while the host's menu is open, because the
// menu's items are canvas rects underneath these rows
// Right-clicks always pass through, so the `data-uid` menu can open
export default function RoomPlayerList({ players, room, contextMenu, isCountingDown }: RoomPlayerListProps) {
  return (
    <div className={styles.playerList}
      onClick={e => { if (!contextMenu) e.stopPropagation(); }}
      onMouseMove={e => { if (!contextMenu) e.stopPropagation(); }}
      style={{
      top: s(PANEL_TOP),
      left: getPlayersX(),
      width: s(PLAYERS_PANEL_WIDTH),
      maxHeight: s(PLAYERS_MAX_HEIGHT) + 24,
      opacity: isCountingDown ? 0.15 : 1,
      pointerEvents: isCountingDown ? 'none' : 'auto',
    }}>
      <div className={styles.playerListLabel} style={{ fontSize: s(15), marginBottom: s(8) }}>PLAYERS ({players.length})</div>
      <div className={styles.playerListScroll} style={{ maxHeight: s(PLAYERS_MAX_HEIGHT) }}>
        {players.map(player => (
          <PlayerRow
            key={player.uid}
            dataUid={player.uid}
            username={player.username}
            country={player.country}
            globalRank={player.globalRank}
            profilePictureUrl={player.profilePictureUrl}
            subline={playerSubline(player, room)}
            badge={player.isHost && <span className={styles.playerHostBadge} style={{ fontSize: s(13) }}>HOST</span>}
            rightExtra={player.ready && <span className={styles.playerStatusReady} style={{ fontSize: s(14) }}>ready</span>}
          />
        ))}
      </div>
    </div>
  );
}
