// Browsing maps, the download counter and the status sync
import type { Express } from "express";
import { iso } from "../http/iso";
import { route } from "../http/routeWrapper";
import { intParam, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { readOnlyLimiter } from "../http/limiters";
import { recommendedStarRange } from "../profile/recommendedLevel";
import { serializeMapRow, type MapSelectRow } from "../repos/maps";
import { STATUS_CHECK_BATCH } from "../../../shared/mapStatus";
import {
  browseMaps, mapRowsById, nominatedMapRows, mapperMapRows,
  mapRtmUrl, incrementDownloadCount, mapRowsByIds, mapRowsChangedSince,
} from "../repos/mapList";

// Later pages send this back so paging doesn't have to work it out again
function parseStarRange(min: unknown, max: unknown): { min: number; max: number } | null {
  const lo = Number(min), hi = Number(max);
  return min !== undefined && max !== undefined && Number.isFinite(lo) && Number.isFinite(hi)
    ? { min: lo, max: hi } : null;
}

function registerMapRoutes(app: Express): void {
  app.get("/getMaps", readOnlyLimiter, route("Failed to get maps", async (req, res) => {
    const {
      cursor = "", sortBy = "uploadedAt", status = "all",
      search = "", mapsetId = "", mapperId = "", showExplicit = "true",
      language = "all", unplayedBy = "", recommendedFor = "", favoritesOf = "",
      keys = "all",
    } = req.query as Record<string, string | undefined>;

    if (mapsetId) {
      const rows = await mapRowsById(mapsetId);
      return res.json({ maps: rows.slice(0, 1).map(serializeMapRow), hasMore: false });
    }

    const numLimit = intParam(req.query.limit, 12, 50);

    // The first page sends the range back, and later pages pass it in
    const recommendedRange = recommendedFor
      ? parseStarRange(req.query.recommendedMin, req.query.recommendedMax)
        ?? await recommendedStarRange(recommendedFor)
      : null;

    const rows = await browseMaps({
      sortBy, status, mapperId, favoritesOf, recommendedRange, unplayedBy, keys,
      showExplicit, language, search, cursor, numLimit,
    });

    const hasMore = rows.length > numLimit;
    const pageRows = rows.slice(0, numLimit);
    res.setHeader("X-Cache", "NONE");
    res.setHeader("Cache-Control", "public, max-age=60");
    res.setHeader("Vary", "Accept-Encoding");
    return res.json({
      maps: pageRows.map(serializeMapRow),
      hasMore,
      nextCursor: hasMore ? pageRows[pageRows.length - 1].mapset_id : null,
      limit: numLimit,
      ...(recommendedRange && { recommendedRange }),
    });
  }));

  app.get("/getNominatedMaps/:userId", readOnlyLimiter, route<ParamsRequest>("Failed to get nominated maps", async (req, res) => {
    const { userId } = req.params;
    const rows = await nominatedMapRows(userId);
    return res.json({
      maps: rows.map((r) => ({
        ...serializeMapRow(r),
        nominatedAt: iso(r.nominated_at),
      })),
    });
  }));

  app.get("/getMapperMaps/:userId", readOnlyLimiter, route<ParamsRequest>("Failed to get mapper maps", async (req, res) => {
    const { userId } = req.params;
    const rows = await mapperMapRows(userId);
    const maps = rows.map(serializeMapRow);
    res.setHeader("Cache-Control", "public, max-age=60");
    return res.json({ maps, total: maps.length });
  }));

  // The game downloads from the CDN itself, so only outside links count here
  app.get("/downloadMap/:mapsetId", readOnlyLimiter, route<ParamsRequest>("Failed to download map", async (req, res) => {
    const { mapsetId } = req.params;
    const map = await mapRtmUrl(mapsetId);
    if (!map?.rtm_url) throw httpError(404, "Map file not found");
    incrementDownloadCount(mapsetId).catch((err) => console.error(err));
    return res.redirect(302, map.rtm_url);
  }));

  const statusEntry = (r: MapSelectRow) => {
    const s = serializeMapRow(r);
    return {
      status: r.status || "unranked",
      rankedDate: s.rankedDate,
      difficulties: s.difficulties,
      version: r.version || 1,
      onlineOffset: s.onlineOffset,
      // Read live from the users join, which fixes the name saved in a downloaded .rtm
      mapper: s.mapper,
      // Where a downloaded copy older than `version` gets the current file
      rtmUrl: s.rtmUrl,
      exists: true,
    };
  };

  app.post("/v2/maps/check-statuses", readOnlyLimiter, route(null, async (req, res) => {
    const { mapsetIds } = req.body as { mapsetIds?: unknown };
    if (!mapsetIds || !Array.isArray(mapsetIds) || mapsetIds.length === 0) {
      throw httpError(400, "mapsetIds array is required");
    }
    const limitedIds = (mapsetIds as string[]).slice(0, STATUS_CHECK_BATCH);
    const rows = await mapRowsByIds(limitedIds);
    const byId = new Map(rows.map((r) => [r.mapset_id, r]));
    const statusMap: Record<string, object> = {};
    for (const id of limitedIds) {
      const r = byId.get(id);
      statusMap[id] = r ? statusEntry(r) : { status: "not_found", exists: false };
    }
    res.json(statusMap);
  }));

  // Sync of only what changed, by content_updated_at (see mapRowsChangedSince)
  app.get("/v2/maps/status-changes", readOnlyLimiter, route(null, async (req, res) => {
    const { since } = req.query as Record<string, string | undefined>;
    if (!since) throw httpError(400, "since parameter required");
    const sinceDate = new Date(since);
    if (isNaN(sinceDate.getTime())) {
      throw httpError(400, "Invalid timestamp format");
    }
    const rows = await mapRowsChangedSince(sinceDate);
    const changes: Record<string, object> = {};
    for (const r of rows) changes[r.mapset_id] = statusEntry(r);
    res.json({ changes, syncedAt: new Date().toISOString() });
  }));
}

export { registerMapRoutes };
