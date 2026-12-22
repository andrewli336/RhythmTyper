// Daily job: rank history, stored ranks and the leaderboard snapshot
// A rank_history row is dated by the day it measures, which is yesterday
// The snapshot tables keep the date of the run, which the catch-up checks
import { pool } from "../../db/pool";
import { withTxn } from "../../db/txn";
import { STORED_RANKS } from "../../db/playerTotals";

// global_rank uses ROW_NUMBER, not RANK, because the snapshot tables' primary key is
// (date, rank), so ranks must be unique
const ALL_RANKS = `
  SELECT sr.user_id, u.username, u.country,
         ps.total_pp, ps.total_playtime,
         sr.global_rank AS shared_rank,
         sr.country_rank AS shared_country_rank,
         ROW_NUMBER() OVER (ORDER BY ps.total_pp DESC, ps.user_id) AS global_rank,
         ROW_NUMBER() OVER (PARTITION BY u.country ORDER BY ps.total_pp DESC, ps.user_id) AS country_rank
  FROM (${STORED_RANKS}) sr
  JOIN player_stats ps ON ps.user_id = sr.user_id
  JOIN users u ON u.id = sr.user_id
`;

// One transaction, so every write sees the same ranks and they all land together
// The catch-up checks the days row, and running this more than once is safe
async function dailySnapshot(): Promise<void> {
  const started = Date.now();

  await withTxn(async (client) => {
    await client.query(
      `CREATE TEMP TABLE snapshot_ranks ON COMMIT DROP AS ${ALL_RANKS}`);

    await client.query(
      `INSERT INTO rank_history (user_id, date, rank, pp)
       SELECT user_id, current_date - 1, shared_rank, total_pp FROM snapshot_ranks
       ON CONFLICT (user_id, date) DO UPDATE
         SET rank = EXCLUDED.rank, pp = EXCLUDED.pp`);

    await client.query(
      `UPDATE player_stats ps
       SET global_rank = r.shared_rank, country_rank = r.shared_country_rank
       FROM snapshot_ranks r WHERE r.user_id = ps.user_id`);

    // The day's stats cover every unbanned player, not only the top 500 kept below
    await client.query(
      `INSERT INTO leaderboard_snapshot_days
         (date, total_players, average_pp, countries_represented, top_player)
       SELECT current_date, count(*), avg(total_pp), count(DISTINCT country),
              (SELECT to_jsonb(t) FROM (
                 SELECT user_id AS "userId", username, total_pp AS "totalPP"
                 FROM snapshot_ranks WHERE global_rank = 1) t)
       FROM snapshot_ranks
       ON CONFLICT (date) DO NOTHING`);

    await client.query(
      `INSERT INTO leaderboard_snapshot_entries
         (date, rank, user_id, username, country, total_pp, total_playtime)
       SELECT current_date, global_rank, user_id, username, country,
              total_pp, total_playtime
       FROM snapshot_ranks WHERE global_rank <= 500
       ON CONFLICT DO NOTHING`);
  });

  console.log(`cron:dailySnapshot done in ${Date.now() - started}ms`);
}

// Retries a failed run and catches up on boot
async function dailySnapshotCatchUp(): Promise<void> {
  const { rows } = await pool.query(
    `SELECT 1 FROM leaderboard_snapshot_days WHERE date = current_date`);
  if (!rows.length) await dailySnapshot();
}

export { dailySnapshot, dailySnapshotCatchUp };
