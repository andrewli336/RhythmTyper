// User rows for the sign-in and lookup routes
// The users_username_unique index keeps names unique
import { pool, type Queryable } from "../db/pool";
import { withTxn } from "../db/txn";

export interface UserRow {
  id: string;
  username: string;
  country: string;
  region: string | null;
  description: string | null;
  avatar_url: string | null;
  provider: string | null;
  preferences: unknown;
  is_admin: boolean;
  is_nominator: boolean;
  is_rank_manager: boolean;
  discord_id: string | null;
  banned: boolean;
  banned_at: Date | null;
  banned_by: string | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

interface UserSearchRow {
  id: string;
  username: string;
  avatar_url: string | null;
  country: string;
  total_pp: number;
  global_rank: number | null;
}

interface NewUserProfile {
  uid: string;
  username: string;
  country: string;
  region: string | null;
  providerId: string | null;
  avatarUrl: string | null;
}

// Whether a live user has this name, or anyone used to (ignoring case)
async function usernameTakenOrReserved(username: string, client: Queryable = pool): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM users WHERE lower(username) = lower($1) AND deleted_at IS NULL
       UNION ALL
       SELECT 1 FROM username_history WHERE lower(old_username) = lower($1)`,
    [username]);
  return rowCount !== 0;
}

// Whether anyone used to have this username (ignoring case)
async function usernameReserved(username: string, client: Queryable = pool): Promise<boolean> {
  const reserved = await client.query(
    `SELECT 1 FROM username_history WHERE lower(old_username) = lower($1)`,
    [username]);
  return reserved.rowCount! > 0;
}

async function liveUserById(uid: string, client: Queryable = pool): Promise<UserRow | null> {
  const { rows } = await client.query<UserRow>(
    `SELECT u.* FROM users u
       WHERE u.id = $1 AND u.deleted_at IS NULL`, [uid]);
  return rows[0] || null;
}

// A taken name rejects with the unique violation (23505), which the caller answers
async function createUserProfile({ uid, username, country, region, providerId, avatarUrl }: NewUserProfile): Promise<void> {
  await withTxn(async (c) => {
    await c.query(
      // Saved with the capitalisation they typed, and the index makes uniqueness ignore case
      `INSERT INTO users (id, username, country, region,
             provider, avatar_url)
           VALUES ($1, $2, $3, $4, $5, $6)`,
      [uid, username, country, region,
        providerId, avatarUrl]);
    await c.query(
      `INSERT INTO player_stats (user_id) VALUES ($1)
           ON CONFLICT (user_id) DO NOTHING`, [uid]);
  });
}

// `prefix` is already lowercase
async function searchUsersByPrefix(prefix: string, limit: number, client: Queryable = pool): Promise<UserSearchRow[]> {
  const { rows } = await client.query<UserSearchRow>(
    `SELECT u.id, u.username, u.avatar_url, u.country,
              ps.total_pp, ps.global_rank
       FROM users u JOIN player_stats ps ON ps.user_id = u.id
       -- lower() on both sides, because username keeps the casing the player typed
       -- This scans the whole table, since LIKE can't use the lower(username) index
       -- with our collation, and the table is small enough that it doesn't matter
       WHERE lower(u.username) LIKE lower($1) || '%' ESCAPE '\\'
         AND u.banned = false AND u.deleted_at IS NULL
       ORDER BY lower(u.username) ASC
       LIMIT $2`, [prefix.replace(/[\\%_]/g, "\\$&"), limit]);
  return rows;
}

async function avatarRowsByIds(ids: string[], client: Queryable = pool): Promise<{ id: string; avatar_url: string | null }[]> {
  const { rows } = await client.query<{ id: string; avatar_url: string | null }>(
    `SELECT id, avatar_url FROM users WHERE id = ANY($1)`, [ids]);
  return rows;
}

async function playHeatmapRow(userId: string, client: Queryable = pool): Promise<{ play_heatmap: Record<string, number> } | null> {
  const { rows } = await client.query<{ play_heatmap: Record<string, number> }>(
    `SELECT play_heatmap FROM player_stats WHERE user_id = $1`, [userId]);
  return rows[0] || null;
}

export {
  usernameTakenOrReserved, usernameReserved, liveUserById, createUserProfile,
  searchUsersByPrefix, avatarRowsByIds, playHeatmapRow,
};
