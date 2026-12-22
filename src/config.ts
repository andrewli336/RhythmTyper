// Where this build points: the API, the file CDN and the Firebase project
// They come from the VITE_* variables listed in .env.example
// In dev they're read from .env, and .env.local overrides it
declare global {
  interface ImportMetaEnv {
    readonly VITE_API_URL?: string;
    readonly VITE_CDN_URL?: string;
    readonly VITE_FIREBASE_API_KEY?: string;
    readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
    readonly VITE_FIREBASE_DATABASE_URL?: string;
    readonly VITE_FIREBASE_PROJECT_ID?: string;
    readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
    readonly VITE_FIREBASE_APP_ID?: string;
    readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  }
}

interface FirebaseConfig {
  apiKey?: string;
  authDomain?: string;
  databaseURL?: string;
  projectId?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

const env = import.meta.env;

export const API_URL: string = env.VITE_API_URL || 'http://localhost:3000';
// The community server, where maps get ranked and players get help
export const DISCORD_INVITE_URL = 'https://discord.gg/mgrE9Raf6Y';
export const GITHUB_URL = 'https://github.com/andrewli336/RhythmTyper';

export const CDN_URL: string = (env.VITE_CDN_URL || '').replace(/\/$/, '');

export const FIREBASE_CONFIG: FirebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL, projectId: env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID, measurementId: env.VITE_FIREBASE_MEASUREMENT_ID
};
