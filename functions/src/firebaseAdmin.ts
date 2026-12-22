// The credentialed Firebase app for RTDB and account deletion (the key needs an Auth role),
// or null if it isn't set up
import admin from "firebase-admin";
import { FIREBASE_PROJECT_ID } from "./config";

let app: admin.app.App | null = null;
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
  // Local development against the Firebase emulators, so no key is needed
  app = admin.initializeApp({
    projectId: FIREBASE_PROJECT_ID,
    databaseURL: `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}?ns=${FIREBASE_PROJECT_ID}-default-rtdb`,
  }, "credentialed");
} else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && process.env.FIREBASE_DATABASE_URL) {
  try {
    app = admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    }, "credentialed");
  } catch (error) {
    console.error(error);
  }
}

export const rtdb = () => (app ? app.database() : null);
export const authAdmin = () => (app ? app.auth() : null);
