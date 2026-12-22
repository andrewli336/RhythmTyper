// The global leaderboards: players, top plays, and countries
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { httpError } from "../http/appError";
import { intParam } from "../http/params";
import { leaderboardLimiter } from "../http/limiters";
import { SORT_COLUMNS, playerBoardRows, playerBoardEntries, loadTopPlaysBoard, boardPage, loadCountriesBoard, countriesPage, COUNTRY_SORT_COLUMNS } from "../repos/leaderboard";

function registerLeaderboardRoutes(app: Express): void {
  app.get("/v2/leaderboard", leaderboardLimiter, route(null, async (req, res) => {
    const { limit = 50, offset = 0, country, sortBy = "totalPP" } = req.query as Record<string, string | undefined>;
    const parsedLimit = parseInt(limit as string);
    const parsedOffset = parseInt(offset as string);

    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw httpError(400, { error: "Invalid limit. Must be between 1 and 50.", maxLimit: 50 });
    }
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0 || parsedOffset > 450) {
      throw httpError(400, {
        error: "Invalid offset. Must be between 0 and 450 (max 10 pages).",
        maxOffset: 450, maxPages: 10,
      });
    }
    if (sortBy && !Object.hasOwn(SORT_COLUMNS, sortBy)) {
      throw httpError(400, "Invalid parameter");
    }
    const sortCol = SORT_COLUMNS[sortBy];

    const rows = await playerBoardRows({
      sortCol, country, offset: parsedOffset, limit: parsedLimit });
    const results = playerBoardEntries(rows, parsedOffset);

    res.set("Cache-Control", "private, max-age=300, must-revalidate");
    res.json(results);
  }));

  // Removes duplicate plays live, from the raw `scores` table
  app.get("/v2/leaderboard/plays", leaderboardLimiter, route(null, async (req, res) => {
    const board = await loadTopPlaysBoard(req.query.unique === "true");
    res.set("Cache-Control", "private, max-age=300, must-revalidate");
    res.json(boardPage(board, intParam(req.query.offset, 0, 450, 0), intParam(req.query.limit, 50, 50)));
  }));

  // Only about 200 countries, so paging in memory keeps `total` real and avoids empty pages
  app.get("/v2/leaderboard/countries", leaderboardLimiter, route(null, async (req, res) => {
    const { sortBy = "totalPP" } = req.query as Record<string, string | undefined>;
    const sortCol = Object.hasOwn(COUNTRY_SORT_COLUMNS, sortBy) ? COUNTRY_SORT_COLUMNS[sortBy] : "total_pp";
    const board = await loadCountriesBoard(sortCol);
    res.json(countriesPage(board, intParam(req.query.offset, 0, Infinity, 0), intParam(req.query.limit, 50, 100)));
  }));
}

export { registerLeaderboardRoutes };
