// One statement, so two at the same time can't lose each other's entries
import { pool } from "./pool";

// One entry in player_stats.recent_activity: a kind plus its own fields
export interface Activity {
  type: string;
  timestamp?: string;
  [field: string]: unknown;
}

// A null user (a map with no mapper account) doesn't update any row
async function prependActivity(userId: string | null, activity: Activity): Promise<void> {
  try {
    await pool.query(
      `UPDATE player_stats SET recent_activity = (
         SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb)
         FROM jsonb_array_elements($1::jsonb || recent_activity)
              WITH ORDINALITY t(elem, ord)
         WHERE ord <= 50
       ) WHERE user_id = $2`,
      [JSON.stringify([{ ...activity, timestamp: activity.timestamp || new Date().toISOString() }]),
        userId]);
  } catch (error) {
    console.error(error);
  }
}

export { prependActivity };
