// Deletes a player's account: their database rows in one transaction, then each outside step alone
// A failed step is named, so the admin can finish it by hand
// Refused while they hold a role, a live map or a nomination, which are other people's history
import type { PoolClient } from "pg";
import type { Database } from "firebase-admin/database";
import { withTxn } from "../db/txn";
import { httpError } from "../http/appError";
import { lockPlayerStats, rebuildFirstPlaces } from "../admin/recompute";
import type { BoardPair } from "../admin/firstPlaceRepair";
import { ALL_RANKS_SYNC } from "../db/playerTotals";
import { pool } from "../db/pool";
import * as r2 from "../storage/r2";
import * as firebase from "../firebaseAdmin";
import { MESSAGES_PATH } from "../chat/globalChat";

// What a step after the commit reports: its result, or why it failed
type StepResult<T> = T | { error: unknown };

async function deleteUserRows(userId: string, confirmUsername: string, c: PoolClient) {
  const { rows: [user] } = await c.query<{ username: string; is_admin: boolean; is_nominator: boolean; is_rank_manager: boolean }>(
    `SELECT username, is_admin, is_nominator, is_rank_manager
       FROM users WHERE id = $1 FOR UPDATE`, [userId]);
  if (!user) throw httpError(404, "User not found");
  // The admin has to name whose account it is, so a wrong pasted uid is caught
  if (confirmUsername !== user.username) {
    throw httpError(400, `confirmUsername must be their exact username (${user.username})`);
  }
  if (user.is_admin || user.is_nominator || user.is_rank_manager) {
    throw httpError(409, "They hold a role: revoke it first");
  }
  const { rows: [held] } = await c.query<{ maps: number; nominations: number }>(
    `SELECT (SELECT count(*) FROM maps WHERE mapper_id = $1 AND deleted_at IS NULL)::int AS maps,
            (SELECT count(*) FROM nominations WHERE nominator_id = $1)::int AS nominations`, [userId]);
  if (held.maps) throw httpError(409, `They have ${held.maps} live map(s): delete them first`);
  if (held.nominations) throw httpError(409, `They have ${held.nominations} nomination(s) on record`);

  // Their stats row first, the same order a submit locks things in
  await lockPlayerStats([userId], c);

  const replayIds = (await c.query<{ replay_id: string }>(
    `SELECT replay_id FROM scores WHERE user_id = $1 AND replay_id IS NOT NULL`, [userId]))
    .rows.map((r) => r.replay_id);
  const firstPlacePairs = (await c.query<{ mapset_id: string; difficulty_name: string }>(
    `SELECT mapset_id, difficulty_name FROM first_places WHERE user_id = $1`, [userId]))
    .rows.map((r): BoardPair => [r.mapset_id, r.difficulty_name]);

  const counts: Record<string, number> = {};
  const run = async (key: string | null, sql: string): Promise<void> => {
    const { rowCount } = await c.query(sql, [userId]);
    if (key) counts[key] = (counts[key] || 0) + rowCount!;
  };

  // Social: take their likes and favourites off the counters they added to
  await c.query(
    `UPDATE comments c SET like_count = GREATEST(c.like_count - 1, 0)
       FROM comment_likes l
      WHERE l.comment_id = c.id AND l.user_id = $1 AND c.user_id <> $1`, [userId]);
  await run("commentLikes", `DELETE FROM comment_likes WHERE user_id = $1`);
  await run(null, `DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM comments WHERE user_id = $1)`);
  await run(null, `UPDATE comments SET parent_id = NULL
                    WHERE parent_id IN (SELECT id FROM comments WHERE user_id = $1)`);
  await run("comments", `DELETE FROM comments WHERE user_id = $1`);
  await c.query(
    `UPDATE maps m SET favorite_count = GREATEST(m.favorite_count - 1, 0)
       FROM favorites f WHERE f.mapset_id = m.mapset_id AND f.user_id = $1`, [userId]);
  await run("favorites", `DELETE FROM favorites WHERE user_id = $1`);
  await run("follows", `DELETE FROM follows WHERE follower_id = $1 OR followed_id = $1`);

  // Attempts go before scores, or attempts.score_id would just be nulled
  await run("pins", `DELETE FROM pinned_scores WHERE user_id = $1`);
  await run("attempts", `DELETE FROM attempts WHERE user_id = $1`);
  await run("scores", `DELETE FROM scores WHERE user_id = $1`);
  await run("firstPlaces", `DELETE FROM first_places WHERE user_id = $1`);

  await run("rankHistory", `DELETE FROM rank_history WHERE user_id = $1`);
  await run("snapshotEntries", `DELETE FROM leaderboard_snapshot_entries WHERE user_id = $1`);
  await run(null, `UPDATE leaderboard_snapshot_days SET top_player = NULL
                    WHERE top_player->>'userId' = $1`);
  await run(null, `DELETE FROM username_history WHERE user_id = $1`);
  await run(null, `DELETE FROM player_stats WHERE user_id = $1`);
  // Maps that were already deleted still have them as the mapper
  await run(null, `UPDATE maps SET mapper_id = NULL WHERE mapper_id = $1`);
  await run(null, `DELETE FROM users WHERE id = $1`);

  return { username: user.username, counts, replayIds, firstPlacePairs };
}

// The global chat only keeps a week of messages, so scanning it is cheap
async function deleteChatMessages(db: Database, userId: string): Promise<number> {
  const snap = await db.ref(MESSAGES_PATH).once("value");
  const updates: Record<string, null> = {};
  snap.forEach((child) => {
    if (child.val()?.uid === userId) updates[child.key!] = null;
  });
  const n = Object.keys(updates).length;
  if (n) await db.ref(MESSAGES_PATH).update(updates);
  return n;
}

// Runs one step after the commit, giving its result, { error } or "skipped" if it isn't set up
async function step<T>(fn: () => Promise<T>): Promise<StepResult<T>> {
  try {
    return await fn();
  } catch (error) {
    console.error(error);
    return { error: (error as { code?: unknown }).code || (error as Error).message };
  }
}

// Resolves to { userId, username, deleted: {counts}, followUp: {per step} }
async function deleteUser(userId: unknown, confirmUsername: unknown) {
  if (!userId || typeof confirmUsername !== "string") {
    throw httpError(400, "userId and confirmUsername required");
  }
  const { username, counts, replayIds, firstPlacePairs } =
    await withTxn((c) => deleteUserRows(userId as string, confirmUsername, c));

  const db = firebase.rtdb();
  const auth = firebase.authAdmin();
  const followUp = {
    firstPlaces: await step(async () =>
      (firstPlacePairs.length ? (await rebuildFirstPlaces(firstPlacePairs)).created : 0)),
    ranks: await step(async () => { await pool.query(ALL_RANKS_SYNC); return "synced"; }),
    replays: await step(async () => (r2.s3
      ? r2.deleteKeys(replayIds.map((id) => `replays/${id}.json.gz`)) : "skipped")),
    presence: await step(async () => {
      if (!db) return "skipped";
      await db.ref(`presence/${userId as string}`).remove();
      return "removed";
    }),
    chatMessages: await step(async () => (db ? deleteChatMessages(db, userId as string) : "skipped")),
    authAccount: await step(async () => {
      if (!auth) return "skipped";
      try {
        await auth.deleteUser(userId as string);
      } catch (error) {
        if ((error as { code?: string }).code === "auth/user-not-found") return "already gone";
        throw error;
      }
      return "deleted";
    }),
  };

  return { userId, username, deleted: counts, followUp };
}

export { deleteUser };
