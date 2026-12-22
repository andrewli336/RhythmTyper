// Watches the RTDB version signal and reports when this build is out of date
import { rtdb } from './firebase';
import { ref, onValue, get, type DataSnapshot, type DatabaseReference, type Unsubscribe } from 'firebase/database';
import { offlineDetector } from './offlineDetector';

// Vite injects a number or a numeric string, compared as a number since strings compare as text
const BUILD_TIMESTAMP = Number(__BUILD_TIMESTAMP__);

type BuildVersion = number;

// appVersion/current (scripts/update-app-version.ts writes a number)
interface VersionSignal {
  timestamp?: number | string;
}

type VersionListener = (isOutdated: boolean) => void;

export interface VersionInfo {
  current: string;
  latest: string;
  isOutdated: boolean;
}

const formatTimestamp = (timestamp: BuildVersion | null): string =>
  timestamp ? new Date(timestamp).toLocaleString() : 'Unknown';

class VersionCheckService {
  versionRef: DatabaseReference;
  currentVersion: BuildVersion;
  latestVersion: BuildVersion | null;
  isOutdated: boolean;
  listeners: Set<VersionListener>;
  unsubscribe: Unsubscribe | null;
  checkInterval: ReturnType<typeof setInterval> | null;

  constructor() {
    this.versionRef = ref(rtdb, 'appVersion/current');
    this.currentVersion = BUILD_TIMESTAMP;
    this.latestVersion = null;
    this.isOutdated = false;
    this.listeners = new Set();
    this.unsubscribe = null;
    this.checkInterval = null;
  }

  // Out of date if the remote build timestamp is newer
  applySignal(snapshot: DataSnapshot): void {
    const timestamp = Number((snapshot.val() as VersionSignal | null)?.timestamp);
    if (!timestamp) return;
    this.latestVersion = timestamp;
    const wasOutdated = this.isOutdated;
    this.isOutdated = this.currentVersion < timestamp;
    if (wasOutdated !== this.isOutdated) this.notifyListeners();
  }

  startMonitoring(): void {
    if (offlineDetector.isOffline()) return;
    this.unsubscribe = onValue(this.versionRef, (snapshot) => this.applySignal(snapshot));
    this.checkInterval = setInterval(() => this.checkVersion(), 5 * 60 * 1000);
  }

  async checkVersion(): Promise<void> {
    if (offlineDetector.isOffline()) return;
    try {
      this.applySignal(await get(this.versionRef));
    } catch {
      // Not critical, the next check or signal will catch up
    }
  }

  subscribe(callback: VersionListener): () => void {
    this.listeners.add(callback);
    callback(this.isOutdated);
    if (!this.unsubscribe) this.startMonitoring();

    return () => {
      this.listeners.delete(callback);
      if (this.listeners.size === 0) this.stopMonitoring();
    };
  }

  notifyListeners(): void {
    this.listeners.forEach(callback => callback(this.isOutdated));
  }

  stopMonitoring(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  getVersionInfo(): VersionInfo {
    return {
      current: formatTimestamp(this.currentVersion),
      latest: formatTimestamp(this.latestVersion),
      isOutdated: this.isOutdated
    };
  }
}

export const versionCheckService = new VersionCheckService();
