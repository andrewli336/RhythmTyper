// Subscriptions to a room's data, the lobby's room list and chat, mixed into MultiplayerService
import { rtdb, auth } from '../firebase';
import { ref, onValue, type Unsubscribe } from 'firebase/database';
import api from '../api';
import type { MultiplayerService } from '../multiplayerService';
import type {
  LiveScore, LobbyRoom, Room, RoomChatEntry, RoomChatMessage, RoomCountdown, RoomIndexEntry, RoomPlayer, RoomResult,
} from './roomData';

export const feedMethods = {
  subscribeToRoom(this: MultiplayerService, callback: (room: Room | null) => void): Unsubscribe {
    return this._subscribe<Room | null>('', callback, false);
  },

  subscribeToPlayers(this: MultiplayerService, callback: (players: Record<string, RoomPlayer>) => void): Unsubscribe {
    return this._subscribe('players', callback, true);
  },

  subscribeToResults(this: MultiplayerService, callback: (results: Record<string, RoomResult>) => void): Unsubscribe {
    return this._subscribe('results', callback, true);
  },

  subscribeToCountdown(this: MultiplayerService, callback: (countdown: RoomCountdown | null) => void): Unsubscribe {
    return this._subscribe('countdown', callback, false);
  },

  subscribeToLiveScores(this: MultiplayerService, callback: (liveScores: Record<string, LiveScore>) => void): Unsubscribe {
    return this._subscribe('liveScores', callback, true);
  },

  // Reads roomIndex, never `rooms`, which holds every room's chat, results and live scores
  subscribeToRooms(this: MultiplayerService, callback: (rooms: LobbyRoom[]) => void): Unsubscribe {
    const roomsRef = ref(rtdb, 'roomIndex');
    const unsub = onValue(roomsRef, (snapshot) => {
      if (!snapshot.exists()) {
        callback([]);
        return;
      }
      const data = snapshot.val() as Record<string, RoomIndexEntry>;
      const rooms: LobbyRoom[] = Object.entries(data)
        .filter(([, room]) => room.status && room.status !== 'closed')
        .map(([code, room]) => {
          const map = room.map;
          return {
            code,
            name: room.name || 'Unnamed Room',
            status: room.status!,
            host: room.host,
            players: room.players ? Object.entries(room.players).map(([uid, p]) => ({
              uid,
              username: p.username || 'Player',
              profilePictureUrl: p.profilePictureUrl || null,
            })) : [],
            map: map ? { songName: map.songName, difficultyName: map.difficultyName } : null,
          };
        });
      callback(rooms);
    });
    return unsub;
  },

  // Through the API, since the RTDB rules leave naming, censoring and throttling to the server
  async sendMessage(this: MultiplayerService, text: string): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser || !text.trim()) return;
    await api.sendRoomChatMessage(this.currentRoomCode, text.trim());
  },

  subscribeToChat(this: MultiplayerService, callback: (messages: RoomChatEntry[]) => void): Unsubscribe {
    if (!this.currentRoomCode) return () => {};
    const chatRef = ref(rtdb, `rooms/${this.currentRoomCode}/chat`);
    const unsub = onValue(chatRef, (snapshot) => {
      if (!snapshot.exists()) {
        callback([]);
        return;
      }
      const data = snapshot.val() as Record<string, RoomChatMessage>;
      const messages: RoomChatEntry[] = Object.entries(data)
        .map(([key, val]) => ({ id: key, ...val }))
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      callback(messages);
    });
    this.listeners.push(unsub);
    return unsub;
  },
};
