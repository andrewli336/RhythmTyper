// Google sign-in for the desktop app, which Google won't show inside an app window
//
// 1. The app makes a secret `verifier` and opens the player's browser with its hash, the `challenge`
// 2. The browser signs in with Google and trades its token and the challenge for a one-time code
// 3. The browser hands the code back to the app through a rhythmtyper:// link
// 4. The app trades the code and the verifier for a Firebase custom token and signs in with it
//
// Another program could catch the link, but without the verifier the code is useless
import crypto from "crypto";
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { httpError } from "../http/appError";
import { verifyAuth, type AuthedRequest } from "../http/auth";
import { strictLimiter } from "../http/limiters";
import { authAdmin } from "../firebaseAdmin";

// Long enough to finish signing in, short enough that a stolen code goes stale
const CODE_TTL_MS = 2 * 60 * 1000;
// One process, so codes live in memory, and a restart only costs a sign-in in progress
const MAX_PENDING = 1000;
const pending = new Map<string, { uid: string; challenge: string; expires: number }>();

const sha256 = (text: string): string => crypto.createHash("sha256").update(text).digest("base64url");
const isToken = (value: unknown): value is string => typeof value === "string" && /^[\w-]{32,128}$/.test(value);

function dropExpired(now: number): void {
  for (const [code, entry] of pending) if (entry.expires <= now) pending.delete(code);
}

function registerDesktopRoutes(app: Express): void {
  // Step 2, from the browser
  app.post("/v2/desktop/sign-in-code", strictLimiter, verifyAuth, route<AuthedRequest>(null, async (req, res) => {
    // A custom token skips the email check, so only a Google sign-in gets one
    if (req.auth.firebase?.sign_in_provider !== "google.com") throw httpError(400, "Sign in with Google");
    const { challenge } = (req.body ?? {}) as { challenge?: unknown };
    if (!isToken(challenge)) throw httpError(400, "Invalid challenge");
    const now = Date.now();
    dropExpired(now);
    if (pending.size >= MAX_PENDING) throw httpError(503, "Too many sign-ins in progress");
    const code = crypto.randomBytes(32).toString("base64url");
    pending.set(code, { uid: req.auth.uid, challenge, expires: now + CODE_TTL_MS });
    res.json({ code });
  }));

  // Step 4, from the app
  app.post("/v2/desktop/redeem", strictLimiter, route(null, async (req, res) => {
    const { code, verifier } = (req.body ?? {}) as { code?: unknown; verifier?: unknown };
    if (!isToken(code) || !isToken(verifier)) throw httpError(400, "Invalid sign-in code");
    const entry = pending.get(code);
    // Single use, whether or not it works
    pending.delete(code);
    if (!entry || entry.expires <= Date.now() || sha256(verifier) !== entry.challenge) {
      throw httpError(400, "Invalid sign-in code");
    }
    const auth = authAdmin();
    if (!auth) throw httpError(503, "Desktop sign-in isn't set up on this server");
    res.json({ token: await auth.createCustomToken(entry.uid) });
  }));
}

export { registerDesktopRoutes };
