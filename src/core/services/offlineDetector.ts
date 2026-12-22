// Whether the API's /health check answers, checked again once the last answer gets old
// isOffline() stays synchronous so it can be called while rendering
// Anything that shouldn't act on an old answer should await refresh() first

import { API_URL } from '../../config';

const RESULT_TTL_MS = 30 * 1000;
const PROBE_TIMEOUT_MS = 8000;

class OfflineDetector {
  offline: boolean;
  checked: boolean;
  lastCheckedAt: number;
  inFlight: Promise<boolean> | null;

  constructor() {
    this.offline = false;
    this.checked = false;
    this.lastCheckedAt = 0;
    this.inFlight = null;

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('offline', () => {
        this.offline = true;
        this.checked = true;
        this.lastCheckedAt = Date.now();
      });
      window.addEventListener('online', () => {
        // Getting the connection back doesn't tell us anything about the API, so check again
        this.lastCheckedAt = 0;
        void this.refresh();
      });
    }
  }

  // Calls made at the same time share one request
  async refresh(): Promise<boolean> {
    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      try {
        const res = await fetch(`${API_URL}/health`, {
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        this.offline = !res.ok;
      } catch (error) {
        this.offline = true;
        console.error(error);
      }
      this.checked = true;
      this.lastCheckedAt = Date.now();
      this.inFlight = null;
      return this.offline;
    })();

    return this.inFlight;
  }

  // Safe to call often, since it only rechecks once the result is older than the TTL
  async checkHealth(): Promise<void> {
    if (this.checked && !this.isStale()) return;
    await this.refresh();
  }

  isStale(): boolean {
    return Date.now() - this.lastCheckedAt > RESULT_TTL_MS;
  }

  isOffline(): boolean {
    if (this.checked && this.isStale() && !this.inFlight) {
      void this.refresh();
    }
    return this.offline;
  }
}

export const offlineDetector = new OfflineDetector();
