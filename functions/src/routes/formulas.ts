// Formula endpoints for the calculator in the client
import type { Express } from "express";
import { readOnlyLimiter } from "../http/limiters";
import { getFormulaVersions } from "../formulas/formulas";
import { route } from "../http/routeWrapper";
import { type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { currentFormulaVersion, formulaByVersion } from "../repos/formulas";

const TYPE_MAP: Record<string, string | undefined> = { pp: "pp", starRating: "star_rating", star_rating: "star_rating" };

function registerFormulaRoutes(app: Express): void {
  app.get("/v2/formulas/current", readOnlyLimiter, route("Failed to get formula versions", async (req, res) => {
    const versions = await getFormulaVersions();
    res.set("Cache-Control", "public, max-age=60");
    res.json({
      pp: versions.pp || null,
      starRating: versions.star_rating || null,
    });
  }));

  app.get("/v2/formulas/:type/:version", readOnlyLimiter, route<ParamsRequest>("Failed to get formula", async (req, res) => {
    const type = Object.hasOwn(TYPE_MAP, req.params.type) ? TYPE_MAP[req.params.type] : undefined;
    if (!type) throw httpError(400, "Invalid formula type");
    let { version } = req.params;
    if (version === "current") {
      const cur = await currentFormulaVersion(type);
      if (!cur) throw httpError(404, "Formula not found");
      version = cur.version;
    }
    const formula = await formulaByVersion(type, version);
    if (!formula) throw httpError(404, "Formula not found");
    res.set("Cache-Control", "public, max-age=300");
    res.json({ version: formula.version, code: formula.code });
  }));
}

export { registerFormulaRoutes };
