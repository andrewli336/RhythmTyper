// Map status changes, and the score flips and player recomputes they cause
import type { PoolClient } from "pg";
import { pool, type Queryable } from "../db/pool";
import { SITE_URL } from "../config";
import { withTxn } from "../db/txn";
import { prependActivity } from "../db/activity";
import { eraFilterJoined } from "../db/boardScope";
import { recomputeRankedAggregates, rebuildFirstPlaces, lockMapsetPlayers } from "../admin/recompute";
import type { BoardPair } from "../admin/firstPlaceRepair";
import { sendRankNotification, sendQualifyNotification } from "./discordWebhook";

interface RankedRemoval {
  scoresUpdated: number;
  usersUpdated: number;
}

// Unranks a mapset's scores and recomputes those players
// Given a client, it runs inside the caller's transaction
// A caller that writes the map row first must lock the players itself
async function removeRankedStatus(mapsetId: string, client: PoolClient | null = null): Promise<RankedRemoval> {
  if (!client) return withTxn((c) => removeRankedStatus(mapsetId, c));
  await lockMapsetPlayers(mapsetId, client, { rankedOnly: true });
  const flipped = await client.query<{ n: number; user_ids: string[] }>(
    `WITH flipped AS (
       UPDATE scores SET is_ranked = false
       WHERE mapset_id = $1 AND is_ranked
       RETURNING user_id)
     SELECT count(*)::int AS n, COALESCE(array_agg(DISTINCT user_id), '{}') AS user_ids
     FROM flipped`, [mapsetId]);
  const { n: scoresUpdated, user_ids: userIds } = flipped.rows[0];

  await client.query(`DELETE FROM first_places WHERE mapset_id = $1`, [mapsetId]);
  await recomputeRankedAggregates(userIds, client);
  return { scoresUpdated, usersUpdated: userIds.length };
}

async function clearNominations(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM nominations WHERE mapset_id = $1`, [mapsetId]);
  await client.query(
    `UPDATE maps SET nomination_count = 0 WHERE mapset_id = $1`, [mapsetId]);
}

// The map row plus its difficulties and nominations, in the shapes discordWebhook expects
async function loadWebhookData(mapsetId: string) {
  const map = (await pool.query<{ mapset_id: string; song_name: string; artist_name: string; mapper_id: string | null; mapper: string }>(
    `SELECT m.mapset_id, m.song_name, m.artist_name, m.mapper_id,
            COALESCE(u.username, m.mapper_name, 'Unknown') AS mapper
     FROM maps m LEFT JOIN users u ON u.id = m.mapper_id
     WHERE m.mapset_id = $1`, [mapsetId])).rows[0];
  if (!map) return null;
  const diffs = (await pool.query<{ name: string; star_rating: number | null; overall_difficulty: number | null; length_seconds: number | null }>(
    `SELECT name, star_rating, overall_difficulty, length_seconds
     FROM difficulties WHERE mapset_id = $1 ORDER BY star_rating ASC NULLS LAST`,
    [mapsetId])).rows;
  const noms = (await pool.query<{ nominator_id: string; nominator_username: string }>(
    `SELECT n.nominator_id, COALESCE(u.username, 'Unknown') AS nominator_username
     FROM nominations n LEFT JOIN users u ON u.id = n.nominator_id
     WHERE n.mapset_id = $1 ORDER BY n.nominated_at ASC`, [mapsetId])).rows;
  return {
    mapper: map.mapper,
    mapData: {
      songName: map.song_name,
      artistName: map.artist_name,
      mapper: map.mapper,
      difficulties: diffs.map((d) => ({
        name: d.name, starRating: d.star_rating, overallDifficulty: d.overall_difficulty,
        length: d.length_seconds
      })),
    },
    nominations: noms.map((r) => ({
      nominatorId: r.nominator_id, nominatorUsername: r.nominator_username })),
    mapperId: map.mapper_id,
    songName: map.song_name,
    artistName: map.artist_name,
  };
}

async function rankedCount(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM maps WHERE status = 'ranked' AND deleted_at IS NULL`);
  return rows[0].n;
}

// The mapper's activity entry and the Discord post for a newly ranked map
async function postRanked(mapsetId: string): Promise<void> {
  const data = await loadWebhookData(mapsetId);
  if (data && data.mapperId) {
    await prependActivity(data.mapperId, {
      type: "map_ranked",
      mapId: mapsetId,
      mapTitle: data.songName || "Unknown Song",
      mapArtist: data.artistName || "Unknown Artist",
      mapper: data.mapper,
    });
  }
  if (data) {
    await sendRankNotification(
      process.env.DISCORD_WEBHOOK_URL,
      `${SITE_URL}/map/${mapsetId}`,
      await rankedCount(), data.mapper, data.nominations, data.mapData,
    );
  }
}

// Announcements still running, so the tests can let them finish before emptying the tables
const pendingAnnouncements = new Set<Promise<void>>();

