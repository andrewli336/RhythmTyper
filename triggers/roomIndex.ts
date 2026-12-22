// The logic behind the multiplayer triggers
// `roomIndex/{code}` is the lobby's summary, so people browsing don't download
// every room's chat and live scores

import type { database } from "firebase-admin";

type Database = Pick<database.Database, "ref">;

// A player's entry in a room, whose name and picture the lobby shows
export interface PlayerEntry {
  username?: string;
  profilePictureUrl?: string | null;
  [field: string]: unknown;
}

interface RoomMap {
  songName?: string;
  difficultyName?: string;
}

// A room gets deleted when its last player leaves, and it drops off the lobby too
async function cleanupRoomIfEmpty(db: Database, roomCode: string): Promise<boolean> {
  const remaining = await db.ref(`rooms/${roomCode}/players`).once("value");
  if (remaining.exists()) return false;
  await db.ref(`rooms/${roomCode}`).remove();
  await db.ref(`roomIndex/${roomCode}`).remove();
  return true;
}

async function syncRoomIndex(db: Database, roomCode: string): Promise<void> {
  const room = db.ref(`rooms/${roomCode}`);
  const [name, status, host, mapSnap, players] = await Promise.all(
    ["name", "status", "host", "map", "players"].map((k) => room.child(k).once("value")));
  const indexRef = db.ref(`roomIndex/${roomCode}`);

  if (!status.exists() || status.val() === "closed" || !players.exists()) {
    await indexRef.remove();
    return;
  }
  const summary: Record<string, { username: string; profilePictureUrl: string | null }> = {};
  players.forEach((p) => {
    const v: PlayerEntry = p.val() || {};
    summary[p.key!] = { username: v.username || "Player", profilePictureUrl: v.profilePictureUrl || null };
  });
  const map: RoomMap | null = mapSnap.val();
  await indexRef.set({
    name: name.val() || "Unnamed Room",
    status: status.val(),
    host: host.val() || null,
    players: summary,
    map: map ? { songName: map.songName || null, difficultyName: map.difficultyName || null } : null,
  });
}

// Ready and status change every round, so only a join, leave, or new name or picture updates it
function playerSummaryChanged(before: PlayerEntry | null, after: PlayerEntry | null): boolean {
  return !(before && after && before.username === after.username &&
    before.profilePictureUrl === after.profilePictureUrl);
}

export { cleanupRoomIfEmpty, syncRoomIndex, playerSummaryChanged };
