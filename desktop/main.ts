// The desktop app: a window on the live site, so it always runs the game the server judges
// It adds what a browser can't: no browser shortcuts mid-map, Discord status, and Google
// sign-in through the player's own browser
import { app, BrowserWindow, Menu, ipcMain, screen, shell, type IpcMainInvokeEvent } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { startDiscord, setDiscordActivity, type Activity } from './discord';

// RHYTHM_TYPER_URL points it at another deployment, or at http://localhost:5173 while developing
const SITE_URL = (process.env.RHYTHM_TYPER_URL || 'https://rhythmtyper.net').replace(/\/$/, '');
const SITE_ORIGIN = new URL(SITE_URL).origin;
const PROTOCOL = 'rhythmtyper';
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;

// One copy at a time, and a rhythmtyper:// link opened on Windows or Linux reaches it as a
// second instance's arguments
if (!app.requestSingleInstanceLock()) app.quit();

// Run unpackaged (npm start), the OS has to be told how to start it
if (process.defaultApp) {
  app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(PROTOCOL);
}

// The menu music starts before the player clicks anything, as it can in an installed app
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win: BrowserWindow | null = null;

// --- Window size and place, kept between launches ---------------------------

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  maximized?: boolean;
  fullscreen?: boolean;
}

const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function loadWindowState(): WindowState {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as Partial<WindowState>;
    if (typeof saved.width !== 'number' || typeof saved.height !== 'number') throw new Error('no size');
    const state = saved as WindowState;
    // A monitor unplugged since would leave the window off screen
    if (typeof state.x === 'number' && typeof state.y === 'number') {
      const { workArea } = screen.getDisplayMatching({ x: state.x, y: state.y, width: state.width, height: state.height });
      const visible = state.x < workArea.x + workArea.width && state.x + state.width > workArea.x
        && state.y < workArea.y + workArea.height && state.y + state.height > workArea.y;
      if (!visible) {
        delete state.x;
        delete state.y;
      }
    }
    return state;
  } catch {
    // First launch, or a file we can't read
    return { width: 1600, height: 900 };
  }
}

function saveWindowState(window: BrowserWindow): void {
  const state: WindowState = {
    ...window.getNormalBounds(),
    maximized: window.isMaximized(),
    fullscreen: window.isFullScreen(),
  };
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch (error) {
    console.error(error);
  }
}

// --- The window ---------------------------------------------------------------

const isSiteUrl = (url: string): boolean => {
  try {
    return new URL(url).origin === SITE_ORIGIN;
  } catch {
    return false;
  }
};

// Only web links leave the app, never another app's scheme a page could name
function openInBrowser(url: string): void {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

function createWindow(): void {
  const state = loadWindowState();
  win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 540,
    title: 'Rhythm Typer',
    backgroundColor: '#1a1a2e',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      // Keeps the song and the game clock running at full speed behind other windows
      backgroundThrottling: false,
    },
  });
  if (state.maximized) win.maximize();
  if (state.fullscreen) win.setFullScreen(true);

  // Links to other sites open in the player's browser, and the window stays on the game
  win.webContents.setWindowOpenHandler(({ url }) => {
    openInBrowser(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isSiteUrl(url)) return;
    event.preventDefault();
    openInBrowser(url);
  });

  win.on('close', () => {
    if (win) saveWindowState(win);
  });
  win.on('closed', () => {
    win = null;
  });

  void win.loadURL(SITE_URL);
}

// Without a reload or close-tab item there's no Ctrl+R, F5 or Ctrl+W to end a map by accident
// Copy and paste need the Edit menu on macOS, and F11 toggles fullscreen everywhere
function buildMenu(): void {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen', accelerator: 'F11' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
  ]));
}

// --- Messages from the page -------------------------------------------------------

// Only the game's own pages may use the bridge, never a page it navigated to
const fromSite = (event: { senderFrame: { origin: string } | null }): boolean =>
  event.senderFrame?.origin === SITE_ORIGIN;

const shortText = (value: unknown): value is string => typeof value === 'string' && value.length <= 128;

ipcMain.on('desktop:activity', (event, activity: unknown) => {
  if (!fromSite(event)) return;
  if (activity === null) {
    setDiscordActivity(null);
    return;
  }
  const { details, state } = (activity ?? {}) as Partial<Activity>;
  if (shortText(details) && shortText(state)) setDiscordActivity({ details, state });
});

// --- Google sign-in through the player's own browser ----------------------------

interface PendingSignIn {
  state: string;
  verifier: string;
  resolve: (result: { code: string; verifier: string }) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let pendingSignIn: PendingSignIn | null = null;

function endSignIn(): PendingSignIn | null {
  const pending = pendingSignIn;
  if (pending) clearTimeout(pending.timer);
  pendingSignIn = null;
  return pending;
}

ipcMain.handle('desktop:google-sign-in', (event: IpcMainInvokeEvent) => {
  if (!fromSite(event)) throw new Error('Not allowed');
  endSignIn()?.reject(new Error('Sign-in started again'));
  // The verifier never leaves the app, and the browser only sees its hash
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(32).toString('base64url');
  return new Promise<{ code: string; verifier: string }>((resolve, reject) => {
    const timer = setTimeout(() => {
      endSignIn()?.reject(new Error('Sign-in timed out'));
    }, SIGN_IN_TIMEOUT_MS);
    pendingSignIn = { state, verifier, resolve, reject, timer };
    void shell.openExternal(`${SITE_URL}/desktop-sign-in?challenge=${challenge}&state=${state}`);
  });
});

// rhythmtyper://sign-in?code=..&state=.., from the sign-in page
function handleProtocolUrl(raw: string): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (url.protocol !== `${PROTOCOL}:` || url.hostname !== 'sign-in') return;
  const code = url.searchParams.get('code');
  // A link the app didn't ask for, or an old one, is ignored
  if (!code || !pendingSignIn || url.searchParams.get('state') !== pendingSignIn.state) return;
  const pending = endSignIn()!;
  pending.resolve({ code, verifier: pending.verifier });
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
}

// macOS hands links over with an event, the others start a second copy with the link as an argument
app.on('open-url', (event, url) => {
  event.preventDefault();
  handleProtocolUrl(url);
});
app.on('second-instance', (_event, argv) => {
  const link = argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
  if (link) handleProtocolUrl(link);
  else if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

// --- Start ---------------------------------------------------------------------------

void app.whenReady().then(() => {
  buildMenu();
  createWindow();
  startDiscord();
  // macOS keeps apps running with no window, and the dock icon opens a new one
  app.on('activate', () => {
    if (!win) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
