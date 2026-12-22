// The status writes the ranking routes make directly, each taking `client` for withTxn callers
import { pool, type Queryable } from "../db/pool";

async function markRanked(mapsetId: string, rankedBy: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `UPDATE maps SET status = 'ranked', ranked_at = now(), ranked_by = $2,
       content_updated_at = now()
     WHERE mapset_id = $1`, [mapsetId, rankedBy]);
}

async function deleteFirstPlaces(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM first_places WHERE mapset_id = $1`, [mapsetId]);
}

// Unranking clears both the ranked and qualified dates
// False if the map isn't ranked anymore
async function markUnrankedFromRanked(mapsetId: string, client: Queryable = pool): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE maps SET status = 'unranked', ranked_at = NULL, qualified_at = NULL,
       content_updated_at = now()
     WHERE mapset_id = $1 AND status = 'ranked'`, [mapsetId]);
  return !!rowCount;
}

// 0 if this nominator already nominated the map
async function insertNomination(nominatorId: string, mapsetId: string, client: Queryable = pool): Promise<number | null> {
  const ins = await client.query(
    `INSERT INTO nominations (id, mapset_id, nominator_id, nominated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT DO NOTHING`,
    [`${nominatorId}_${mapsetId}`, mapsetId, nominatorId]);
  return ins.rowCount;
}

async function incrementNominationCount(mapsetId: string, client: Queryable = pool): Promise<number> {
  return (await client.query<{ nomination_count: number }>(
    `UPDATE maps SET nomination_count = nomination_count + 1
     WHERE mapset_id = $1 RETURNING nomination_count`, [mapsetId]))
    .rows[0].nomination_count;
}

// False if the map isn't qualified anymore, say because auto-rank just ranked it
async function markDisqualified(mapsetId: string, client: Queryable = pool): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE maps SET status = 'unranked', qualified_at = NULL,
       content_updated_at = now()
     WHERE mapset_id = $1 AND status = 'qualified'`, [mapsetId]);
  return !!rowCount;
}

async function markLoved(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `UPDATE maps SET status = 'loved', ranked_at = NULL,
       content_updated_at = now()
     WHERE mapset_id = $1`, [mapsetId]);
}

async function markUnloved(mapsetId: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `UPDATE maps SET status = 'unranked', content_updated_at = now()
     WHERE mapset_id = $1`, [mapsetId]);
}

export {
  markRanked, deleteFirstPlaces, markUnrankedFromRanked, insertNomination,
  incrementNominationCount, markDisqualified, markLoved, markUnloved,
};
