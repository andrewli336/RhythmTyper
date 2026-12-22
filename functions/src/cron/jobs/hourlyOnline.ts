// Hourly: records the online count, then deletes presence entries clients left behind
import type { Database } from "firebase-admin/database";
import { pool } from "../../db/pool";
import { rtdb } from "../../firebaseAdmin";
import {
  freshPresenceEntries, abandonedPresenceUids, isAbandonedPresence,
} from "../../../../shared/presence";

// Each delete checks the entry again in a transaction, so a player who comes back keeps theirs
async function prunePresence(db: Pick<Database, "ref">, presence: unknown, now: number): Promise<number> {
  const uids = abandonedPresenceUids(presence, now);
  let removed = 0;
  for (const uid of uids) {
    const result = await db.ref(`presence/${uid}`).transaction((current) =>
      isAbandonedPresence(current, Date.now()) ? null : undefined);
    if (result.committed) removed++;
  }
  return removed;
}

async function hourlyOnline(): Promise<void> {
  const db = rtdb();
  if (!db) {
    console.log("cron:hourlyOnline skipped (no Firebase credentials)");
    return;
  }
  const now = Date.now();

  // The same rule for out-of-date entries as the TopBar uses
  let onlineCount = 0;
  let presence: unknown;
  try {
    presence = (await db.ref("presence").get()).val();
    onlineCount = freshPresenceEntries(presence, now).length;
  } catch (error) {
    console.error(error);
    return;
  }

  await pool.query(
    `INSERT INTO online_stats (at, online_count) VALUES (now(), $1)`, [onlineCount]);
  await pool.query(
    `DELETE FROM online_stats WHERE at < now() - interval '90 days'`);
  console.log(`cron:hourlyOnline recorded ${onlineCount}`);

  try {
    const removed = await prunePresence(db, presence, now);
    if (removed) console.log(`cron:hourlyOnline pruned ${removed} abandoned presence entries`);
  } catch (error) {
    console.error(error);
  }
}

export { hourlyOnline };
