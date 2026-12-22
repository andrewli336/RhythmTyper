// Social data, with names from live JOINs and only favorite_count and like_count kept as counters
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { newDocId } from "../db/ids";
import { withTxn } from "../db/txn";
import { serializeMapRow, MAP_SELECT, type MapSelectRow } from "./maps";

interface UserListCursor {
  sec: number;
  nanos: number;
  afterId: string;
}

// Which user-list table a page reads, and by which column (fixed names, never from the request)
interface UserListQuery {
  table: string;
  filterCol: string;
  filterValue: string;
  uidCol: string;
  cursor: UserListCursor | null;
}

interface CommentRow {
  id: string;
  mapset_id: string;
  user_id: string;
  body: string;
  like_count: number;
  created_at: Date;
  username: string;
  avatar_url: string | null;
  liked: boolean;
}

interface MostPlayedRow {
  mapset_id: string;
  difficulty_name: string;
  play_count: number;
  song_name: string | null;
  artist_name: string | null;
  background_image_url: string | null;
}

// The cursor keeps the {afterSec, afterNanos, afterId} names that bots already use
// afterId breaks ties between rows with the same time
const USER_LIST_PAGE_SIZE = 50;

function parseUserListCursor(query: Record<string, unknown>): UserListCursor | null {
  const { afterSec, afterNanos, afterId } = query as { afterSec?: string; afterNanos?: string; afterId?: string };
  if (afterSec === undefined || !afterId) return null;
  const sec = parseInt(afterSec, 10);
  const nanos = parseInt(afterNanos || "0", 10);
  // A broken cursor (from a hand-made URL) just gets the first page
  if (isNaN(sec) || isNaN(nanos)) return null;
  return { sec, nanos, afterId };
}

async function userListPage({ table, filterCol, filterValue, uidCol, cursor }: UserListQuery) {
  const { rows } = await pool.query<{ uid: string; username: string; after_sec: string; after_nanos: string }>(
    `SELECT t.${uidCol} AS uid,
            COALESCE(u.username, 'Unknown') AS username,
            floor(extract(epoch from t.created_at))::bigint AS after_sec,
            (extract(microseconds from t.created_at)::bigint % 1000000) * 1000 AS after_nanos
     FROM ${table} t
     LEFT JOIN users u ON u.id = t.${uidCol} AND u.deleted_at IS NULL
     WHERE t.${filterCol} = $1
       AND ($2::bigint IS NULL OR
            (t.created_at, t.${uidCol}) <
            (to_timestamp($2::bigint) + (($3::bigint / 1000) * interval '1 microsecond'), $4::text))
     ORDER BY t.created_at DESC, t.${uidCol} DESC
     LIMIT ${USER_LIST_PAGE_SIZE + 1}`,
    [filterValue, cursor ? cursor.sec : null, cursor ? cursor.nanos : 0,
      cursor ? cursor.afterId : ""]);

  const page = rows.slice(0, USER_LIST_PAGE_SIZE);
  const hasMore = rows.length > USER_LIST_PAGE_SIZE;
  const last = page[page.length - 1];
  return {
    users: page.map((r) => ({ uid: r.uid, username: r.username })),
    nextCursor: hasMore
      ? { afterSec: Number(last.after_sec), afterNanos: Number(last.after_nanos), afterId: last.uid }
      : null,
  };
}

async function toggleFavorite(uid: string, mapsetId: string): Promise<{ favorited: boolean }> {
  return withTxn(async (c) => {
    const ins = await c.query(
      `INSERT INTO favorites (user_id, mapset_id) VALUES ($1, $2)
         ON CONFLICT (user_id, mapset_id) DO NOTHING`, [uid, mapsetId]);
    if (ins.rowCount === 1) {
      await c.query(
        `UPDATE maps SET favorite_count = favorite_count + 1 WHERE mapset_id = $1`,
        [mapsetId]);
      return { favorited: true };
    }
    const del = await c.query(
      `DELETE FROM favorites WHERE user_id = $1 AND mapset_id = $2`, [uid, mapsetId]);
    if (del.rowCount === 1) {
      await c.query(
        `UPDATE maps SET favorite_count = GREATEST(favorite_count - 1, 0)
           WHERE mapset_id = $1`, [mapsetId]);
    }
    return { favorited: false };
  });
}

// A user's favorite maps as API map objects, newest favorite first
async function userFavorites(uid: string, client: Queryable = pool) {
  const { rows } = await client.query<MapSelectRow>(
    `SELECT m.*
       FROM favorites f
       JOIN LATERAL (
         ${MAP_SELECT}
         WHERE m.mapset_id = f.mapset_id AND m.deleted_at IS NULL
       ) m ON true
       WHERE f.user_id = $1
       ORDER BY f.created_at DESC`, [uid]);
  return rows.map(serializeMapRow);
}

async function toggleFollow(uid: string, targetUserId: string): Promise<{ following: boolean }> {
  return withTxn(async (c) => {
    const ins = await c.query(
      `INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2)
         ON CONFLICT (follower_id, followed_id) DO NOTHING`, [uid, targetUserId]);
    if (ins.rowCount === 1) return { following: true };
    await c.query(
      `DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2`,
      [uid, targetUserId]);
    return { following: false };
  });
}

