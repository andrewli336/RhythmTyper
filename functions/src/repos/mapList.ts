// Lists of maps: browsing (search, filters, keyset paging), the maps a player
// nominated or mapped, the status sync, and the download lookup
import { pool, type Queryable } from "../db/pool";
import type { QueryResult } from "pg";
import { BOARD_STATUSES, STATUS_CHANGES_LIMIT } from "../../../shared/mapStatus";
import { eraFilterJoined } from "../db/boardScope";
import { MAP_SELECT, type MapSelectRow } from "./maps";

interface BrowseOptions {
  sortBy?: unknown;
  status?: unknown;
  mapperId?: unknown;
  favoritesOf?: unknown;
  recommendedRange?: { min: number; max: number } | null;
  unplayedBy?: unknown;
  keys?: unknown;
  showExplicit?: unknown;
  language?: unknown;
  search?: unknown;
  cursor?: unknown;
  numLimit: number;
}

// The mapper's name comes from the users join, so a rename needs no reindexing
const SEARCHABLE = `concat_ws(' ', m.song_name, m.artist_name, m.tags,
  COALESCE(u.username, m.mapper_name),
  (SELECT string_agg(d.name, ' ') FROM difficulties d WHERE d.mapset_id = m.mapset_id))`;

// When a map got each status
// There's no loved_at column, see lovedDate in serializeMapRow
const STATUS_DATE_COLUMNS: Record<string, string> = { ranked: "ranked_at", qualified: "qualified_at", loved: "status_since" };
// Per map, for the leaderboard view, which mixes all three
const STATUS_DATE_SQL = `CASE m.status ${Object.entries(STATUS_DATE_COLUMNS)
  .map(([st, col]) => `WHEN '${st}' THEN m.${col}`).join(" ")} END`;

// Maps each sortBy name to its database column
// The names are part of the public API, so don't rename them
const SORT_COLUMNS: Record<string, string> = {
  relevance: "uploaded_at",
  uploaded: "uploaded_at",
  uploadedAt: "uploaded_at",
  rankedDate: "ranked_at",
  qualifiedDate: "qualified_at",
  // There's no loved_at column, so use status_since, which is when the map became loved
  lovedDate: "status_since",
  plays: "play_count",
  playCount: "play_count",
  favorites: "favorite_count",
  favoriteCount: "favorite_count",
};

const KEY_COUNTS = [30, 31, 40, 41];

// One live map as a list of MAP_SELECT rows (empty if it doesn't exist)
async function mapRowsById(mapsetId: string, client: Queryable = pool): Promise<MapSelectRow[]> {
  const { rows } = await client.query<MapSelectRow>(
    `${MAP_SELECT} WHERE m.mapset_id = $1 AND m.deleted_at IS NULL`, [mapsetId]);
  return rows;
}

