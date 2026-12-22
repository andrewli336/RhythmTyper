// Which scores are on a board: only those from the map's current status
// Ranked boards check is_ranked, but qualified and loved scores are never ranked,
// so those boards check played_at >= status_since instead
// mapInfo, submitScore and recompute all use this so they can't disagree
import { pool, type Queryable } from "./pool";
import { hasLeaderboard, type MapStatus } from "../../../shared/mapStatus";

export interface BoardScope {
  status: MapStatus | "not_found";
  hasBoard: boolean;
  rankedOnly: boolean;
  statusSince: Date | null;
}

// A SQL fragment and the binds it needs, built together
export interface SqlScope {
  sql: string;
  params: unknown[];
}

async function loadBoardScope(mapsetId: string, client: Queryable = pool): Promise<BoardScope> {
  const { rows } = await client.query<{ status: MapStatus; status_since: Date | null }>(
    `SELECT status, status_since FROM maps
     WHERE mapset_id = $1 AND deleted_at IS NULL`, [mapsetId]);
  const r = rows[0];
  if (!r) {
    return { status: "not_found", hasBoard: false, rankedOnly: false, statusSince: null };
  }
  return {
    status: r.status,
    hasBoard: hasLeaderboard(r.status),
    rankedOnly: r.status === "ranked",
    statusSince: r.status_since,
  };
}

// The SQL and its binds are built together so they can't drift apart
// The placeholder number comes from baseParams.length
function eraScope(rankedOnly: boolean, baseParams: unknown[], statusSince: Date | null, alias = ""): SqlScope {
  if (rankedOnly) return { sql: `${alias}is_ranked`, params: baseParams };
  return {
    sql: `${alias}played_at >= $${baseParams.length + 1} AND NOT ${alias}unranked`,
    params: [...baseParams, statusSince],
  };
}

// The same rule for queries that JOIN maps, with no binds so it fits any query
const eraFilterJoined = (scoreAlias = "s.", mapAlias = "m."): string =>
  `(CASE WHEN ${mapAlias}status = 'ranked'
         THEN ${scoreAlias}is_ranked
         ELSE ${scoreAlias}played_at >= ${mapAlias}status_since
              AND NOT ${scoreAlias}unranked END)`;

export { loadBoardScope, eraScope, eraFilterJoined };
