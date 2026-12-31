import { useState, useEffect } from 'react';
import { multiplayerService } from '../../core/services/multiplayerService';
import Avatar from '../shared/Avatar';
import TopBar from '../shared/TopBar';
import styles from './MultiplayerLobbyScreen.module.css';
import { inRound } from '../../core/services/multiplayer/roomStatus';
import { trustedAvatarUrl } from '../../lib/utils/trustedUrls';
import type { LobbyRoom } from '../../core/services/multiplayer/roomData';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo } from '../../hooks/navigation/useNavigation';
import { useEscapeToBack } from '../../hooks/navigation/useEscapeToBack';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';

interface MultiplayerLobbyScreenProps {
  onNavigate: NavigateTo;
  user: SessionUser | null;
}

function MultiplayerLobbyScreen({ onNavigate, user }: MultiplayerLobbyScreenProps) {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } = useKeyboardCustomization();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [rooms, setRooms] = useState<LobbyRoom[]>([]);

  useEffect(() => {
    const unsub = multiplayerService.subscribeToRooms(setRooms);
    return () => unsub();
  }, []);

  useEscapeToBack(() => onNavigate('menu'));

  // Goes by the profile, never `user` alone, since an unverified or half-registered account
  // has no username
  const canPlay = !!user?.profile?.username;

  const handleCreate = async () => {
    if (!canPlay) return setError('You must be logged in');
    setLoading(true);
    setError('');
    try {
      const roomCode = await multiplayerService.createRoom();
      onNavigate('multiplayerRoom', { roomCode });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const needle = search.toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(needle);
  const filteredRooms = (search.trim()
    ? rooms.filter(r => matches(r.name) || matches(r.code) || r.players.some(p => matches(p.username)))
    : [...rooms]
  ).sort((a, b) => b.players.length - a.players.length);

  const statusLabel = (status: LobbyRoom['status']) => (inRound(status) ? 'Playing' : 'Selecting a map');

  return (
    <>
    <TopBar onColorSkinOpen={openColorSkin} onCustomLayoutOpen={openCustomLayout} onNavigate={onNavigate} currentScreen="multiplayerLobby" user={user} />
    {keyboardModals}
    <div className={styles.container}>
      <h1 className={styles.title}>Multiplayer</h1>

      <div className={styles.toolbar}>
        <button className={`${styles.btn} ${styles.btnPrimary} ${styles.createBtn}`} onClick={handleCreate} disabled={loading || !canPlay}>
          {loading ? 'Creating...' : 'Create Room'}
        </button>
        <input
          className={styles.searchInput}
          type="text"
          placeholder="Type to search for rooms..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {error && <div className={styles.error}>{error}</div>}
      {!canPlay && <div className={styles.error}>Log in to play multiplayer</div>}

      <div className={styles.roomListSection}>
        {filteredRooms.length === 0 ? (
          <div className={styles.noRooms}>{search ? 'No matching rooms' : 'No active rooms'}</div>
        ) : (
          <div className={styles.roomList}>
            {filteredRooms.map(room => (
              <div
                key={room.code}
                className={styles.roomCard}
                onClick={() => onNavigate('multiplayerRoom', { roomCode: room.code })}
              >
                <div className={styles.roomCardTop}>
                  <span className={styles.roomName}>{room.name}</span>
                  <span className={`${styles.roomStatus} ${room.status === 'waiting' ? styles.statusWaiting : styles.statusPlaying}`}>
                    {statusLabel(room.status)}
                  </span>
                </div>
                <div className={styles.roomCardMiddle}>
                  <div className={styles.roomMap}>
                    {room.map ? `${room.map.songName} [${room.map.difficultyName}]` : '\u00A0'}
                  </div>
                  <div className={styles.roomAvatars}>
                    {room.players.slice(0, 8).map(player => (
                      <span key={player.uid} className={styles.roomAvatarWrap}>
                        <Avatar
                          src={trustedAvatarUrl(player.profilePictureUrl)}
                          name={player.username}
                          imgClassName={styles.roomAvatar}
                          fallbackClassName={styles.roomAvatarFallback}
                        />
                      </span>
                    ))}
                    {room.players.length > 8 && (
                      <span className={styles.roomAvatarMore}>+{room.players.length - 8}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
    </>
  );
}

export default MultiplayerLobbyScreen;
