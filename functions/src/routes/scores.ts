// Score routes: submitting, and looking scores up
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { type AuthedParamsRequest, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAuth, requireUserRow } from "../http/auth";
import { scoreSubmitLimiter, readOnlyLimiter, generalWritesLimiter } from "../http/limiters";
import { largeJsonBody } from "../http/bodyParsers";
import { s3, fetchReplayDoc } from "../storage/r2";
import { submitScore } from "../score/submission/submitScore";
import { setScorePinned } from "../profile/pinnedScores";
import { withTxn } from "../db/txn";
import { recordAttempts } from "../db/attempts";
import { scoreByShortId, scoreDetailById, firstPlaceScoresOf } from "../repos/scores";

// The fields of a stored replay document that this route passes on
interface StoredReplayDoc {
  userId?: string;
  mapId?: string;
  beatmapId?: string;
  difficultyName?: string;
  replayData?: { inputs?: unknown[]; metadata?: object } | null;
  createdAt?: unknown;
}

// The only cap on a replay's size, about 250k inputs at ~66 bytes each
// It's parsed after auth and the rate limit, not by the app-wide parser
const SUBMIT_SCORE_BODY_LIMIT = 16 * 1024 * 1024;

function registerScoreRoutes(app: Express): void {
  app.post("/v2/submitScore", verifyAuth, scoreSubmitLimiter,
    largeJsonBody("/v2/submitScore", SUBMIT_SCORE_BODY_LIMIT), route(null, async (req, res) => {
    if (!req.userData || !req.userData.username) {
      throw httpError(400, "Profile not found. Please complete your profile setup before playing.");
    }
    const result = await submitScore(req.body, req.userData);
    res.json(result);
  }));

  // Attempts that weren't submitted, like a retry, quit or fail, so they count toward playtime
  // /v2/submitScore records the finished ones
  app.post("/v2/attempts", verifyAuth, generalWritesLimiter, route(null, async (req, res) => {
    if (!req.userData || !req.userData.username) {
      throw httpError(400, "Profile not found");
    }
    const userId = req.userData.id;
    const added = await withTxn((c) => recordAttempts(c, userId, (req.body as { attempts?: unknown } | undefined)?.attempts));
    res.json({ added });
  }));

  // Replay by hash, the client's fallback for old replays stored in R2 under these ids
  app.get("/getReplay/:replayHash", readOnlyLimiter, route<ParamsRequest>("Failed to get replay", async (req, res) => {
    if (!s3) throw httpError(503, "Replay storage not configured");
    const replayDoc = await fetchReplayDoc(req.params.replayHash) as StoredReplayDoc | null;
    if (!replayDoc) throw httpError(404, "Replay not found");
    res.json({
      success: true,
      replay: {
        replayHash: req.params.replayHash,
        userId: replayDoc.userId,
        mapId: replayDoc.mapId ?? replayDoc.beatmapId, // replays saved before the rename
        difficultyName: replayDoc.difficultyName,
        inputs: replayDoc.replayData?.inputs || [],
        metadata: replayDoc.replayData?.metadata || {},
        timestamp: replayDoc.createdAt || null,
      },
    });
  }));

  // Turns a shortId into a scoreId, optionally only within one player's scores
  app.get("/v2/score/by-short-id/:shortId", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { shortId } = req.params;
    const { userId } = req.query as Record<string, string | undefined>;
    const row = await scoreByShortId(shortId, userId);
    if (!row) throw httpError(404, "Score not found");
    res.json({ scoreId: row.id, userId: row.user_id });
  }));

  // Leaves the replay out, and the page fetches it from /v2/score/:shortId/replay on click
  // Sending it here cost a storage read and ~19KB on every view, mostly unused
  app.get("/v2/score/:scoreId", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const detail = await scoreDetailById(req.params.scoreId);
    if (!detail) throw httpError(404, "Score not found");

    res.json(detail);
  }));

  // Pins or unpins one of the caller's own scores on their profile
  const pinRoute = (pinned: boolean) => route<AuthedParamsRequest>(null, async (req, res) => {
    requireUserRow(req);
    res.json(await setScorePinned(req.auth.uid, req.params.scoreId, pinned));
  });
  app.put("/v2/score/:scoreId/pin", generalWritesLimiter, verifyAuth, pinRoute(true));
  app.delete("/v2/score/:scoreId/pin", generalWritesLimiter, verifyAuth, pinRoute(false));

  // A profile's #1 scores in the short-key shape, with titles read live
  app.get("/v2/user/:userId/firstPlaceScores", readOnlyLimiter, route<ParamsRequest>(null, async (req, res) => {
    const { userId } = req.params;
    const scores = await firstPlaceScoresOf(userId);
    res.set("Cache-Control", "private, max-age=300, must-revalidate");
    res.json({ scores });
  }));
}

export { registerScoreRoutes };
