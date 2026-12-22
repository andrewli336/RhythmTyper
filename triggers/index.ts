// The multiplayer RTDB triggers deployed to Cloud Functions
// Never rename an export, because Firebase identifies a deployed function by its name
import { setGlobalOptions } from "firebase-functions/v2";
import { onValueDeleted, onValueWritten } from "firebase-functions/v2/database";
import admin from "firebase-admin";
import { cleanupRoomIfEmpty, syncRoomIndex, playerSummaryChanged, type PlayerEntry } from "./roomIndex";

// This has to run before the trigger factories below
setGlobalOptions({
  region: "us-central1",
  memory: "1GiB",
  timeoutSeconds: 540,
});

// Named explicitly because the emulator's config points at a database named after the
// project, which the app never writes to
const project = process.env.GCLOUD_PROJECT;
if (!project) throw new Error("GCLOUD_PROJECT is not set");
const instance = `${project}-default-rtdb`;
if (!admin.apps.length) admin.initializeApp({ databaseURL: `https://${instance}.firebaseio.com` });
const db = () => admin.database();

export const cleanupEmptyRoom = onValueDeleted(
  { ref: "rooms/{roomCode}/players/{uid}", instance },
  async (event) => {
    const { roomCode } = event.params;
    if (await cleanupRoomIfEmpty(db(), roomCode)) console.log(`Deleted empty room ${roomCode}`);
  });

// One trigger per child, since one on the whole room would fire on every liveScores write
const onRoomField = (field: "name" | "status" | "host" | "map") => onValueWritten(
  { ref: `rooms/{roomCode}/${field}`, instance },
  (event) => syncRoomIndex(db(), event.params.roomCode));

export const indexRoomName = onRoomField("name");
export const indexRoomStatus = onRoomField("status");
export const indexRoomHost = onRoomField("host");
export const indexRoomMap = onRoomField("map");

export const indexRoomPlayer = onValueWritten(
  { ref: "rooms/{roomCode}/players/{uid}", instance },
  async (event) => {
    const before: PlayerEntry | null = event.data.before.val();
    const after: PlayerEntry | null = event.data.after.val();
    if (!playerSummaryChanged(before, after)) return;
    await syncRoomIndex(db(), event.params.roomCode);
  });
