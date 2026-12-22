import { useState, useEffect, useCallback, useRef } from 'react';
import { roomCan, nextHost } from '../../core/services/multiplayer/roomStatus';
import { multiplayerService, JoinSupersededError } from '../../core/services/multiplayerService';
import { authSession } from '../../core/services/auth';
import type { Room, RoomCountdown, RoomPlayer, RoomResult, RoomStatus } from '../../core/services/multiplayer/roomData';

export type RoomListPlayer = RoomPlayer & { uid: string; isHost: boolean; isCurrentUser: boolean };
export type RoomListResult = RoomResult & { uid: string; username: string; isCurrentUser: boolean };

interface UseMultiplayerRoomResult {
  room: Room | null;
  players: RoomListPlayer[];
  results: RoomListResult[];
  countdown: RoomCountdown | null;
  status: RoomStatus | null;
  isHost: boolean;
  error: string | null;
  hasMap: boolean;
  anyPlayerReady: boolean;
  // Someone's still in the last round's game, so a new one would leave them out
  anyPlayerPlaying: boolean;
  canStart: boolean;
  cancelCountdown: () => Promise<void>;
  toggleReady: () => Promise<void>;
  startGame: () => Promise<void>;
  leaveRoom: () => Promise<void>;
  closeRoom: () => Promise<void>;
}

export function useMultiplayerRoom(roomCode: string | null | undefined): UseMultiplayerRoomResult {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Record<string, RoomPlayer>>({});
  const [results, setResults] = useState<Record<string, RoomResult>>({});
  const [countdown, setCountdown] = useState<RoomCountdown | null>(null);
  const [status, setStatus] = useState<RoomStatus | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subscribedRef = useRef(false);

  useEffect(() => {
    if (!roomCode || subscribedRef.current) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const init = async () => {
      if (multiplayerService.currentRoomCode !== roomCode) {
        try {
          await multiplayerService.joinRoom(roomCode);
        } catch (err) {
          // A replaced join has already taken the player back out of its room
          if (!cancelled && !(err instanceof JoinSupersededError)) {
            setError((err as Error).message);
            setStatus('closed');
          }
          return;
        }
        // The screen closed mid-join after the cleanup had nothing to leave, so leave now
        if (cancelled) {
          multiplayerService.leaveRoom().catch(error => console.error(error));
          return;
        }
      }
      if (cancelled) return;

      subscribedRef.current = true;

      unsubs.push(multiplayerService.subscribeToRoom((roomData) => {
        if (!roomData) {
          setRoom(null);
          setStatus('closed');
          return;
        }
        setRoom(roomData);
        setStatus(roomData.status);
        setIsHost(roomData.host === authSession.currentUser?.uid);

        // Pick a new host automatically if the current host left, for example by disconnecting
        if (roomData.players && roomData.host && !roomData.players[roomData.host]) {
          const heir = nextHost(roomData.players);
          if (heir && heir === authSession.currentUser?.uid) {
            multiplayerService.transferHost(heir).catch(error => console.warn(error));
          }
        }
      }));

      unsubs.push(multiplayerService.subscribeToPlayers(setPlayers));
      unsubs.push(multiplayerService.subscribeToResults(setResults));
      unsubs.push(multiplayerService.subscribeToCountdown(setCountdown));
    };

    init().catch((error) => console.error(error));

    return () => {
      cancelled = true;
      subscribedRef.current = false;
      unsubs.forEach(unsub => unsub());
      if (multiplayerService.currentRoomCode === roomCode && !multiplayerService.keepAlive) {
        multiplayerService.leaveRoom().catch(error => console.error(error));
      }
      multiplayerService.keepAlive = false;
    };
  }, [roomCode]);

  // Only kicked/{uid} means a kick, since a disconnect also removes the player entry
  const kicked = !!(authSession.currentUser && room?.kicked?.[authSession.currentUser.uid]);
  useEffect(() => {
    if (!roomCode || !kicked || status === 'closed' || status === 'kicked') return;
    setStatus('kicked');
    multiplayerService.cleanup();
  }, [kicked, roomCode, status]);

  const playerList = Object.entries(players).map(([uid, data]): RoomListPlayer => ({
    uid,
    ...data,
    isHost: room?.host === uid,
    isCurrentUser: uid === authSession.currentUser?.uid,
  }));

  const rankByScoreV2 = !!room?.settings?.scoreV2;
  const resultList = Object.entries(results)
    .map(([uid, data]): RoomListResult => ({
      uid,
      username: players[uid]?.username || 'Unknown',
      isCurrentUser: uid === authSession.currentUser?.uid,
      ...data,
    }))
    .sort((a, b) => rankByScoreV2
      ? (b.scoreV2 || 0) - (a.scoreV2 || 0)
      : b.score - a.score);

  const anyPlayerReady = playerList.some(p => p.ready);
  const anyPlayerPlaying = playerList.some(p => p.status === 'playing');

  const hasMap = !!room?.map;

  const canStart = isHost && anyPlayerReady && !anyPlayerPlaying && hasMap && roomCan(status, 'start');

  const toggleReady = useCallback(async () => {
    const currentPlayer = players[authSession.currentUser?.uid as string];
    if (!currentPlayer) return;
    await multiplayerService.setReady(!currentPlayer.ready);
  }, [players]);

  const startGame = useCallback(async () => {
    if (!canStart) return;
    await multiplayerService.startCountdown();
  }, [canStart]);

  const cancelCountdown = useCallback(async () => {
    if (!isHost || !roomCan(status, 'cancel')) return;
    await multiplayerService.cancelCountdown();
  }, [isHost, status]);

  const leaveRoom = useCallback(async () => {
    try {
      await multiplayerService.leaveRoom();
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const closeRoom = useCallback(async () => {
    try {
      await multiplayerService.closeRoom();
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  return {
    room, players: playerList, results: resultList, countdown, status, isHost, error,
    hasMap, anyPlayerReady, anyPlayerPlaying, canStart, cancelCountdown, toggleReady, startGame, leaveRoom,
    closeRoom
  };
}
