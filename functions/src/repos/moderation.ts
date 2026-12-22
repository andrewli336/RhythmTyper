// Moderation data, each function taking `client` so a caller inside withTxn can pass its own
import { pool, type Queryable } from "../db/pool";

interface DiscordUserRoles {
  id: string;
  username: string;
  is_admin: boolean;
  is_rank_manager: boolean;
  is_nominator: boolean;
}

// Grants nominator perms and saves the Discord id if one is given
async function grantNominator(targetUid: string, discordId: string | null, client: Queryable = pool): Promise<number | null> {
  const { rowCount } = await client.query(
    `UPDATE users SET is_nominator = true,
       discord_id = COALESCE($2, discord_id)
     WHERE id = $1 AND deleted_at IS NULL`, [targetUid, discordId]);
  return rowCount;
}

// The bot identifies callers by Discord id, so one id can only belong to one player
async function discordIdHolder(discordId: string, client: Queryable = pool): Promise<string | undefined> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM users WHERE discord_id = $1 AND deleted_at IS NULL LIMIT 1`, [discordId]);
  return rows[0]?.id;
}

async function revokeNominator(targetUid: string, client: Queryable = pool): Promise<number | null> {
  const { rowCount } = await client.query(
    `UPDATE users SET is_nominator = false WHERE id = $1 AND deleted_at IS NULL`,
    [targetUid]);
  return rowCount;
}

// The live user linked to a Discord id (just the role columns), or undefined
async function userRolesByDiscordId(discordId: string, client: Queryable = pool): Promise<DiscordUserRoles | undefined> {
  const { rows } = await client.query<DiscordUserRoles>(
    `SELECT id, username, is_admin, is_rank_manager, is_nominator
     FROM users WHERE discord_id = $1 AND deleted_at IS NULL LIMIT 1`, [discordId]);
  return rows[0];
}

// The live map's status with its row locked, or undefined
async function lockMapStatus(mapsetId: string, client: Queryable = pool): Promise<{ status: string } | undefined> {
  const { rows: [locked] } = await client.query<{ status: string }>(
    `SELECT status FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [mapsetId]);
  return locked;
}

// The rows tied to a mapset, other than its scores
async function deleteMapsetSideRows(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM nominations WHERE mapset_id = $1`, [mapsetId]);
  await client.query(`DELETE FROM favorites WHERE mapset_id = $1`, [mapsetId]);
  await client.query(`DELETE FROM first_places WHERE mapset_id = $1`, [mapsetId]);
  // Pinned scores just have a plain foreign key to the score
  await client.query(
    `DELETE FROM pinned_scores WHERE score_id IN (SELECT id FROM scores WHERE mapset_id = $1)`,
    [mapsetId]);
}

// Deletes a mapset's scores, returning each player's removed plays and total
async function deleteMapsetScores(mapsetId: string, client: Queryable = pool): Promise<{ user_id: string; plays: number; total: number }[]> {
  const { rows: removed } = await client.query<{ user_id: string; plays: number; total: number }>(
    `WITH gone AS (DELETE FROM scores WHERE mapset_id = $1 RETURNING user_id, score)
     SELECT user_id, count(*)::int AS plays, sum(score)::float8 AS total
     FROM gone GROUP BY user_id`, [mapsetId]);
  return removed;
}

// Takes removed plays off a player's counters and returns their total_pp
async function decrementPlayCounters(userId: string, plays: number, total: number, client: Queryable = pool): Promise<{ total_pp: number } | undefined> {
  const { rows: [t] } = await client.query<{ total_pp: number }>(
    `UPDATE player_stats SET play_count = GREATEST(play_count - $2, 0),
       total_score = GREATEST(total_score - $3, 0)
     WHERE user_id = $1
     RETURNING total_pp::float8 AS total_pp`, [userId, plays, total]);
  return t;
}

async function deleteDifficulties(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM difficulties WHERE mapset_id = $1`, [mapsetId]);
}

async function softDeleteMap(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `UPDATE maps SET deleted_at = now(), content_updated_at = now()
     WHERE mapset_id = $1`, [mapsetId]);
}

export {
  discordIdHolder,
  grantNominator, revokeNominator, userRolesByDiscordId,
  lockMapStatus, deleteMapsetSideRows, deleteMapsetScores,
  decrementPlayCounters, deleteDifficulties, softDeleteMap,
};
