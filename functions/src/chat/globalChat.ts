// Players read global chat straight from the RTDB, but every write comes through here so bans
// and the rate limit apply
import type { Database } from "firebase-admin/database";
import { CHAT_MAX_LENGTH } from "../../../shared/textLimits";

const MESSAGES_PATH = "globalChat/messages";
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const TRIM_BATCH = 500;

// Control characters and bidi overrides, but not zero-width joiners, which emoji need
const STRIP = /[\p{Cc}‪-‮⁦-⁩]/gu;

function cleanChatText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const cleaned = text.replace(STRIP, " ").replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length > CHAT_MAX_LENGTH) return null;
  return cleaned;
}

// In memory, since there's only one API process, and a refused message doesn't count
function createThrottle({ minGapMs = 1000, burst = 5, windowMs = 15000 }: { minGapMs?: number; burst?: number; windowMs?: number } = {}): (uid: string, now?: number) => boolean {
  const sent = new Map<string, number[]>(); // uid -> the times they sent a message, oldest first
  return function allow(uid: string, now = Date.now()): boolean {
    const recent = (sent.get(uid) || []).filter((t) => now - t < windowMs);
    const tooSoon = recent.length > 0 && now - recent[recent.length - 1] < minGapMs;
    if (tooSoon || recent.length >= burst) {
      sent.set(uid, recent);
      return false;
    }
    recent.push(now);
    sent.set(uid, recent);
    return true;
  };
}

// Needs ".indexOn": ["timestamp"] in database.rules.json
async function trimOldMessages(db: Database, now = Date.now()): Promise<number> {
  const messages = db.ref(MESSAGES_PATH);
  let removed = 0;
  for (;;) {
    const snap = await messages.orderByChild("timestamp")
      .endAt(now - RETENTION_MS).limitToFirst(TRIM_BATCH).once("value");
    const updates: Record<string, null> = {};
    snap.forEach((child) => { updates[child.key!] = null; });
    const count = Object.keys(updates).length;
    if (count === 0) return removed;
    await messages.update(updates);
    removed += count;
    if (count < TRIM_BATCH) return removed;
  }
}

export {
  MESSAGES_PATH,
  cleanChatText, createThrottle, trimOldMessages,
};
