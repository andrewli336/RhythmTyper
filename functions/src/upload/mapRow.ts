// The upload's maps row and version history, upserted on the upload transaction's client
import type { PoolClient } from "pg";
import { sanitizeMapText } from "./rtmShared";
import type { ExtractedMetadata } from "./mapMetadataExtractor";
import type { MapRow } from "../repos/maps";

// One entry in maps.version_history
interface VersionEntry {
  version: number;
  type: "edited" | "uploaded";
  timestamp: string | Date;
  patchNotes?: string;
}

function versionHistoryFor({ isUpdate, existing, newVersion, patchNotes }: {
  isUpdate: boolean;
  existing: Pick<MapRow, "version_history" | "uploaded_at"> | null;
  newVersion: number;
  patchNotes?: string;
}): VersionEntry[] {
  const historyEntry: VersionEntry = { version: newVersion, type: isUpdate ? "edited" : "uploaded",
    timestamp: new Date().toISOString() };
  const notes = sanitizeMapText(patchNotes);
  if (isUpdate && notes) historyEntry.patchNotes = notes;
  return isUpdate
    ? [...(existing!.version_history?.length ? existing!.version_history as VersionEntry[]
        : [{ version: 1, type: "uploaded" as const, timestamp: existing!.uploaded_at }]), historyEntry]
    : [historyEntry];
}

async function upsertMapRow(c: PoolClient, {
  mapsetId, metadata, userId, validatedBpm, maxDuration, validatedOffset, validatedPreviewTime,
  status, audioPreviewUrl, backgroundUrls, newVersion, rtmUrl, rtmSize, versionHistory,
}: {
  mapsetId: string;
  metadata: ExtractedMetadata;
  userId: string;
  validatedBpm: number;
  maxDuration: number;
  validatedOffset: number;
  validatedPreviewTime: number;
  status: string;
  audioPreviewUrl: string | null;
  backgroundUrls: string[];
  newVersion: number;
  rtmUrl: string;
  rtmSize: number;
  versionHistory: VersionEntry[];
}): Promise<void> {
  await c.query(
    `INSERT INTO maps (mapset_id, song_name, artist_name, mapper_id, bpm,
       duration, offset_ms, preview_time, status, description, tags, language,
       explicit, has_video, has_custom_hitsounds, audio_preview_url,
       background_image_url, background_urls, rtm_url, rtm_size, version,
       version_history, multiple_media, content_updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23, now())
     ON CONFLICT (mapset_id) DO UPDATE SET
       song_name = EXCLUDED.song_name, artist_name = EXCLUDED.artist_name,
       bpm = EXCLUDED.bpm, duration = EXCLUDED.duration,
       offset_ms = EXCLUDED.offset_ms, preview_time = EXCLUDED.preview_time,
       status = EXCLUDED.status, description = EXCLUDED.description,
       tags = EXCLUDED.tags, language = EXCLUDED.language,
       explicit = EXCLUDED.explicit, has_video = EXCLUDED.has_video,
       has_custom_hitsounds = EXCLUDED.has_custom_hitsounds,
       audio_preview_url = EXCLUDED.audio_preview_url,
       background_image_url = EXCLUDED.background_image_url,
       background_urls = EXCLUDED.background_urls,
       rtm_url = EXCLUDED.rtm_url, rtm_size = EXCLUDED.rtm_size,
       version = EXCLUDED.version, version_history = EXCLUDED.version_history,
       multiple_media = EXCLUDED.multiple_media,
       nomination_count = 0, content_updated_at = now()`,
    [mapsetId,
      sanitizeMapText(metadata.songName),
      sanitizeMapText(metadata.artistName),
      userId, validatedBpm, Math.round(maxDuration), validatedOffset, validatedPreviewTime,
      status,
      sanitizeMapText(metadata.description),
      sanitizeMapText(metadata.tags || ""),
      metadata.language, !!metadata.explicit, !!metadata.hasVideo,
      !!metadata.hasCustomHitsounds,
      audioPreviewUrl,
      backgroundUrls[0] ? `${backgroundUrls[0]}?v=${newVersion}` : null,
      backgroundUrls.map((u) => `${u}?v=${newVersion}`),
      `${rtmUrl}?v=${newVersion}`, rtmSize, newVersion,
      JSON.stringify(versionHistory), metadata.multipleMedia]);
}

export { versionHistoryFor, upsertMapRow };
