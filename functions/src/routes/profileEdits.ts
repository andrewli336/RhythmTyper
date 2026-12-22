// Profile editing endpoints: region, description, avatar URL and profile picture upload
import express, { type Express } from "express";
import { PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { CDN_BASE_URL } from "../config";
import { setRegion, setDescription, setAvatarUrl } from "../repos/profileEdits";
import { route } from "../http/routeWrapper";
import { type AuthedParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAuth, requireUserRow, clearUserCache, type AuthedRequest } from "../http/auth";
import { strictLimiter } from "../http/limiters";
import { s3, R2_BUCKET } from "../storage/r2";
import { normalizeAvatarUrl } from "../profile/avatarUrl";
import { regionOf } from "../../../shared/iso3166";

const AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};
// Above the 2MB rule, so an oversized upload gets the clear error instead of a bare 413
const rawImageBody = express.raw({ type: "image/*", limit: "3mb" });

function registerProfileEditRoutes(app: Express): void {
  app.post("/updateRegion", strictLimiter, verifyAuth, route<AuthedRequest>("Failed to update region", async (req, res) => {
    requireUserRow(req);
    const { region } = req.body as { region?: unknown };
    // Stored as the list spells it, since that's what the client's picker matches on
    const normalizedRegion = region ? regionOf(req.userData.country ?? "", region) : null;
    if (region && !normalizedRegion) {
      throw httpError(400, "Invalid region format");
    }
    await setRegion(req.auth.uid, normalizedRegion);
    clearUserCache(req.auth.uid);
    res.json({ success: true, region: normalizedRegion });
  }));

  app.put("/v2/profile/:userId/description", strictLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to update description", async (req, res) => {
    const { userId } = req.params;
    if (userId !== req.auth.uid) throw httpError(403, "Unauthorized");
    requireUserRow(req);
    const { description } = req.body as { description?: unknown };
    if (!description && description !== "") {
      throw httpError(400, "Description is required");
    }
    await setDescription(userId, String(description).slice(0, 500));
    res.json({ success: true, message: "Description updated" });
  }));

  app.put("/v2/profile/:userId/avatar", strictLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to update avatar", async (req, res) => {
    const { userId } = req.params;
    if (userId !== req.auth.uid) throw httpError(403, "Unauthorized");
    requireUserRow(req);
    const { avatarUrl } = req.body as { avatarUrl?: unknown };
    if (!avatarUrl || typeof avatarUrl !== "string") {
      throw httpError(400, "Invalid avatar URL");
    }
    const candidate = avatarUrl.startsWith("http") ? avatarUrl
      : avatarUrl.includes(".") ? `${CDN_BASE_URL}/profile-pictures/${encodeURIComponent(avatarUrl)}`
      : null;
    const finalUrl = candidate && normalizeAvatarUrl(candidate);
    if (!finalUrl) {
      throw httpError(400, "Invalid avatar URL format");
    }
    await setAvatarUrl(userId, finalUrl);
    clearUserCache(userId);
    res.json({ success: true, message: "Avatar updated" });
  }));

  app.post("/uploadProfilePicture", strictLimiter, verifyAuth, rawImageBody, route<AuthedRequest>("Failed to upload profile picture", async (req, res) => {
    requireUserRow(req);
    const uid = req.auth.uid;
    const buffer = req.body as Buffer;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw httpError(400, "Image data required");
    }
    if (!s3) throw httpError(503, "Storage not configured");

    const ext = AVATAR_TYPES[(req.get("content-type") || "").split(";")[0].trim()];
    if (!ext) throw httpError(400, "Invalid image format");

    if (buffer.length > 2 * 1024 * 1024) {
      throw httpError(400, "Image must be less than 2MB");
    }

    // R2 first, then the DB: a failed upload has to leave avatar_url as it was
    const key = `profile-pictures/${uid}.${ext}`;
    await s3.send(new PutObjectCommand({
      Bucket: R2_BUCKET, Key: key, Body: buffer,
      ContentType: `image/${ext === "jpg" ? "jpeg" : ext}`,
      CacheControl: "public, max-age=31536000, immutable",
    }));
    const profilePictureUrl = `${CDN_BASE_URL}/${key}?v=${Date.now()}`;
    await setAvatarUrl(uid, profilePictureUrl);
    clearUserCache(uid);

    // Best effort: clear out leftovers with other extensions
    const others = Object.values(AVATAR_TYPES).filter((f) => f !== ext);
    await Promise.allSettled(others.map((f) => s3!.send(new DeleteObjectCommand({
      Bucket: R2_BUCKET, Key: `profile-pictures/${uid}.${f}` }))));

    res.json({ success: true, profilePictureUrl });
  }));
}

export { registerProfileEditRoutes };
