// Joining, leaving and surviving a dropped connection, mixed into MultiplayerService
import { rtdb, auth } from '../firebase';
import { ref, set, get, remove, onValue, onDisconnect, type OnDisconnect } from 'firebase/database';
import type { MultiplayerService } from '../multiplayerService';
import { nextHost } from './roomStatus';
import type { RoomPlayer } from './roomData';

export const membershipMethods = {
  async createRoom(this: MultiplayerService): Promise<string> {
    const ticket = this._beginJoin(null);
    const response = await this._authedFetch('/v2/multiplayer/createRoom', { method: 'POST' });

    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(error.error || 'Failed to create room');
    }

    // The server wrote the room and this player's entry
    const { roomCode } = await response.json() as { roomCode: string };
    return this._enterRoom(roomCode, ticket);
  },

  async joinRoom(this: MultiplayerService, roomCode: string): Promise<string> {
    if (!auth.currentUser) throw new Error('Not authenticated');
    const code = roomCode.toUpperCase();
    const ticket = this._beginJoin(code);
    return this._enterRoom(await this._joinOnServer(code), ticket);
  },

  // The server writes the player's entry, since the database rules make name, rank and avatar
  // read-only for clients
  // An entry that already exists is kept
  async _joinOnServer(this: MultiplayerService, code: string): Promise<string> {
    const response = await this._authedFetch('/v2/multiplayer/joinRoom', {
      method: 'POST', body: { roomCode: code },
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(error.error || 'Failed to join room');
    }
    return (await response.json() as { roomCode: string }).roomCode;
  },

  _setupDisconnect(this: MultiplayerService): void {
    if (!this.currentRoomCode || !auth.currentUser) return;
    this.disconnectRef = onDisconnect(this._myPlayerRef());
    this.disconnectRef.remove().catch((error) => console.error(error));
  },

  _setupReconnect(this: MultiplayerService): void {
    if (this._connectedListener) return;
    let isFirstCallback = true;
    const connectedRef = ref(rtdb, '.info/connected');
    this._connectedListener = onValue(connectedRef, async (snapshot) => {
      if (isFirstCallback) {
        isFirstCallback = false;
        return;
      }
      if (snapshot.val() === true && this.currentRoomCode && auth.currentUser) {
        // Only write the entry back if the disconnect handler deleted it
        // Overwriting an entry that survived would reset the player's status and picks mid-game
        const code = this.currentRoomCode;
        try {
          const playerRef = this._myPlayerRef();
          const entry = await get(playerRef);
          // The player left or switched rooms while this was reading
          if (this.currentRoomCode !== code) return;
          if (entry.exists()) {
            this._setupDisconnect();
            return;
          }
          await this._joinOnServer(code);
          if (this.currentRoomCode === code) this._setupDisconnect();
        } catch (err) {
          console.warn(err);
        }
      }
    });
  },

  async leaveRoom(this: MultiplayerService): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;

    const code = this.currentRoomCode;

    // Set the field to null so cleanup() won't touch the disconnect ref
    const savedDisconnectRef = this.disconnectRef;
    this.disconnectRef = null;

    try {
      await this._leaveOnServer(code, auth.currentUser.uid, savedDisconnectRef);
    } catch (err) {
      // Keep onDisconnect so the server still removes the player if the connection drops
      console.warn(err);
    }

    // A join that finished while this was leaving owns the service state now
    if (this.currentRoomCode === code) this.cleanup();
  },

  // Passes host on and removes the player's entry
  // The disconnect handler is only cancelled after that
  // The cleanupEmptyRoom trigger deletes a room once it's empty, since clients can't
  async _leaveOnServer(this: MultiplayerService, code: string, userId: string, disconnectRef: OnDisconnect | null): Promise<void> {
    const hostSnap = await get(ref(rtdb, `rooms/${code}/host`));
    if (hostSnap.val() === userId) {
      const playersSnap = await get(ref(rtdb, `rooms/${code}/players`));
      if (playersSnap.exists()) {
        const heir = nextHost(playersSnap.val() as Record<string, Partial<RoomPlayer>>, userId);
        if (heir) await set(ref(rtdb, `rooms/${code}/host`), heir);
      }
    }

    await remove(ref(rtdb, `rooms/${code}/players/${userId}`));

    if (disconnectRef) {
      disconnectRef.cancel().catch((error) => console.error(error));
    }
  },

  async closeRoom(this: MultiplayerService): Promise<void> {
    if (!this.currentRoomCode) return;

    const code = this.currentRoomCode;
    const response = await this._authedFetch('/v2/multiplayer/closeRoom', {
      method: 'POST',
      body: { roomCode: code },
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(error.error || 'Failed to close room');
    }

    if (this.currentRoomCode === code) this.cleanup();
  },
};