// Runs on its own and never rejects, since it comes after the rank is saved and shouldn't fail it
function announceRanked(mapsetId: string): void {
  const run: Promise<void> = postRanked(mapsetId)
    .catch((error: unknown) => console.error(error))
    .finally(() => pendingAnnouncements.delete(run));
  pendingAnnouncements.add(run);
}

async function drainAnnouncements(): Promise<void> {
  while (pendingAnnouncements.size) await Promise.all([...pendingAnnouncements]);
}

// Commits the status change with the first_places delete so no #1 slips in
// between, and returns false if the map isn't qualified anymore
async function rankQualifiedMap(mapsetId: string, rankedBy: string): Promise<boolean> {
  const ranked = await withTxn(async (c) => {
    const { rowCount } = await c.query(
      `UPDATE maps SET status = 'ranked', ranked_at = now(), ranked_by = $2,
         content_updated_at = now()
       WHERE mapset_id = $1 AND status = 'qualified' AND NOT multiple_media
         AND deleted_at IS NULL`,
      [mapsetId, rankedBy]);
    if (!rowCount) return false;
    await c.query(`DELETE FROM first_places WHERE mapset_id = $1`, [mapsetId]);
    return true;
  });
  if (!ranked) return false;
  announceRanked(mapsetId);
  return true;
}

// Qualifies a map and clears its #1s, since qualified maps don't keep first places
// A ranked map's scores are unranked so they stop giving pp
async function qualifyMap(mapsetId: string, qualifiedBy: string, client: PoolClient | null = null): Promise<RankedRemoval> {
  if (!client) return withTxn((c) => qualifyMap(mapsetId, qualifiedBy, c));
  await lockMapsetPlayers(mapsetId, client, { rankedOnly: true });
  const prev = (await client.query<{ status: string }>(
    `SELECT status FROM maps WHERE mapset_id = $1 FOR UPDATE`, [mapsetId])).rows[0];
  let result = { scoresUpdated: 0, usersUpdated: 0 };
  if (prev && prev.status === "ranked") {
    result = await removeRankedStatus(mapsetId, client);
  }
  await client.query(
    `UPDATE maps SET status = 'qualified', qualified_at = now(),
       qualified_by = $2, ranked_at = NULL, content_updated_at = now()
     WHERE mapset_id = $1`, [mapsetId, qualifiedBy]);
  await client.query(`DELETE FROM first_places WHERE mapset_id = $1`, [mapsetId]);
  return result;
}

// Never throws, because it runs after the qualify is saved and shouldn't fail the request
async function sendQualifiedNotifications(mapsetId: string): Promise<void> {
  try {
    const data = await loadWebhookData(mapsetId);
    if (!data) return;
    if (data.mapperId) {
      await prependActivity(data.mapperId, {
        type: "map_qualified",
        mapId: mapsetId,
        mapTitle: data.songName || "Unknown Song",
        mapArtist: data.artistName || "Unknown Artist",
        mapper: data.mapper,
      });
    }
    void sendQualifyNotification(
      process.env.DISCORD_WEBHOOK_URL_QUALIFIED,
      `${SITE_URL}/map/${mapsetId}`,
      data.mapper, data.nominations, data.mapData,
    );
  } catch (error) {
    console.error(error);
  }
}

// A soft ban: reads skip banned players, so only their #1s need passing on by hand
async function softBanUser(targetUserId: string, callerUid: string, banned: boolean) {
  const target = (await pool.query<{ id: string; username: string; banned: boolean }>(
    `SELECT id, username, banned FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [targetUserId])).rows[0];
  if (!target) return null;

  const pairs = banned
    ? (await pool.query<{ mapset_id: string; difficulty_name: string }>(
        `SELECT mapset_id, difficulty_name FROM first_places WHERE user_id = $1`,
        [targetUserId])).rows
    : (await pool.query<{ mapset_id: string; difficulty_name: string }>(
        `SELECT DISTINCT s.mapset_id, s.difficulty_name
         FROM scores s JOIN maps m ON m.mapset_id = s.mapset_id
         WHERE s.user_id = $1 AND m.status IN ('ranked','loved')
           -- Only where the unbanned player has a score from the current status
           -- An older score isn't on the board anymore, so it can't take back #1
           AND ${eraFilterJoined()}`,
        [targetUserId])).rows;

  await pool.query(
    `UPDATE users SET banned = $2, banned_at = CASE WHEN $2 THEN now() ELSE banned_at END,
       banned_by = CASE WHEN $2 THEN $3 ELSE banned_by END
     WHERE id = $1`, [targetUserId, banned, callerUid]);

  const fp = await rebuildFirstPlaces(pairs.map((p): BoardPair => [p.mapset_id, p.difficulty_name]));

  const scores = (await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM scores WHERE user_id = $1`, [targetUserId])).rows[0].n;
  return {
    userId: targetUserId,
    username: target.username,
    softBan: true,
    banned,
    scoresRetained: scores,
    firstPlacesReassigned: fp.pairs,
  };
}

export {
  removeRankedStatus, clearNominations, rankQualifiedMap, announceRanked, drainAnnouncements,
  qualifyMap, sendQualifiedNotifications,
  softBanUser,
};
