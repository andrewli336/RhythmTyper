// Profile, top bar and rank endpoints
import type { Express } from "express";
import { iso } from "../http/iso";
import { route } from "../http/routeWrapper";
import { type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { readOnlyLimiter } from "../http/limiters";
import { globalRankOf, countryRankOf } from "../db/playerTotals";
import { withLivePoint } from "../profile/rankHistory";
import { pinnedPlaysOf, profileBase, topPlaysOf, recentPlaysOf, rankHistoryOf, followerCountOf, topbarRow, playerTotalPP } from "../repos/profile";

function registerProfileRoutes(app: Express): void {
  app.get("/v2/profile/:userId", readOnlyLimiter, route<ParamsRequest>("Failed to load profile", async (req, res) => {
    const { userId } = req.params;
    const r = await profileBase(userId);
    // A soft-banned player is hidden from every read, their profile included
    if (!r) throw httpError(404, "User not found");

    const [plays, recentPlays, rankHistory, followerCount, countryRank, pinnedPlays] =
      await Promise.all([
        topPlaysOf(userId),
        recentPlaysOf(userId),
        rankHistoryOf(userId),
        followerCountOf(userId),
        r.country && r.country !== "XX"
          ? countryRankOf(r.country, r.total_pp)
          : null,
        pinnedPlaysOf(userId),
      ]);

    const globalRank = await globalRankOf(r.total_pp || 0);

    const profile = {
      userId: r.id,
      username: r.username,
      country: r.country || "XX",
      region: r.region || null,
      totalPP: r.total_pp || 0,
      accuracy: r.accuracy || 0,
      playCount: r.play_count || 0,
      rankedScore: Number(r.ranked_score) || 0,
      playTime: Number(r.total_playtime) || 0,
      grades: {
        ss: r.grades_ss, s: r.grades_s, a: r.grades_a, b: r.grades_b,
        c: r.grades_c, d: r.grades_d, f: r.grades_f,
      },
      // playHeatmap comes from /v2/stats/:userId/charts instead
      recentActivity: r.recent_activity || [],
      rankHistory: withLivePoint(rankHistory, { rank: globalRank, pp: r.total_pp || 0 }),
      topPlays: plays,
      pinnedPlays,
      recentPlays,
      profileDescription: r.description || "",
      followerCount,
      profilePictureUrl: r.avatar_url || null,
      globalRank,
      countryRank,
      createdAt: iso(r.created_at),
    };

    res.set("Cache-Control", "private, max-age=300, must-revalidate");
    res.json(profile);
  }));

  app.get("/v2/user/:userId/topbar", readOnlyLimiter, route<ParamsRequest>("Failed to fetch topbar data", async (req, res) => {
    const r = await topbarRow(req.params.userId);
    if (!r) throw httpError(404, "User not found");
    res.set("Cache-Control", "private, max-age=300, must-revalidate");
    // Only what useAuthState's presence enrichment reads
    res.json({
      profilePictureUrl: r.avatar_url || null,
      globalRank: r.global_rank || 0,
      country: r.country || "XX",
    });
  }));

  app.get("/v2/user/:userId/rank", readOnlyLimiter, route<ParamsRequest>("Failed to fetch rank", async (req, res) => {
    const row = await playerTotalPP(req.params.userId);
    if (!row) throw httpError(404, "User not found");
    const userPP = row.total_pp || 0;
    res.set("Cache-Control", "no-cache, no-store, must-revalidate");
    res.json({ rank: await globalRankOf(userPP), totalPP: Math.round(userPP) });
  }));
}

export { registerProfileRoutes };