async function isFollowing(uid: string, targetUserId: string, client: Queryable = pool): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM follows WHERE follower_id = $1 AND followed_id = $2`,
    [uid, targetUserId]);
  return rowCount! > 0;
}

// Retries with a new id if the id collides
async function addComment(mapsetId: string, uid: string, body: string, client: Queryable = pool): Promise<string> {
  let commentId: string | null = null;
  for (let attempt = 0; attempt < 3 && !commentId; attempt++) {
    const id = newDocId();
    try {
      await client.query(
        `INSERT INTO comments (id, mapset_id, user_id, body) VALUES ($1, $2, $3, $4)`,
        [id, mapsetId, uid, body]);
      commentId = id;
    } catch (e) {
      if ((e as { code?: unknown }).code !== "23505") throw e;
    }
  }
  if (!commentId) throw new Error("comment id collision");
  return commentId;
}

// One page of a map's comments, newest first
// `liked` is for whoever's viewing
async function commentsPage(
  mapsetId: string, { startAfter, limit, viewerUid }: { startAfter?: string | null; limit: number; viewerUid?: string | null },
  client: Queryable = pool,
) {
  const { rows } = await client.query<CommentRow>(
    `SELECT c.id, c.mapset_id, c.user_id, c.body, c.like_count, c.created_at,
              u.username, u.avatar_url,
              EXISTS(SELECT 1 FROM comment_likes cl
                     WHERE cl.comment_id = c.id AND cl.user_id = $4) AS liked
       FROM comments c
       JOIN users u ON u.id = c.user_id AND u.banned = false AND u.deleted_at IS NULL
       WHERE c.mapset_id = $1 AND c.deleted_at IS NULL
         AND ($2::text IS NULL OR (c.created_at, c.id) <
              (SELECT created_at, id FROM comments WHERE id = $2))
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT $3`, [mapsetId, startAfter || null, limit, viewerUid || ""]);

  return rows.map((r) => ({
    id: r.id,
    mapId: r.mapset_id,
    uid: r.user_id,
    username: r.username,
    profilePictureUrl: r.avatar_url || null,
    comment: r.body,
    likes: r.like_count,
    liked: r.liked,
    createdAt: iso(r.created_at),
  }));
}

// Null if the comment doesn't exist
async function toggleCommentLike(commentId: string, uid: string): Promise<{ success: boolean; liked: boolean } | null> {
  return withTxn(async (c) => {
    const cm = await c.query(
      `SELECT 1 FROM comments WHERE id = $1 AND deleted_at IS NULL`, [commentId]);
    if (!cm.rowCount) return null;
    const ins = await c.query(
      `INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2)
         ON CONFLICT (comment_id, user_id) DO NOTHING`, [commentId, uid]);
    if (ins.rowCount === 1) {
      await c.query(
        `UPDATE comments SET like_count = like_count + 1 WHERE id = $1`, [commentId]);
      return { success: true, liked: true };
    }
    const del = await c.query(
      `DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
      [commentId, uid]);
    if (del.rowCount === 1) {
      await c.query(
        `UPDATE comments SET like_count = GREATEST(like_count - 1, 0) WHERE id = $1`,
        [commentId]);
    }
    return { success: true, liked: false };
  });
}

// A live comment's { user_id }, or null if there isn't one
async function liveComment(commentId: string, client: Queryable = pool): Promise<{ user_id: string } | null> {
  const { rows } = await client.query<{ user_id: string }>(
    `SELECT user_id FROM comments WHERE id = $1 AND deleted_at IS NULL`, [commentId]);
  return rows[0] || null;
}

async function softDeleteComment(commentId: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `UPDATE comments SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`,
    [commentId]);
}

// Keyed on difficulty name
// A 'completed' attempt is the same play as its score, so it's only counted once
// 'legacy' rows don't name a map
async function mostPlayedMaps(uid: string, limit: number, client: Queryable = pool) {
  const { rows } = await client.query<MostPlayedRow>(
    `SELECT p.mapset_id, p.difficulty_name, p.play_count,
              m.song_name, m.artist_name, m.background_image_url
       FROM (SELECT mapset_id, difficulty_name,
                    count(*)::int AS play_count, max(played_at) AS last_played
             FROM (SELECT mapset_id, difficulty_name, played_at FROM scores WHERE user_id = $1
                   UNION ALL
                   SELECT mapset_id, difficulty_name, played_at FROM attempts
                   WHERE user_id = $1 AND outcome IN ('retry', 'quit', 'failed')) plays
             GROUP BY mapset_id, difficulty_name
             ORDER BY count(*) DESC, max(played_at) DESC
             LIMIT $2) p
       LEFT JOIN maps m ON m.mapset_id = p.mapset_id
       ORDER BY p.play_count DESC, p.last_played DESC`, [uid, limit]);
  return rows.map((r) => ({
    mapsetId: r.mapset_id,
    artist: r.artist_name || "Unknown Artist",
    title: r.song_name || "Unknown Song",
    difficultyName: r.difficulty_name,
    backgroundImageUrl: r.background_image_url,
    playCount: r.play_count,
  }));
}

export {
  parseUserListCursor, userListPage, toggleFavorite, userFavorites, toggleFollow,
  isFollowing, addComment, commentsPage, toggleCommentLike, liveComment,
  softDeleteComment, mostPlayedMaps,
};
