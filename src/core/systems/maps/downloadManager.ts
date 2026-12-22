// Download state that sticks around when components mount and unmount
import type { DownloadMetadata, MapLoader } from './mapLoader';

type ProgressListener = (progress: number | undefined) => void;

interface DownloadResult {
  success: true;
  mapsetId: string;
}

class DownloadManager {
  // By mapsetId
  activeDownloads = new Map<string, { progress: number; promise: Promise<DownloadResult> }>();
  listeners = new Map<string, Set<ProgressListener>>();

  // Starts a download or joins the one already going
  async downloadMap(
    mapsetId: string, rtmUrl: string | null | undefined, metadata: DownloadMetadata = {},
    { loader }: { loader?: Pick<MapLoader, 'saveDownloadedMap'> } = {}
  ): Promise<DownloadResult> {
    const active = this.activeDownloads.get(mapsetId);
    if (active) return active.promise;

    const downloadPromise = this._performDownload(mapsetId, rtmUrl, metadata, loader);

    this.activeDownloads.set(mapsetId, { progress: 0, promise: downloadPromise });

    // The caller handles failure, and this cleanup chain shouldn't resurface it as unhandled
    downloadPromise.finally(() => {
      this.activeDownloads.delete(mapsetId);
      this.notifyListeners(mapsetId, undefined);
    }).catch(() => {});

    return downloadPromise;
  }

  async _performDownload(
    mapsetId: string, rtmUrl: string | null | undefined, metadata: DownloadMetadata, loader: Pick<MapLoader, 'saveDownloadedMap'> | undefined
  ): Promise<DownloadResult> {
    try {
      this.updateProgress(mapsetId, 0);

      if (!rtmUrl) throw new Error('No download URL provided');

      // It's a public CDN file, so there's no auth header
      const response = await fetch(rtmUrl, {
        method: 'GET',
        mode: 'cors',
        headers: {
          'Accept': 'application/zip, application/octet-stream, */*'
        }
      });

      if (!response.ok) {
        throw new Error(`Failed to download map: ${response.status} ${response.statusText}`);
      }

      const total = parseInt(response.headers.get('content-length')!, 10);
      let loaded = 0;

      const reader = response.body!.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        // The download fills 0 to 90 and saving fills the rest
        // Capped because a compressed response's content-length is less than the bytes read
        if (total) this.updateProgress(mapsetId, Math.min(90, Math.round((loaded / total) * 90)));
      }

      const blob = new Blob(chunks, { type: 'application/zip' });

      this.updateProgress(mapsetId, 90);

      // Imported here so we don't get a circular dependency
      const target = loader ?? (await import('./mapLoader')).mapLoader;

      await target.saveDownloadedMap(blob, mapsetId, metadata);

      this.updateProgress(mapsetId, 100);

      return { success: true, mapsetId };
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  updateProgress(mapsetId: string, progress: number): void {
    const download = this.activeDownloads.get(mapsetId);
    if (download) download.progress = progress;
    this.notifyListeners(mapsetId, progress);
  }

  notifyListeners(mapsetId: string, progress: number | undefined): void {
    this.listeners.get(mapsetId)?.forEach(callback => callback(progress));
  }

  subscribe(mapsetId: string, callback: ProgressListener): () => void {
    if (!this.listeners.has(mapsetId)) {
      this.listeners.set(mapsetId, new Set());
    }
    this.listeners.get(mapsetId)!.add(callback);

    const download = this.activeDownloads.get(mapsetId);
    if (download) {
      callback(download.progress);
    }

    return () => {
      const listeners = this.listeners.get(mapsetId);
      if (listeners) {
        listeners.delete(callback);
        if (listeners.size === 0) {
          this.listeners.delete(mapsetId);
        }
      }
    };
  }

  isDownloading(mapsetId: string): boolean {
    return this.activeDownloads.has(mapsetId);
  }

  getProgress(mapsetId: string): number | undefined {
    return this.activeDownloads.get(mapsetId)?.progress;
  }

  getActiveDownloads(): Record<string, number> {
    const downloads: Record<string, number> = {};
    for (const [mapsetId, download] of this.activeDownloads.entries()) {
      downloads[mapsetId] = download.progress;
    }
    return downloads;
  }
}

export const downloadManager = new DownloadManager();