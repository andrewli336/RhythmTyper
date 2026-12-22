// Firebase Auth + Realtime Database (presence, multiplayer, version signal) + Analytics
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getDatabase, connectDatabaseEmulator } from "firebase/database";
import { FIREBASE_CONFIG } from "../../config";

const app = initializeApp(FIREBASE_CONFIG);

export const auth = getAuth(app);
export const rtdb = getDatabase(app);

// Only a demo- project uses the emulators, so an env file naming a real project never does
const useEmulators = import.meta.env.VITE_FIREBASE_EMULATORS === 'true'
  && FIREBASE_CONFIG.projectId?.startsWith('demo-');
if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
}

// Loaded once the browser is idle, since nothing reads the instance
const startAnalytics = () => {
  import("firebase/analytics")
    .then(({ getAnalytics }) => getAnalytics(app))
    .catch((error) => console.error(error));
};
if (!FIREBASE_CONFIG.measurementId) {
  // No analytics set up (a local or forked build)
} else if (typeof requestIdleCallback === 'function') {
  requestIdleCallback(startAnalytics);
} else {
  setTimeout(startAnalytics, 3000);
}
