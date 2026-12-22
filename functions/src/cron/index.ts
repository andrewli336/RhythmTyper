// Scheduled jobs in the API process, each behind a pg advisory lock so two instances
// can't run one twice
import cron from "node-cron";
import { pool } from "../db/pool";
import { dailySnapshot, dailySnapshotCatchUp } from "./jobs/dailySnapshot";
import { hourlyOnline } from "./jobs/hourlyOnline";
import { autoRank } from "./jobs/autoRank";
import { trimGlobalChat } from "./jobs/trimGlobalChat";

// Never rejects, since an unhandled rejection exits Node
// A connection that fails to unlock is destroyed, so it never goes back to the pool holding the lock
async function withAdvisoryLock(name: string, fn: () => Promise<void>): Promise<void> {
  let client;
  try {
    client = await pool.connect();
  } catch (error) {
    console.error(error);
    return;
  }
  let broken: Error | undefined;
  try {
    const { rows } = await client.query<{ ok: boolean }>(
      `SELECT pg_try_advisory_lock(hashtext($1)) AS ok`, [`cron:${name}`]);
    if (!rows[0].ok) {
      console.log(`cron:${name} skipped (lock held elsewhere)`);
      return;
    }
    try {
      await fn();
    } catch (error) {
      console.error(error);
    }
    try {
      await client.query(`SELECT pg_advisory_unlock(hashtext($1))`, [`cron:${name}`]);
    } catch (error) {
      broken = error as Error;
      console.error(error);
    }
  } catch (error) {
    console.error(error);
  } finally {
    client.release(broken);
  }
}

const run = (name: string, fn: () => Promise<void>) => (): Promise<void> => withAdvisoryLock(name, fn);

function startCrons(): void {
  cron.schedule("5 0 * * *", run("dailySnapshot", dailySnapshot), { timezone: "UTC" });
  cron.schedule("0 * * * *", run("hourlyOnline", hourlyOnline), { timezone: "UTC" });
  cron.schedule("0 * * * *", run("autoRank", autoRank), { timezone: "UTC" });
  cron.schedule("20 * * * *", run("trimGlobalChat", trimGlobalChat), { timezone: "UTC" });
  // Retries a failed 00:05 snapshot every hour under the same lock
  // It runs at :35 so it can never run before the 00:05 job
  cron.schedule("35 * * * *", run("dailySnapshot", dailySnapshotCatchUp), { timezone: "UTC" });

  // Catch-up on boot: take the snapshot if today's row is missing, and auto-rank once
  void (async () => {
    try {
      await withAdvisoryLock("dailySnapshot", dailySnapshotCatchUp);
      await withAdvisoryLock("autoRank", autoRank);
    } catch (error) {
      console.error(error);
    }
  })();

  console.log("crons scheduled: dailySnapshot(00:05, retried :35) hourlyOnline autoRank trimGlobalChat(:20)");
}

export { startCrons };
