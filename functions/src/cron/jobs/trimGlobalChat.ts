// Hourly: delete global chat messages older than we keep them
import { rtdb } from "../../firebaseAdmin";
import { trimOldMessages } from "../../chat/globalChat";

export async function trimGlobalChat(): Promise<void> {
  const db = rtdb();
  if (!db) return;
  const removed = await trimOldMessages(db);
  if (removed) console.log(`cron:trimGlobalChat removed ${removed}`);
}
