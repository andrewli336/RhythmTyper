// Writes the player's own presence/{uid}, with onDisconnect for normal exits and a heartbeat
// keeping lastSeen fresh in case of crashes
import { rtdb } from './firebase';
import {
  ref, set, remove, onValue, onDisconnect, serverTimestamp, type Unsubscribe
} from 'firebase/database';
import { offlineDetector } from './offlineDetector';
import settingsManager from '../managers/settingsManager';

// Experimental "appear offline", which skips every presence write
function isPresenceDisabled(): boolean {
  return settingsManager.get('online.disablePresence') === true;
}

// Kept rare, since every write reaches every subscriber, but well inside PRESENCE_STALE_MS
const HEARTBEAT_MS = 240000;

// What a presence entry shows besides the name
interface PresenceProfile {
  country: string | null;
  globalRank: number | null;
  profilePictureUrl: string | null;
}

class PresenceServiceRtdb {
  isTabActive: boolean;
  visibilityHandler: (() => void) | null;
  beforeUnloadHandler: (() => void) | null;
  heartbeatInterval: ReturnType<typeof setInterval> | null;
  connectedUnsubscribe: Unsubscribe | null;
  currentUserId: string | null;
  currentUsername: string | null;
  currentProfile: PresenceProfile | null;

  constructor() {
    // visibilitychange only fires on a change, so a tab restored hidden would heartbeat forever
    this.isTabActive = typeof document !== 'undefined' ? !document.hidden : true;
    this.visibilityHandler = null;
    this.beforeUnloadHandler = null;
    this.heartbeatInterval = null;
    this.connectedUnsubscribe = null;
    this.currentUserId = null;
    this.currentUsername = null;
    this.currentProfile = null;

    this.watchPresenceToggle();
  }

  watchPresenceToggle(): void {
    settingsManager.subscribe('online', (_category, key, value) => {
      if (key !== 'disablePresence') return;
      if (value) {
        void this.removePresence();
      } else {
        void this.updatePresence();
      }
    });
  }

  myRef() {
    return this.currentUserId ? ref(rtdb, `presence/${this.currentUserId}`) : null;
  }

  async initializePresence(
    userId: string | null = null, username: string | null = null, profile: Partial<PresenceProfile> = {},
  ): Promise<void> {
    if (offlineDetector.isOffline()) {
      return;
    }
    if (!userId) {
      await this.cleanup();
      return;
    }

    this.currentUserId = userId;
    this.currentUsername = username;
    this.currentProfile = {
      country: profile.country ?? null,
      globalRank: profile.globalRank ?? null,
      profilePictureUrl: profile.profilePictureUrl ?? null,
    };

    // Visibility only, not focus, since a window that's visible but not focused is still online
    if (!this.visibilityHandler) {
      this.visibilityHandler = () => this.handleVisibilityChange();
      // Unloading only deletes, keeping onDisconnect so a lost delete can't leave the entry forever
      this.beforeUnloadHandler = () => this.removePresence();

      document.addEventListener('visibilitychange', this.visibilityHandler);
      window.addEventListener('beforeunload', this.beforeUnloadHandler);
    }

    // Set up onDisconnect again on every (re)connect, since the registration dies with the connection
    if (!this.connectedUnsubscribe) {
      this.connectedUnsubscribe = onValue(ref(rtdb, '.info/connected'), (snap) => {
        if (snap.val() !== true) return;
        const myRef = this.myRef();
        if (!myRef) return;
        onDisconnect(myRef).remove().then(() => {
          if (this.isTabActive) void this.updatePresence();
        }).catch(() => {});
      });
    }

    await this.updatePresence();

    if (!this.heartbeatInterval) {
      this.heartbeatInterval = setInterval(() => {
        if (this.isTabActive) void this.updatePresence();
      }, HEARTBEAT_MS);
    }
  }

  // Coming back writes right away instead of waiting for the next heartbeat
  handleVisibilityChange(): void {
    const wasActive = this.isTabActive;
    this.isTabActive = !document.hidden;
    if (this.isTabActive !== wasActive) void this.updatePresence();
  }

  async updatePresence(): Promise<void> {
    const myRef = this.myRef();
    if (!myRef || offlineDetector.isOffline() || isPresenceDisabled()) return;

    if (!this.isTabActive) {
      await this.removePresence();
      return;
    }

    try {
      await set(myRef, {
        userId: this.currentUserId,
        username: this.currentUsername,
        country: this.currentProfile?.country ?? null,
        globalRank: this.currentProfile?.globalRank ?? null,
        profilePictureUrl: this.currentProfile?.profilePictureUrl ?? null,
        status: 'online',
        lastSeen: serverTimestamp(),
      });
    } catch (error) {
      console.error(error);
    }
  }

  async removePresence(): Promise<void> {
    const myRef = this.myRef();
    if (!myRef) return;
    try {
      await remove(myRef);
    } catch {
      // Out of date entries get filtered by lastSeen anyway
    }
  }

  async cleanup(): Promise<void> {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    const myRef = this.myRef();
    // Best effort
    if (myRef) onDisconnect(myRef).cancel().catch(() => {});
    await this.removePresence();
    if (this.connectedUnsubscribe) {
      this.connectedUnsubscribe();
      this.connectedUnsubscribe = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      window.removeEventListener('beforeunload', this.beforeUnloadHandler!);
      this.visibilityHandler = null;
      this.beforeUnloadHandler = null;
    }
    this.currentUserId = null;
    this.currentUsername = null;
    this.currentProfile = null;
  }
}

export const presenceServiceRtdb = new PresenceServiceRtdb();
