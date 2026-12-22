// Room routes write to the RTDB with the Firebase admin app
// They answer 503 until its key is set up
import admin from "firebase-admin";
import type { Express } from "express";
import { route } from "../http/routeWrapper";
import { type AuthedParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { playerGlobalRankRow } from "../repos/multiplayer";
import { verifyAuth, requireUserRow, type AuthedRequest, type AuthUserRow } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter } from "../http/limiters";
import { rtdb } from "../firebaseAdmin";

interface Room {
  host?: string;
  status?: string;
  kicked?: Record<string, unknown>;
  players?: Record<string, unknown>;
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // leaves out I, O, 0 and 1, which are easy to mix up
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

const ROOM_CODE = /^[A-Z2-9]{6}$/;

function roomCodeOf(value: unknown): string {
  const code = typeof value === "string" ? value.toUpperCase() : "";
  if (!ROOM_CODE.test(code)) throw httpError(400, "Invalid room code");
  return code;
}

// Only written here, since the RTDB rules make its identity fields read-only to clients
// That way nobody can pose as someone else, and only a live, unbanned account can be in a room
async function playerEntry(req: AuthedRequest & { userData: AuthUserRow }) {
  const userData = req.userData;
  let globalRank: number | null = null;
  try {
    const stats = await playerGlobalRankRow(req.auth.uid);
    if (stats) globalRank = stats.global_rank ?? null;
  } catch {
    // Not critical, so carry on without a rank
  }
  return {
    username: userData.username,
    country: userData.country || null,
    globalRank,
    profilePictureUrl: userData.avatar_url || null,
    ready: false,
    status: "waiting",
    joinedAt: admin.database.ServerValue.TIMESTAMP,
  };
}

function requireRtdb(): NonNullable<ReturnType<typeof rtdb>> {
  const db = rtdb();
  if (!db) throw httpError(503, "Multiplayer not configured");
  return db;
}

function registerMultiplayerRoutes(app: Express): void {
  app.post("/v2/multiplayer/createRoom", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to create room", async (req, res) => {
    const db = requireRtdb();
    requireUserRow(req);
    const userId = req.auth.uid;
    const entry = await playerEntry(req);

    let roomCode: string | undefined;
    let attempts = 0;
    while (attempts < 10) {
      roomCode = generateRoomCode();
      const snapshot = await db.ref(`rooms/${roomCode}`).get();
      if (!snapshot.exists()) break;
      attempts++;
    }
    if (attempts >= 10) {
      throw httpError(500, "Failed to generate unique room code");
    }

    await db.ref(`rooms/${roomCode}`).set({
      host: userId,
      name: `${entry.username}'s room`,
      status: "waiting",
      createdAt: admin.database.ServerValue.TIMESTAMP,
      settings: {},
      players: { [userId]: entry },
    });
    return res.json({ roomCode });
  }));

  // An existing entry is kept, so a rejoin racing a short drop doesn't reset a mid-round status
  app.post("/v2/multiplayer/joinRoom", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to join room", async (req, res) => {
    const db = requireRtdb();
    requireUserRow(req);
    const code = roomCodeOf((req.body as { roomCode?: unknown } | undefined)?.roomCode);
    const roomRef = db.ref(`rooms/${code}`);
    const snapshot = await roomRef.get();
    if (!snapshot.exists() || !(snapshot.val() as Room).host) throw httpError(404, "Room not found");
    const room = snapshot.val() as Room;
    if (room.status === "closed") throw httpError(409, "Room is closed");
    if (room.kicked?.[req.auth.uid]) throw httpError(403, "You were kicked from this room");
    const playerRef = roomRef.child(`players/${req.auth.uid}`);
    if (!(await playerRef.get()).exists()) await playerRef.set(await playerEntry(req));
    return res.json({ roomCode: code });
  }));

  app.get("/v2/multiplayer/validateRoom/:roomCode", readOnlyLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to validate room", async (req, res) => {
    const db = requireRtdb();
    const snapshot = await db.ref(`rooms/${roomCodeOf(req.params.roomCode)}`).get();
    // A missing room is an answer, not an error: the client reads `exists`
    if (!snapshot.exists()) return res.status(404).json({ exists: false });
    const room = snapshot.val() as Room;
    return res.json({
      exists: true,
      status: room.status,
      // A kicked player can't come back, and the RTDB rules enforce that too
      kicked: !!room.kicked?.[req.auth.uid],
      playerCount: room.players ? Object.keys(room.players).length : 0,
    });
  }));

  app.post("/v2/multiplayer/closeRoom", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to close room", async (req, res) => {
    const db = requireRtdb();
    const userId = req.auth.uid;
    const roomRef = db.ref(`rooms/${roomCodeOf((req.body as { roomCode?: unknown } | undefined)?.roomCode)}`);
    const snapshot = await roomRef.get();
    if (!snapshot.exists()) throw httpError(404, "Room not found");
    if ((snapshot.val() as Room).host !== userId) {
      throw httpError(403, "Only the host can close the room");
    }
    await roomRef.remove();
    return res.json({ success: true });
  }));
}

export { registerMultiplayerRoutes };
