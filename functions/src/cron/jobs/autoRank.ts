// Hourly: rank qualified maps whose 4-day wait is over
// The UPDATE checks the status again, so two runs can't both rank a map
import { pool } from "../../db/pool";
import { rankQualifiedMap } from "../../ranking/ranking";

export async function autoRank(): Promise<void> {
  const { rows } = await pool.query<{ mapset_id: string }>(
    `SELECT mapset_id FROM maps
     WHERE status = 'qualified' AND qualified_at <= now() - interval '4 days'
       AND deleted_at IS NULL`);
  for (const r of rows) {
    try {
      const ranked = await rankQualifiedMap(r.mapset_id, "system");
      if (ranked) console.log(`cron:autoRank ranked ${r.mapset_id}`);
    } catch (error) {
      console.error(error);
    }
  }
}
