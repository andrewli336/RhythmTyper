// The rows behind the link previews we render on the server (routes/meta)
import { pool, type Queryable } from "../db/pool";

interface MapPreviewRow {
  song_name: string;
  artist_name: string;
  status: string;
  play_count: string;
  favorite_count: number;
  uploaded_at: Date;
  background_image_url: string | null;
  mapper: string | null;
}

interface UserPreviewRow {
  username: string;
  avatar_url: string | null;
  global_rank: number | null;
  total_pp: number | null;
  play_count: number | null;
}

interface ScorePreviewRow {
  score: number;
  accuracy: number;
  pp: number | null;
  song_name: string | null;
  username: string | null;
}

// The preview fields for a live map, or null
async function mapPreview(mapsetId: string, client: Queryable = pool): Promise<MapPreviewRow | null> {
  const { rows } = await client.query<MapPreviewRow>(
    `SELECT m.song_name, m.artist_name, m.status, m.play_count, m.favorite_count,
                    m.uploaded_at, m.background_image_url,
                    COALESCE(u.username, m.mapper_name) AS mapper
             FROM maps m LEFT JOIN users u ON u.id = m.mapper_id
             WHERE m.mapset_id = $1 AND m.deleted_at IS NULL`, [mapsetId]);
  return rows[0] || null;
}

// The preview fields for a live player who isn't banned, or null
async function userPreview(userId: string, client: Queryable = pool): Promise<UserPreviewRow | null> {
  const { rows } = await client.query<UserPreviewRow>(
    `SELECT u.username, u.avatar_url,
                    ps.global_rank, ps.total_pp, ps.play_count
             FROM users u LEFT JOIN player_stats ps ON ps.user_id = u.id
             WHERE u.id = $1 AND u.deleted_at IS NULL AND u.banned = false`, [userId]);
  return rows[0] || null;
}

// The preview fields for a score, or null
// song_name and username are null if their row is gone
async function scorePreview(scoreId: string, client: Queryable = pool): Promise<ScorePreviewRow | null> {
  const { rows } = await client.query<ScorePreviewRow>(
    `SELECT s.score::float8 AS score, s.accuracy::float8 AS accuracy, s.pp,
                    m.song_name, u.username
             FROM scores s
             LEFT JOIN maps m ON m.mapset_id = s.mapset_id
             LEFT JOIN users u ON u.id = s.user_id
             WHERE s.id = $1`, [scoreId]);
  return rows[0] || null;
}

export { mapPreview, userPreview, scorePreview };
