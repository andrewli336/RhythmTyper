// The desktop app's bridge, which desktop/preload.ts puts on window, or null in a browser
// Keep this shape the same as the one in desktop/preload.ts

// What Discord shows under "Playing Rhythm Typer"
interface DesktopActivity {
  details: string;
  state: string;
}

interface DesktopBridge {
  setActivity(activity: DesktopActivity | null): void;
  // Opens the player's browser to sign in with Google, and resolves with what the app needs
  // to finish signing in, or rejects if the player doesn't finish
  googleSignIn(): Promise<{ code: string; verifier: string }>;
}

declare global {
  interface Window {
    rhythmTyperDesktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | null =
  typeof window !== 'undefined' ? window.rhythmTyperDesktop ?? null : null;
