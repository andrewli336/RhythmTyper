// Clients can't write chat to the RTDB themselves, so every message comes through here
// That way the name, the censor, bans and the rate limit always apply
import admin from "firebase-admin";
import type { Express, Request } from "express";
import { route } from "../http/routeWrapper";
import { type AuthedParamsRequest, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAuth, verifyAdmin, requireUserRow, type AuthedRequest } from "../http/auth";
import { generalWritesLimiter } from "../http/limiters";
import { rtdb } from "../firebaseAdmin";
import { MESSAGES_PATH, cleanChatText, createThrottle } from "../chat/globalChat";
import { CHAT_MAX_LENGTH } from "../../../shared/textLimits";
import { censorChatText } from "../chat/censor";

type Throttle = ReturnType<typeof createThrottle>;

interface ChatRouteOptions {
  throttle?: Throttle;
  roomThrottle?: Throttle;
  roll?: () => number;
}

// timestamp is the RTDB server-value placeholder
interface ChatMessage {
  uid: string;
  username: string;
  text: string;
  timestamp: object;
  type?: string;
}

// RTDB push ids: 20 characters of [-0-9A-Za-z_]
const MESSAGE_ID = /^[-\w]{1,40}$/;
// Only here to keep the path safe
const ROOM_CODE = /^[-\w]{1,20}$/;

function requireRtdb(): NonNullable<ReturnType<typeof rtdb>> {
  const db = rtdb();
  if (!db) throw httpError(503, "Chat not configured");
  return db;
}

function chatText(req: Request): string {
  const text = cleanChatText((req.body as { text?: unknown } | undefined)?.text);
  if (!text) throw httpError(400, `Messages are 1 to ${CHAT_MAX_LENGTH} characters`);
  return censorChatText(text);
}

function registerChatRoutes(app: Express, {
  throttle = createThrottle(),
  roomThrottle = createThrottle(),
  roll = () => Math.floor(Math.random() * 100) + 1,
}: ChatRouteOptions = {}): void {
  app.post("/v2/chat/global", generalWritesLimiter, verifyAuth, route<AuthedRequest>("Failed to send message", async (req, res) => {
    requireUserRow(req);
    const db = requireRtdb();
    const text = chatText(req);
    if (!throttle(req.auth.uid)) {
      throw httpError(429, "You're sending messages too fast");
    }
    const ref = await db.ref(MESSAGES_PATH).push({
      uid: req.auth.uid, username: req.userData.username, text,
      timestamp: admin.database.ServerValue.TIMESTAMP
    });
    res.json({ id: ref.key });
  }));

  app.delete("/v2/chat/global/:id", generalWritesLimiter, verifyAdmin, route<ParamsRequest>("Failed to delete message", async (req, res) => {
    const db = requireRtdb();
    if (!MESSAGE_ID.test(req.params.id)) throw httpError(400, "Invalid message id");
    await db.ref(`${MESSAGES_PATH}/${req.params.id}`).remove();
    res.json({ success: true });
  }));

  // "!roll" is rolled here, so nobody can post a roll they didn't actually get
  app.post("/v2/multiplayer/:code/chat", generalWritesLimiter, verifyAuth, route<AuthedParamsRequest>("Failed to send message", async (req, res) => {
    requireUserRow(req);
    const db = requireRtdb();
    const { code } = req.params;
    if (!ROOM_CODE.test(code)) throw httpError(400, "Invalid room code");
    const text = chatText(req);
    const member = await db.ref(`rooms/${code}/players/${req.auth.uid}`).get();
    if (!member.exists()) throw httpError(403, "You're not in this room");
    if (!roomThrottle(req.auth.uid)) {
      throw httpError(429, "You're sending messages too fast");
    }
    const message: ChatMessage = {
      uid: req.auth.uid, username: req.userData.username, text,
      timestamp: admin.database.ServerValue.TIMESTAMP
    };
    if (text === "!roll") {
      message.type = "system";
      message.text = `rolled ${roll()}`;
    }
    const ref = await db.ref(`rooms/${code}/chat`).push(message);
    res.json({ id: ref.key });
  }));
}

export { registerChatRoutes };
