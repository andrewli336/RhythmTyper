// Checks the Firebase ID token and loads the user's row into req.userData
import crypto from "crypto";
import admin from "firebase-admin";
import type { DecodedIdToken } from "firebase-admin/auth";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { FIREBASE_PROJECT_ID } from "../config";
import { pool } from "../db/pool";
import { httpError } from "./appError";

// The users row verifyAuth loads for a token
export interface AuthUserRow {
  id: string;
  username: string;
  country: string;
  region: string | null;
  avatar_url: string | null;
  is_admin: boolean;
  is_nominator: boolean;
  is_rank_manager: boolean;
  banned: boolean;
  discord_id: string | null;
}

// The users row resolveActor loads for a bot request's Discord id
type BotActorRow = Omit<AuthUserRow, "region" | "avatar_url">;

// Who a request acts as: the token's row, or the row for the bot's Discord id
export type ActorRow = AuthUserRow | BotActorRow;

declare global {
  namespace Express {
    interface Request {
      // Set by verifyAuth; null on a bot request
      auth?: DecodedIdToken | null;
      // The token's users row (null if it doesn't have one, or on a bot request)
      userData?: AuthUserRow | null;
      isBot?: boolean;
    }
  }
}

export type AuthedRequest = Request & { auth: DecodedIdToken };

if (!admin.apps.length) {
  admin.initializeApp({ projectId: FIREBASE_PROJECT_ID });
}

const userCache = new Map<string, { row: AuthUserRow | null; at: number }>();
const CACHE_TTL = 5 * 60 * 1000;

async function getUserRow(uid: string): Promise<AuthUserRow | null> {
  const hit = userCache.get(uid);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.row;
  const { rows } = await pool.query<AuthUserRow>(
    `SELECT id, username, country, region, avatar_url,
            is_admin, is_nominator, is_rank_manager, banned, discord_id
     FROM users WHERE id = $1 AND deleted_at IS NULL`, [uid]);
  const row = rows[0] || null;
  userCache.set(uid, { row, at: Date.now() });
  return row;
}

function clearUserCache(uid?: string): void {
  if (uid) userCache.delete(uid);
  else userCache.clear();
}

async function verifyAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    let decoded: DecodedIdToken;
    try {
      decoded = await admin.auth().verifyIdToken(authHeader.split("Bearer ")[1]);
    } catch {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.auth = decoded;
    // Only password accounts must verify email, since OAuth accounts don't always set
    // email_verified and shouldn't get locked out
    if (decoded.firebase?.sign_in_provider === "password" && decoded.email_verified !== true) {
      res.status(403).json({ error: "Email not verified", code: "EMAIL_NOT_VERIFIED" });
      return;
    }
    // Anonymous accounts cost nothing to make, so never let one in
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      res.status(403).json({ error: "Sign in to continue" });
      return;
    }
    req.userData = await getUserRow(decoded.uid);
    if (req.userData && req.userData.banned) {
      res.status(403).json({ error: "Account banned" });
      return;
    }
    next();
  } catch (error) {
    // Only a bad token is a 401, a failed user lookup is ours
    console.error(error);
    res.status(500).json({ error: "Request failed" });
  }
}

const verifyAdmin: RequestHandler = (req, res, next) => {
  void verifyAuth(req, res, () => {
    if (!req.userData?.is_admin) {
      res.status(403).json({ error: "Unauthorized" });
      return;
    }
    next();
  });
};

// verifyAuth lets a token with no users row through, so this answers it with a 403
function requireUserRow(req: Request): asserts req is Request & { userData: AuthUserRow } {
  if (!req.userData) throw httpError(403, "Unauthorized");
}

// Constant-time, so timing gives nothing away about the secret
function sameSecret(given: unknown, expected: string): boolean {
  const a = Buffer.from(String(given));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Discord bot requests send x-bot-secret instead of a token, so there's no req.auth
async function verifyAuthOrBotSecret(req: Request, res: Response, next: NextFunction): Promise<void> {
  const botSecret = req.headers["x-bot-secret"];
  if (botSecret && process.env.DISCORD_BOT_SECRET &&
      sameSecret(botSecret, process.env.DISCORD_BOT_SECRET)) {
    req.isBot = true;
    req.auth = null;
    req.userData = null;
    return next();
  }
  return verifyAuth(req, res, next);
}

// Bot requests act as the user with the Discord id in the body
// A route whose discordId names its target reads the caller's from another field
async function resolveActor(req: Request, field = "discordId"): Promise<ActorRow | null | undefined> {
  if (!req.isBot) return req.userData;
  const discordId = ((req.body || {}) as Record<string, unknown>)[field];
  if (!discordId) throw httpError(400, "Discord ID required for bot requests");
  const { rows } = await pool.query<BotActorRow>(
    `SELECT id, username, country, is_admin,
            is_nominator, is_rank_manager, banned, discord_id
     FROM users WHERE discord_id = $1 AND deleted_at IS NULL LIMIT 1`, [discordId]);
  if (!rows.length) throw httpError(403, "User not found for Discord ID");
  // The bot's caller is looked up here, so the web's banned check is repeated
  if (rows[0].banned) throw httpError(403, "Account banned");
  return rows[0];
}

export {
  verifyAuth,
  verifyAuthOrBotSecret,
  resolveActor,
  requireUserRow,
  verifyAdmin,
  clearUserCache,
};
