// A ranked or loved map's timing correction, where a positive value moves notes later
// Clients get it through the status sync, so setting it bumps content_updated_at
import { withTxn } from "../db/txn";

const ONLINE_OFFSET_STATUSES: ReadonlySet<string> = new Set(["ranked", "loved"]);
const ONLINE_OFFSET_LIMIT_MS = 500;

const canSetOnlineOffset = (actor: { is_admin?: boolean; is_rank_manager?: boolean } | null | undefined): boolean => Boolean(actor && (actor.is_admin || actor.is_rank_manager));

// A map that leaves ranked or loved keeps its value, unapplied, until it's ranked again
const onlineOffsetOf = (row: { status: string; online_offset_ms?: number | null }): number =>
  (ONLINE_OFFSET_STATUSES.has(row.status) ? row.online_offset_ms || 0 : 0);

function validateOnlineOffset(offsetMs: unknown): string | null {
  if (!Number.isInteger(offsetMs)) return "Offset must be a whole number of milliseconds";
  if (Math.abs(offsetMs as number) > ONLINE_OFFSET_LIMIT_MS) {
    return `Offset must be between -${ONLINE_OFFSET_LIMIT_MS} and ${ONLINE_OFFSET_LIMIT_MS} ms`;
  }
  return null;
}

// Throws on a bad value or map, so HTTP callers check first to answer with a proper 4xx
interface OnlineOffsetChange {
  offsetMs: number;
  previousMs: number;
  changed: boolean;
}

async function setOnlineOffset(mapsetId: string, offsetMs: number, { setBy, source }: { setBy: string; source: string }): Promise<OnlineOffsetChange> {
  const invalid = validateOnlineOffset(offsetMs);
  if (invalid) throw new Error(invalid);
  return withTxn(async (c) => {
    const { rows } = await c.query<{ status: string; online_offset_ms: number }>(
      `SELECT status, online_offset_ms FROM maps
       WHERE mapset_id = $1 AND deleted_at IS NULL FOR UPDATE`, [mapsetId]);
    if (!rows[0]) throw new Error(`Map ${mapsetId} not found`);
    if (!ONLINE_OFFSET_STATUSES.has(rows[0].status)) {
      throw new Error(`Map ${mapsetId} is ${rows[0].status}, not ranked or loved`);
    }
    const previousMs = rows[0].online_offset_ms;
    if (previousMs === offsetMs) return { offsetMs, previousMs, changed: false };

    await c.query(
      `UPDATE maps SET online_offset_ms = $2, content_updated_at = now()
       WHERE mapset_id = $1`, [mapsetId, offsetMs]);
    await c.query(
      `INSERT INTO online_offset_history (mapset_id, offset_ms, previous_ms, set_by, source)
       VALUES ($1, $2, $3, $4, $5)`, [mapsetId, offsetMs, previousMs, setBy, source]);
    return { offsetMs, previousMs, changed: true };
  });
}

export {
  ONLINE_OFFSET_STATUSES,
  canSetOnlineOffset, onlineOffsetOf, validateOnlineOffset, setOnlineOffset,
};