// Fetches one extra row to tell the caller there's more
// numLimit must be an integer, because it goes straight into the SQL
async function browseMaps({
  sortBy, status, mapperId, favoritesOf, recommendedRange, unplayedBy, keys,
  showExplicit, language, search, cursor, numLimit,
}: BrowseOptions, client: Queryable = pool): Promise<MapSelectRow[]> {
  // A status view sorts by when each map got that status
  // The leaderboard view mixes statuses, so it sorts by when each map got its own
  let sortCol = (Object.hasOwn(SORT_COLUMNS, sortBy as PropertyKey) && SORT_COLUMNS[sortBy as string]) || "uploaded_at";
  const byDate = sortBy === "uploaded" || sortBy === "relevance";
  if (byDate && Object.hasOwn(STATUS_DATE_COLUMNS, status as PropertyKey)) sortCol = STATUS_DATE_COLUMNS[status as string];
  const sortSql = byDate && status === "leaderboard" ? STATUS_DATE_SQL : `m.${sortCol}`;

  const where = ["m.deleted_at IS NULL"];
  const params: unknown[] = [];
  const p = (v: unknown): string => { params.push(v); return `$${params.length}`; };

  if (status === "nominated") {
    where.push(`m.status = 'unranked'`, `m.nomination_count > 0`);
  } else if (status === "leaderboard") {
    where.push(`m.status = ANY(${p(BOARD_STATUSES)})`);
  } else if (status !== "all") {
    where.push(`m.status = ${p(status)}`);
  }
  if (mapperId) where.push(`m.mapper_id = ${p(mapperId)}`);
  if (favoritesOf) {
    where.push(`EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = ${p(favoritesOf)} AND f.mapset_id = m.mapset_id)`);
  }
  if (recommendedRange) {
    where.push(`EXISTS (SELECT 1 FROM difficulties d WHERE d.mapset_id = m.mapset_id
        AND d.star_rating BETWEEN ${p(recommendedRange.min)} AND ${p(recommendedRange.max)})`);
  }
  if (unplayedBy) {
    // Only a play from the current status counts, so a newly ranked map starts unplayed
    where.push(`EXISTS (SELECT 1 FROM difficulties d WHERE d.mapset_id = m.mapset_id
        AND NOT EXISTS (SELECT 1 FROM scores s
          WHERE s.user_id = ${p(unplayedBy)} AND s.mapset_id = d.mapset_id AND s.difficulty_name = d.name
            AND (m.status <> ALL(${p(BOARD_STATUSES)}) OR ${eraFilterJoined()})))`);
  }
  // A mapset that has at least one difficulty in that key mode (30/31/40/41)
  if (KEY_COUNTS.includes(Number(keys))) {
    where.push(`EXISTS (SELECT 1 FROM difficulties d WHERE d.mapset_id = m.mapset_id
        AND d.key_count = ${p(Number(keys))})`);
  }
  if (showExplicit === "false") where.push(`m.explicit = false`);
  if (language && language !== "all") where.push(`m.language = ${p(language)}`);
  for (const term of String(search || "").split(/[\s,]+/).filter(Boolean).slice(0, 8)) {
    where.push(`${SEARCHABLE} ILIKE ${p(`%${term.replace(/[\\%_]/g, "\\$&")}%`)}`);
  }

  // Keyset pagination: the cursor is the last mapsetId
  // The cursor's row is compared on every column the order uses
  const sortExpr = `COALESCE(${sortSql}, to_timestamp(0))`;
  const isTimeCol = ["uploaded_at", "ranked_at", "qualified_at", "status_since"].includes(sortCol);
  const cursorSortExpr = isTimeCol ? sortExpr : `COALESCE(${sortSql}, 0)`;
  const orderCols = status === "nominated"
    ? ["m.nomination_count", cursorSortExpr, "m.mapset_id"]
    : [cursorSortExpr, "m.mapset_id"];
  if (cursor) {
    where.push(`(${orderCols.join(", ")}) < (
        SELECT ${orderCols.map((col) => col.replace(/\bm\./g, "c.")).join(", ")}
        FROM maps c WHERE c.mapset_id = ${p(cursor)})`);
  }
  const orderBy = orderCols.map((col) => `${col} DESC`).join(", ");

  const { rows } = await client.query<MapSelectRow>(
    `${MAP_SELECT} WHERE ${where.join(" AND ")} ORDER BY ${orderBy} LIMIT ${numLimit + 1}`,
    params);
  return rows;
}

// The live maps a player nominated, newest nomination first, each one with nominated_at
async function nominatedMapRows(userId: string, client: Queryable = pool): Promise<(MapSelectRow & { nominated_at: Date })[]> {
  const { rows } = await client.query<MapSelectRow & { nominated_at: Date }>(
    `SELECT m.*, n.nominated_at
       FROM nominations n
       JOIN LATERAL (
         ${MAP_SELECT}
         WHERE m.mapset_id = n.mapset_id AND m.deleted_at IS NULL
       ) m ON true
       WHERE n.nominator_id = $1
       ORDER BY n.nominated_at DESC`, [userId]);
  return rows;
}

// A mapper's live maps, newest upload first (up to 1000)
async function mapperMapRows(userId: string, client: Queryable = pool): Promise<MapSelectRow[]> {
  const { rows } = await client.query<MapSelectRow>(
    `${MAP_SELECT}
       WHERE m.mapper_id = $1 AND m.deleted_at IS NULL
       ORDER BY m.uploaded_at DESC LIMIT 1000`, [userId]);
  return rows;
}

// A live map's rtm_url row, or null if there isn't one
async function mapRtmUrl(mapsetId: string, client: Queryable = pool): Promise<{ rtm_url: string | null } | null> {
  const { rows } = await client.query<{ rtm_url: string | null }>(
    `SELECT rtm_url FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL`,
    [mapsetId]);
  return rows[0] || null;
}

function incrementDownloadCount(mapsetId: string, client: Queryable = pool): Promise<QueryResult> {
  return client.query(
    `UPDATE maps SET download_count = download_count + 1 WHERE mapset_id = $1`,
    [mapsetId]);
}

// Which of these ids are live maps
async function mapRowsByIds(mapsetIds: string[], client: Queryable = pool): Promise<MapSelectRow[]> {
  const { rows } = await client.query<MapSelectRow>(
    `${MAP_SELECT} WHERE m.mapset_id = ANY($1::text[]) AND m.deleted_at IS NULL`,
    [mapsetIds]);
  return rows;
}

// Goes by content_updated_at, not updated_at, which changes with every play count bump
async function mapRowsChangedSince(sinceDate: Date, client: Queryable = pool): Promise<MapSelectRow[]> {
  const { rows } = await client.query<MapSelectRow>(
    `${MAP_SELECT}
       WHERE m.content_updated_at > $1 AND m.deleted_at IS NULL
       ORDER BY m.content_updated_at DESC LIMIT ${STATUS_CHANGES_LIMIT}`, [sinceDate]);
  return rows;
}

export {
  browseMaps, mapRowsById, nominatedMapRows, mapperMapRows,
  mapRtmUrl, incrementDownloadCount, mapRowsByIds, mapRowsChangedSince,
};
