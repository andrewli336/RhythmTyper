// The Postgres reads behind the multiplayer room routes (the rooms themselves live in RTDB)
import { pool, type Queryable } from "../db/pool";

async function playerGlobalRankRow(userId: string, client: Queryable = pool): Promise<{ global_rank: number | null } | null> {
  const { rows } = await client.query<{ global_rank: number | null }>(
    `SELECT global_rank FROM player_stats WHERE user_id = $1`, [userId]);
  return rows[0] || null;
}

export { playerGlobalRankRow };
