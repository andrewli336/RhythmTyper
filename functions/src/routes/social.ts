// Social endpoints, where the only stored counters are favorite_count and like_count
import admin from "firebase-admin";
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { intParam, type AuthedParamsRequest, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAuth, requireUserRow, type AuthedRequest } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter } from "../http/limiters";
import { mapExists } from "../repos/maps";
import { COMMENT_MAX_LENGTH } from "../../../shared/textLimits";
import { liveUserById } from "../repos/users";
import {
  parseUserListCursor, userListPage, toggleFavorite, userFavorites, toggleFollow,
  isFollowing, addComment, commentsPage, toggleCommentLike, liveComment,
  softDeleteComment, mostPlayedMaps,
} from "../repos/social";

function registerSocialRoutes(app: Express): void {
  app.post("/toggleFavorite", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to toggle favorite", async (req, res) => {
    requireUserRow(req);
    const uid = req.auth.uid;
    const { mapsetId } = req.body as { mapsetId?: unknown };
    if (!mapsetId || typeof mapsetId !== "string") throw httpError(400, "Missing mapsetId");
    // Without this check, an unknown mapset would fail the favorites foreign key and give a 500
    if (!(await mapExists(mapsetId))) throw httpError(404, "Map not found");

    res.json(await toggleFavorite(uid, mapsetId));
  }));

  app.get("/getUserFavorites/:uid", readOnlyLimiter, route<ParamsRequest>("Failed to get favorites", async (req, res) => {
    const { uid } = req.params;
    res.json({ favorites: await userFavorites(uid) });
  }));

  app.get("/getMapFavorites/:mapsetId", readOnlyLimiter, route<ParamsRequest>("Failed to get map favorites", async (req, res) => {
    const { mapsetId } = req.params;
    res.json(await userListPage({
      table: "favorites", filterCol: "mapset_id", filterValue: mapsetId,
      uidCol: "user_id", cursor: parseUserListCursor(req.query),
    }));
  }));

  app.post("/toggleFollow", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to toggle follow", async (req, res) => {
    requireUserRow(req);
    const uid = req.auth.uid;
    const { targetUserId } = req.body as { targetUserId?: unknown };
    if (!targetUserId || typeof targetUserId !== "string") throw httpError(400, "Missing targetUserId");
    if (targetUserId === uid) {
      throw httpError(400, "Cannot follow yourself");
    }
    // Without this check, an unknown player would fail the follows foreign key and give a 500
    if (!(await liveUserById(targetUserId))) throw httpError(404, "User not found");

    res.json(await toggleFollow(uid, targetUserId));
  }));

  app.get("/checkFollowing/:targetUserId", readOnlyLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to check follow status", async (req, res) => {
    const uid = req.auth.uid;
    const { targetUserId } = req.params;
    if (targetUserId === uid) return res.json({ following: false });
    res.json({ following: await isFollowing(uid, targetUserId) });
  }));

  app.get("/getUserFollowers/:uid", readOnlyLimiter, route<ParamsRequest>("Failed to get user followers", async (req, res) => {
    const { uid } = req.params;
    res.json(await userListPage({
      table: "follows", filterCol: "followed_id", filterValue: uid,
      uidCol: "follower_id", cursor: parseUserListCursor(req.query),
    }));
  }));

  app.post("/addComment", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to add comment", async (req, res) => {
    const { mapId, comment } = req.body as { mapId?: unknown; comment?: unknown };
    if (!mapId || typeof mapId !== "string" || typeof comment !== "string" || !comment.trim()) {
      throw httpError(400, "Missing required fields");
    }
    if (comment.length > COMMENT_MAX_LENGTH) {
      throw httpError(400, `Comment must be ${COMMENT_MAX_LENGTH} characters or less`);
    }
    requireUserRow(req);
    // comments.mapset_id has no foreign key, so a comment on an unknown or deleted
    // map would be saved and never shown
    if (!(await mapExists(mapId))) throw httpError(404, "Map not found");

    const commentId = await addComment(mapId, req.auth.uid, comment);
    res.json({ success: true, commentId });
  }));

  app.get("/getComments/:mapId", readOnlyLimiter, route<ParamsRequest>("Failed to get comments", async (req, res) => {
    const { mapId } = req.params;
    const limit = intParam(req.query.limit, 20, 50);
    const { startAfter } = req.query as Record<string, string | undefined>;

    // An optional viewer token adds the `liked` flag, and this never 401s
    let viewerUid: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        viewerUid = (await admin.auth().verifyIdToken(authHeader.split("Bearer ")[1])).uid;
      } catch {
        viewerUid = null;
      }
    }

    res.json({ comments: await commentsPage(mapId, { startAfter, limit, viewerUid }) });
  }));

  app.post("/toggleCommentLike", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to toggle like", async (req, res) => {
    requireUserRow(req);
    const uid = req.auth.uid;
    const { commentId } = req.body as { commentId?: string };
    if (!commentId) throw httpError(400, "Missing required fields");

    const result = await toggleCommentLike(commentId, uid);
    if (!result) throw httpError(404, "Comment not found");
    res.json(result);
  }));

  app.delete("/deleteComment/:commentId", generalWritesLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to delete comment", async (req, res) => {
    const { commentId } = req.params;
    const existing = await liveComment(commentId);
    if (!existing) throw httpError(404, "Comment not found");
    if (existing.user_id !== req.auth.uid && !req.userData?.is_admin) {
      throw httpError(403, "Unauthorized");
    }
    await softDeleteComment(commentId);
    res.json({ success: true });
  }));

  app.get("/getMostPlayedMaps/:uid", readOnlyLimiter, route<ParamsRequest>("Failed to get most played maps", async (req, res) => {
    const { uid } = req.params;
    res.json({ mostPlayed: await mostPlayedMaps(uid, intParam(req.query.limit, 10, 100)) });
  }));
}

export { registerSocialRoutes };
