// The one select and serializer behind every map object the API returns
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { onlineOffsetOf } from "../ranking/onlineOffset";
import type { MapStatus } from "../../../shared/mapStatus";

export interface MapRow {
  mapset_id: string;
  song_name: string;
  artist_name: string;
  mapper_id: string | null;
  mapper_name: string | null;
  bpm: number | null;
  duration: number | null;
  offset_ms: number | null;
  preview_time: number | null;
  status: MapStatus;
  qualified_at: Date | null;
  ranked_at: Date | null;
  status_since: Date;
  ranked_by: string | null;
  qualified_by: string | null;
  content_updated_at: Date;
  online_offset_ms: number;
  description: string | null;
  tags: string | null;
  language: string | null;
  explicit: boolean;
  has_video: boolean;
  has_custom_hitsounds: boolean;
  audio_preview_url: string | null;
  multiple_media: boolean;
  background_image_url: string | null;
  background_urls: string[];
  rtm_url: string | null;
  rtm_size: string | null;
  version: number;
  version_history: unknown[];
  play_count: string;
  download_count: string;
  favorite_count: number;
  nomination_count: number;
  uploaded_at: Date;
  last_played: Date | null;
  updated_at: Date;
  deleted_at: Date | null;
}

// Built by json_agg, so there are no Dates or bigints
interface MapSelectDifficulty {
  id: string;
  name: string;
  star_rating: number | null;
  star_rating_nc: number | null;
  star_rating_ht: number | null;
  overall_difficulty: number | null;
  od_nc: number | null;
  od_ht: number | null;
  note_count: number | null;
  tap_count: number | null;
  catch_count: number | null;
  hold_count: number | null;
  typing_count: number | null;
  length_seconds: number | null;
  background_url: string | null;
  key_count: number | null;
  play_count: number;
}

export interface MapSelectRow extends MapRow {
  mapper_username: string | null;
  difficulties: MapSelectDifficulty[] | null;
  nominations_list: { nominator_id: string; nominator_username: string; nominated_at: string }[] | null;
}

function serializeMapRow(r: MapSelectRow) {
  return {
    mapsetId: r.mapset_id,
    songName: r.song_name,
    artistName: r.artist_name,
    mapper: r.mapper_username || r.mapper_name,
    mapperId: r.mapper_id,
    bpm: r.bpm,
    duration: r.duration,
    offset: r.offset_ms,
    previewTime: r.preview_time,
    status: r.status,
    description: r.description,
    tags: r.tags,
    language: r.language,
    explicit: r.explicit,
    hasVideo: r.has_video,
    hasCustomHitsounds: r.has_custom_hitsounds,
    audioPreviewUrl: r.audio_preview_url,
    backgroundImageUrl: r.background_image_url,
    rtmUrl: r.rtm_url,
    version: r.version,
    playCount: Number(r.play_count) || 0,
    favoriteCount: r.favorite_count || 0,
    versionHistory: r.version_history || [],
    nominations: (r.nominations_list || []).map((n) => ({
      nominatorId: n.nominator_id, nominatorUsername: n.nominator_username,
      nominatedAt: n.nominated_at
    })),
    uploadedAt: iso(r.uploaded_at),
    rankedDate: r.ranked_at ? r.ranked_at.toISOString() : undefined,
    onlineOffset: onlineOffsetOf(r),
    qualifiedDate: r.qualified_at ? r.qualified_at.toISOString() : undefined,
    lovedDate: r.status === "loved" && r.status_since ? r.status_since.toISOString() : undefined,
    difficulties: (r.difficulties || []).map((d) => ({
      // The server's difficulties.id, which is a different id from the .rtm's diffId
      id: d.id,
      name: d.name,
      starRating: d.star_rating,
      starRatingNC: d.star_rating_nc,
      starRatingHT: d.star_rating_ht,
      overallDifficulty: d.overall_difficulty,
      overallDifficultyNC: d.od_nc,
      overallDifficultyHT: d.od_ht,
      noteCount: d.note_count,
      tapCount: d.tap_count,
      catchCount: d.catch_count,
      holdCount: d.hold_count,
      typingCount: d.typing_count,
      length: d.length_seconds,
      backgroundUrl: d.background_url || r.background_image_url,
      playCount: Number(d.play_count) || 0,
      // The key mode: 30, 31, 40 or 41, see keyCountFor in shared/keys.ts
      keyCount: d.key_count ?? 30,
    })),
  };
}

const MAP_SELECT = `
  SELECT m.*, u.username AS mapper_username,
    (SELECT json_agg(json_build_object(
        'id', d.id, 'name', d.name, 'star_rating', d.star_rating,
        'star_rating_nc', d.star_rating_nc, 'star_rating_ht', d.star_rating_ht,
        'overall_difficulty', d.overall_difficulty, 'od_nc', d.od_nc, 'od_ht', d.od_ht,
        'note_count', d.note_count, 'tap_count', d.tap_count,
        'catch_count', d.catch_count, 'hold_count', d.hold_count,
        'typing_count', d.typing_count, 'length_seconds', d.length_seconds,
        'background_url', d.background_url, 'key_count', d.key_count,
        'play_count', d.play_count)
        ORDER BY d.star_rating ASC NULLS LAST)
     FROM difficulties d WHERE d.mapset_id = m.mapset_id) AS difficulties,
    (SELECT json_agg(json_build_object(
        'nominator_id', n.nominator_id,
        'nominator_username', nu.username,
        'nominated_at', n.nominated_at) ORDER BY n.nominated_at ASC)
     FROM nominations n JOIN users nu ON nu.id = n.nominator_id
     WHERE n.mapset_id = m.mapset_id) AS nominations_list
  FROM maps m
  LEFT JOIN users u ON u.id = m.mapper_id
`;

async function liveMapById(mapsetId: string, client: Queryable = pool): Promise<MapRow | null> {
  const { rows } = await client.query<MapRow>(
    `SELECT * FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL`, [mapsetId]);
  return rows[0] || null;
}

async function mapExists(mapsetId: string, client: Queryable = pool): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL`, [mapsetId]);
  return rowCount! > 0;
}

export { MAP_SELECT, serializeMapRow, liveMapById, mapExists };
