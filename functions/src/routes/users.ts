// User and sign-up routes, where the users_username_unique index keeps usernames unique
import type { Express } from "express";
import { iso } from "../http/iso";
import { route } from "../http/routeWrapper";
import { intParam, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAuth, clearUserCache, type AuthedRequest } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter, leaderboardLimiter } from "../http/limiters";
import { USERNAME_REGEX } from "../../../shared/username";
import { normalizeAvatarUrl } from "../profile/avatarUrl";
import { isCountryCode, regionOf } from "../../../shared/iso3166";
import {
  usernameTakenOrReserved, usernameReserved, liveUserById, createUserProfile,
  searchUsersByPrefix, avatarRowsByIds, playHeatmapRow, type UserRow,
} from "../repos/users";

function userToFrontend(r: UserRow) {
  return {
    uid: r.id,
    username: r.username,
    country: r.country || "XX",
    region: r.region || undefined,
    createdAt: iso(r.created_at),
    // discordId is left out, because /getUser doesn't need auth
    isAdmin: r.is_admin,
    profileDescription: r.description || "",
    profilePictureUrl: r.avatar_url || null,
  };
}

function registerUserRoutes(app: Express): void {
  app.post("/checkUsername", readOnlyLimiter, route("Failed to check username", async (req, res) => {
    const { username } = req.body as { username?: string };
    if (!username || !USERNAME_REGEX.test(username)) {
      throw httpError(400, "Invalid username format");
    }
    const taken = await usernameTakenOrReserved(username);
    return res.json({ available: !taken });
  }));

  app.post("/createOAuthUser", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to create user profile", async (req, res) => {
    const { username, country, profilePictureUrl, region } = req.body as {
      username?: unknown; country?: unknown; profilePictureUrl?: unknown; region?: unknown;
    };
    const uid = req.auth.uid;
    // The provider Firebase actually signed them in with, never what the client claims
    const providerId = req.auth.firebase?.sign_in_provider || null;
    if (!uid || !username || !country) {
      throw httpError(400, "All fields required");
    }
    if (typeof username !== "string" || !USERNAME_REGEX.test(username)) {
      throw httpError(400, "Invalid username format");
    }
    if (!isCountryCode(country)) {
      throw httpError(400, "Invalid country");
    }
    const checkedRegion = region ? regionOf(country, region) : null;
    if (region && !checkedRegion) {
      throw httpError(400, "Invalid region for this country");
    }

    const existing = await liveUserById(uid);
    if (existing) {
      return res.json({
        success: true,
        user: userToFrontend(existing),
        message: "Profile already exists",
      });
    }

    // Old usernames stay reserved, since the unique index only covers current names
    if (await usernameReserved(username)) {
      throw httpError(409, "Username not available");
    }

    try {
      await createUserProfile({
        uid, username, country, region: checkedRegion,
        providerId, avatarUrl: normalizeAvatarUrl(profilePictureUrl),
      });
    } catch (e) {
      if ((e as { code?: unknown }).code === "23505") {
        throw httpError(409, "Username not available");
      }
      throw e;
    }
    // Or verifyAuth's cached null row says "Profile not found" for 5 minutes
    clearUserCache(uid);
    return res.json({ success: true, username });
  }));

  app.post("/getUser", readOnlyLimiter, route("Server error", async (req, res) => {
    const { uid } = req.body as { uid?: string };
    if (!uid) throw httpError(400, "UID required");
    const user = await liveUserById(uid);
    if (!user) throw httpError(404, "User not found");
    return res.json({ user: userToFrontend(user) });
  }));

  app.get("/v2/users/search", leaderboardLimiter, route(null, async (req, res) => {
    const { query } = req.query;
    // A repeated ?query= comes in as an array
    if (typeof query !== "string" || query.length < 2) {
      throw httpError(400, "Query must be at least 2 characters");
    }
    const rows = await searchUsersByPrefix(query.toLowerCase(), intParam(req.query.limit, 20, 50));
    res.json(rows.map((r) => ({
      userId: r.id,
      username: r.username,
      profilePicture: r.avatar_url,
      totalPP: r.total_pp || 0,
      globalRank: r.global_rank || 0,
      country: r.country || "XX",
    })));
  }));

  app.get("/v2/users/profilePictures", leaderboardLimiter, route(null, async (req, res) => {
    const { userIds } = req.query as { userIds?: string | string[] };
    if (!userIds) throw httpError(400, "userIds parameter is required");
    const ids = (Array.isArray(userIds) ? userIds : userIds.split(",")).slice(0, 50);
    const rows = await avatarRowsByIds(ids);
    const results: Record<string, string | null> = {};
    for (const r of rows) results[r.id] = r.avatar_url || null;
    res.set("Cache-Control", "public, max-age=3600");
    res.json(results);
  }));

  app.get("/v2/stats/:userId/charts", leaderboardLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { type = "monthly" } = req.query as Record<string, string | undefined>;
    if (type !== "heatmap") {
      throw httpError(400, `Chart type '${type}' is not supported. Only 'heatmap' is available.`);
    }
    const stats = await playHeatmapRow(req.params.userId);
    res.json(stats ? stats.play_heatmap || {} : {});
  }));
}

export { registerUserRoutes };
