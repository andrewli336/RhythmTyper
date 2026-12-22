// Map uploads from the editor (Postgres + R2)
import express, { type Express } from "express";
import { verifyAuth } from "../http/auth";
import { mapUploadLimiter } from "../http/limiters";
import { submitMapRoute } from "../upload/submitMap";
import { ZIP_LIMITS } from "../../../shared/zipValidator";

// Its own raw parser, so nothing else buffers binary
const rawRtmBody = express.raw({
  type: "application/octet-stream",
  limit: ZIP_LIMITS.maxCompressedSize,
});

function registerUploadRoutes(app: Express): void {
  app.post("/submitMapV4", verifyAuth, mapUploadLimiter, rawRtmBody, submitMapRoute);
}

export { registerUploadRoutes };
