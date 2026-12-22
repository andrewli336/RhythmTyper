// Room settings, per-player overrides and host controls, mixed into MultiplayerService
import { rtdb, auth } from '../firebase';
import { ref, set, update } from 'firebase/database';
import type { MultiplayerService } from '../multiplayerService';
import type { FreemodOverride, FreeplayOverride } from './roomData';

export const settingsMethods = {
  async toggleFreeplay(this: MultiplayerService): Promise<void> {
    return this._toggleSetting('freeplay');
  },

  async toggleFreemod(this: MultiplayerService): Promise<void> {
    return this._toggleSetting('freemod');
  },

  async toggleAllowSpeedMods(this: MultiplayerService): Promise<void> {
    return this._toggleSetting('allowSpeedMods');
  },

  async toggleScoreV2(this: MultiplayerService): Promise<void> {
    return this._toggleSetting('scoreV2');
  },

  async setFreeplayOverride(this: MultiplayerService, data: FreeplayOverride | null): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    await update(this._myPlayerRef(), {
      freeplay: data,
    });
  },

  async setFreemodOverride(this: MultiplayerService, data: FreemodOverride | null): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    await update(this._myPlayerRef(), {
      freemod: data,
    });
  },

  async setRoomName(this: MultiplayerService, name: string): Promise<void> {
    if (!this.currentRoomCode) return;
    await set(ref(rtdb, `rooms/${this.currentRoomCode}/name`), name.trim() || 'Unnamed Room');
  },

  async kickPlayer(this: MultiplayerService, uid: string): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    // The marker goes in the same write, otherwise the kicked player's reconnect adds them back
    await update(ref(rtdb, `rooms/${this.currentRoomCode}`), {
      [`kicked/${uid}`]: true,
      [`players/${uid}`]: null,
    });
  },

  async transferHost(this: MultiplayerService, newHostUid: string): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    await set(ref(rtdb, `rooms/${this.currentRoomCode}/host`), newHostUid);
  },
};
