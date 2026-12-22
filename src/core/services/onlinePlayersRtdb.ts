// The TopBar's online players feed, kept apart from presenceServiceRtdb so logging out doesn't
// tear it down
import { rtdb } from './firebase';
import { ref, get, onValue, type Unsubscribe } from 'firebase/database';
import { offlineDetector } from './offlineDetector';
import { toOnlineUsers, type OnlineUser } from './onlineUsers';

type OnlineCountListener = (count: number) => void;

// Entries can go out of date without any data event firing
const REDERIVE_MS = 60000;

class OnlinePlayersRtdb {
  countListeners: Set<OnlineCountListener>;
  currentCount: number;
  // The presence/ snapshot, which we don't trust
  lastSnapshot: unknown;
  cachedUsers: OnlineUser[] | null;
  serverTimeOffset: number;
  presenceUnsubscribe: Unsubscribe | null;
  offsetUnsubscribe: Unsubscribe | null;
  rederiveTimer: ReturnType<typeof setInterval> | null;

  constructor() {
    this.countListeners = new Set();
    this.currentCount = 0;
    this.lastSnapshot = null;
    this.cachedUsers = null;
    this.serverTimeOffset = 0;
    this.presenceUnsubscribe = null;
    this.offsetUnsubscribe = null;
    this.rederiveTimer = null;
  }

  derive(): OnlineUser[] {
    const users = toOnlineUsers(this.lastSnapshot, Date.now() + this.serverTimeOffset);
    this.cachedUsers = users;
    if (users.length !== this.currentCount) {
      this.currentCount = users.length;
      this.notifyCountListeners();
    }
    return users;
  }

  notifyCountListeners(): void {
    for (const listener of this.countListeners) {
      try {
        listener(this.currentCount);
      } catch (error) {
        console.error(error);
      }
    }
  }

  start(): void {
    if (this.presenceUnsubscribe) return;
    // Judged on server time, since a device clock that's off by the window would show 0 or everyone
    this.offsetUnsubscribe = onValue(ref(rtdb, '.info/serverTimeOffset'), (snap) => {
      this.serverTimeOffset = snap.val() || 0;
    });
    this.presenceUnsubscribe = onValue(ref(rtdb, 'presence'), (snap) => {
      this.lastSnapshot = snap.val();
      this.derive();
    }, (error) => {
      console.error(error);
    });
    this.rederiveTimer = setInterval(() => this.derive(), REDERIVE_MS);
  }

  stop(): void {
    if (this.presenceUnsubscribe) {
      this.presenceUnsubscribe();
      this.presenceUnsubscribe = null;
    }
    if (this.offsetUnsubscribe) {
      this.offsetUnsubscribe();
      this.offsetUnsubscribe = null;
    }
    if (this.rederiveTimer) {
      clearInterval(this.rederiveTimer);
      this.rederiveTimer = null;
    }
  }

  subscribeToOnlineCount(callback: OnlineCountListener): () => void {
    this.countListeners.add(callback);
    callback(this.currentCount);
    this.start();
    return () => {
      this.countListeners.delete(callback);
      if (this.countListeners.size === 0) {
        this.stop();
      }
    };
  }

  async getOnlineUsers(): Promise<OnlineUser[]> {
    if (offlineDetector.isOffline()) return [];
    if (this.presenceUnsubscribe && this.cachedUsers) {
      return this.cachedUsers;
    }
    try {
      const snap = await get(ref(rtdb, 'presence'));
      this.lastSnapshot = snap.val();
      return this.derive();
    } catch (error) {
      console.error(error);
      return this.cachedUsers || [];
    }
  }
}

export const onlinePlayersRtdb = new OnlinePlayersRtdb();
