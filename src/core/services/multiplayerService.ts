// Multiplayer room management over RTDB (a singleton)
import { rtdb, auth } from './firebase';
import { ref, set, get, onValue, type OnDisconnect, type Unsubscribe } from 'firebase/database';
import api from './api';
import type { RawInit } from './api';
import { membershipMethods } from './multiplayer/membership';
import { roundMethods } from './multiplayer/round';
import { settingsMethods } from './multiplayer/settings';
import { feedMethods } from './multiplayer/feeds';
import type { RoomSettingName } from './multiplayer/roomData';

type MembershipMethods = typeof membershipMethods;
type RoundMethods = typeof roundMethods;
type SettingsMethods = typeof settingsMethods;
type FeedMethods = typeof feedMethods;

// Thrown by a create or join that a later one replaced, so it never entered its room
export class JoinSupersededError extends Error {
  constructor(roomCode: string) {
    super(`The join to ${roomCode} was replaced by a later one`);
    this.name = 'JoinSupersededError';
  }
}

// The methods mixed in below
interface MultiplayerService extends MembershipMethods, RoundMethods, SettingsMethods, FeedMethods {}

class MultiplayerService {
  currentRoomCode: string | null;
  username: string | null;
  listeners: Unsubscribe[];
  disconnectRef: OnDisconnect | null;
  serverTimeOffset: number;
  _offsetListener: Unsubscribe | null;
  keepAlive: boolean;
  _connectedListener: Unsubscribe | null;
  scoreV2Enabled: boolean;
  // When publishLiveScore last wrote (for its throttle)
  _lastLiveScoreTime?: number | null;
  // The room's round (its gameStartAt) and the one this player went into, so a late result or
  // live score can't land in a newer round
  _roomRoundAt: number | null;
  _playingRoundAt: number | null;
  // Bumped by every create or join, so only the latest one gets to enter its room
  _joinGeneration: number;
  // The room the latest join asked for, or null for a create (its code isn't known yet)
  _joinTarget: string | null;

  constructor() {
    this.currentRoomCode = null;
    this.username = null;
    this.listeners = [];
    this.disconnectRef = null;
    this.serverTimeOffset = 0;
    this._offsetListener = null;
    this.keepAlive = false;
    this._connectedListener = null;
    this.scoreV2Enabled = false;
    this._joinGeneration = 0;
    this._joinTarget = null;
    this._roomRoundAt = null;
    this._playingRoundAt = null;
  }

  // Live score broadcasts only include ScoreV2 if the room turns it on
  _setupSettingsTracking(): void {
    this._subscribe<boolean | null>('settings/scoreV2', (value) => {
      this.scoreV2Enabled = !!value;
    }, false);
  }

  _initTimeOffset(): void {
    if (this._offsetListener) return;
    const offsetRef = ref(rtdb, '.info/serverTimeOffset');
    this._offsetListener = onValue(offsetRef, (snapshot) => {
      this.serverTimeOffset = snapshot.val() || 0;
    });
  }

  getServerTime(): number {
    return Date.now() + this.serverTimeOffset;
  }

  // A request with a method sends JSON
  async _authedFetch(path: string, { method, body }: { method?: string; body?: unknown } = {}): Promise<Response> {
    const init: RawInit = {};
    if (method) init.method = method;
    if (body !== undefined) init.body = JSON.stringify(body);
    return api.fetchRaw(path, init);
  }

  _myPlayerRef() {
    return ref(rtdb, `rooms/${this.currentRoomCode}/players/${auth.currentUser!.uid}`);
  }

  // A missing value reaches the callback as {} with `asMap`, and as null otherwise
  _subscribe<T>(path: string, callback: (value: T) => void, asMap: boolean): Unsubscribe {
    if (!this.currentRoomCode) return () => {};
    const roomPath = `rooms/${this.currentRoomCode}`;
    const unsub = onValue(ref(rtdb, path ? `${roomPath}/${path}` : roomPath), (snapshot) => {
      callback(snapshot.exists() ? snapshot.val() as T : (asMap ? {} : null) as T);
    });
    this.listeners.push(unsub);
    return unsub;
  }

  async _toggleSetting(name: RoomSettingName): Promise<void> {
    if (!this.currentRoomCode) return;
    const settingRef = ref(rtdb, `rooms/${this.currentRoomCode}/settings/${name}`);
    const snap = await get(settingRef);
    await set(settingRef, !snap.val());
  }

  // The live scores' name, read from the player's entry since the rules make them match
  _trackUsername(): void {
    this._subscribe<string | null>(`players/${auth.currentUser!.uid}/username`, (value) => {
      if (value) this.username = value;
    }, false);
  }

  _trackRound(): void {
    this._subscribe<number | null>('countdown/gameStartAt', (value) => {
      this._roomRoundAt = value;
    }, false);
  }

  // Whether this player's round is still the room's, so its results and live scores belong there
  _inRoomRound(): boolean {
    return this._playingRoundAt !== null && this._playingRoundAt === this._roomRoundAt;
  }

  // A ticket for a create or join, which _enterRoom refuses once a later one replaced it
  _beginJoin(target: string | null): number {
    this._joinTarget = target;
    return ++this._joinGeneration;
  }

  async _enterRoom(code: string, ticket: number): Promise<string> {
    if (ticket !== this._joinGeneration) {
      // The player switched rooms mid-join, so leave the room the server put them in, unless the
      // newer join is for this same room and needs the entry
      if (this._joinTarget !== code && auth.currentUser) {
        await this._leaveOnServer(code, auth.currentUser.uid, null).catch(err => console.warn(err));
      }
      throw new JoinSupersededError(code);
    }
    // Whatever the previous room left subscribed belongs to a room the player isn't in anymore
    this.listeners.forEach(unsub => unsub());
    this.listeners = [];
    this.currentRoomCode = code;
    this.username = null;
    this._playingRoundAt = null;
    this._initTimeOffset();
    this._setupDisconnect();
    this._setupReconnect();
    this._setupSettingsTracking();
    this._trackUsername();
    this._trackRound();
    return code;
  }

  cleanup(): void {
    this.listeners.forEach(unsub => unsub());
    this.listeners = [];

    if (this._offsetListener) {
      this._offsetListener();
      this._offsetListener = null;
    }

    // Don't cancel disconnectRef here, since only leaveRoom() does, after the removal works
    this.disconnectRef = null;

    if (this._connectedListener) {
      this._connectedListener();
      this._connectedListener = null;
    }

    this.currentRoomCode = null;
    this._lastLiveScoreTime = null;
    this.scoreV2Enabled = false;
    this._roomRoundAt = null;
    this._playingRoundAt = null;
  }
}

// The public methods from multiplayer/, non-enumerable like class body methods
for (const methods of [membershipMethods, roundMethods, settingsMethods, feedMethods]) {
  for (const [name, value] of Object.entries(methods)) {
    Object.defineProperty(MultiplayerService.prototype, name, { value, writable: true, configurable: true, enumerable: false });
  }
}

export type { MultiplayerService };

export const multiplayerService = new MultiplayerService();
