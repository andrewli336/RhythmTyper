// Rate limits per visitor IP, where each limiter is one budget shared by its routes
// The IP comes from the reverse proxy on this machine, so the trustProxy check is off
import rateLimit from "express-rate-limit";

const mk = (windowMs: number, limit: number) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.ip || req.socket?.remoteAddress || "unknown",
    validate: { trustProxy: false },
    message: { error: "Too many requests, please try again later" },
  });

export const strictLimiter = mk(15 * 60 * 1000, 50);
export const generalWritesLimiter = mk(15 * 60 * 1000, 2000);
export const readOnlyLimiter = mk(60 * 1000, 200);
export const scoreSubmitLimiter = mk(60 * 60 * 1000, 500);
export const mapUploadLimiter = mk(60 * 60 * 1000, 30);
export const leaderboardLimiter = mk(60 * 60 * 1000, 1000);
