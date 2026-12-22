// The app's back stack mirrored onto window.history, and the ONLY module allowed pushState/go
//   history.state  { idx, key, screen }     survives a reload
//   entries[]      { screen, params, view } in memory, gone on reload
// params must NOT go into history.state, since a whole map object hits DataCloneError

// Every screen App.tsx can show (currentScreen)
export type Screen =
  | 'menu' | 'browse' | 'mapSelection' | 'mapInfo' | 'loading' | 'game' | 'editor'
  | 'profile' | 'scoreDetails' | 'leaderboards'
  | 'multiplayerLobby' | 'multiplayerRoom';

// What a screen is opened with, where the ids make up its URL and extra fields stay in memory
export interface NavigationParams {
  userId?: string;
  scoreId?: string;
  mapsetId?: string;
  map?: { mapsetId?: string } | null;
  roomCode?: string;
  multiplayerRoomCode?: string | null;
  sort?: string;
  country?: string;
  page?: number;
  [key: string]: unknown;
}

// State a screen saves on its entry to restore on Back (scroll position, ...)
type NavigationView = Record<string, unknown>;

interface NavigationEntry {
  screen: Screen;
  params: NavigationParams | null;
  view: NavigationView | null;
}

interface NavigationSnapshot {
  screen: Screen;
  params: NavigationParams | null;
}

// What we write to window.history.state
interface HistoryState {
  idx: number;
  key: string;
  screen: Screen;
}

const SESSION_KEY = Math.random().toString(36).slice(2, 10);
const MAX_ENTRIES = 50;

type TransientScreen = 'loading' | 'game';
const TRANSIENT_SCREENS: ReadonlySet<Screen> = new Set<Screen>(['loading', 'game']);

// Where "up" goes with nothing to pop (a cold deep link), the menu for every other screen
const SCREEN_PARENT: Partial<Record<Screen, Screen>> = {
  mapInfo: 'browse',
  scoreDetails: 'profile',
  multiplayerRoom: 'multiplayerLobby',
};

export function parentOf(screen: Screen | null | undefined): Screen {
  return SCREEN_PARENT[screen as Screen] ?? 'menu';
}

// A map page's mapset id, where old shared /beatmap/{id} links still open (as /map/{id})
const MAP_PATH = /^\/(?:map|beatmap)\/(.+)$/;
export const mapsetIdFromPath = (pathname: string): string | null => pathname.match(MAP_PATH)?.[1] ?? null;

// [path, screen, the param the path's id goes into]
const ID_ROUTES: readonly (readonly [RegExp, Screen, keyof NavigationParams & string])[] = [
  [/^\/user\/(.+)$/, 'profile', 'userId'],
  [/^\/score\/(.+)$/, 'scoreDetails', 'scoreId'],
  [MAP_PATH, 'mapInfo', 'mapsetId'],
  [/^\/multiplayer\/(.+)$/, 'multiplayerRoom', 'roomCode'],
];
const PLAIN_ROUTES = new Map<string, Screen>([
  ['/multiplayer', 'multiplayerLobby'], ['/profile', 'profile'], ['/browse', 'browse'], ['/editor', 'editor'],
]);

function resolveUrl(): NavigationSnapshot {
  const { pathname, search } = window.location;
  for (const [path, screen, param] of ID_ROUTES) {
    const id = pathname.match(path)?.[1];
    if (id) return { screen, params: { [param]: id } };
  }
  if (PLAIN_ROUTES.has(pathname)) return { screen: PLAIN_ROUTES.get(pathname)!, params: null };

  if (pathname === '/leaderboards' || pathname === '/leaderboards/plays') {
    const q = new URLSearchParams(pathname === '/leaderboards/plays' ? 'sort=topPlays' : search);
    return {
      screen: 'leaderboards',
      params: {
        sort: q.get('sort') || 'totalPP',
        country: q.get('country') || 'all',
        page: Number(q.get('page')) || 1
      }
    };
  }

  return { screen: 'menu', params: null };
}

// null means this screen doesn't have a URL
function urlFor(screen: Screen, params: NavigationParams | null): string | null {
  switch (screen) {
    case 'profile':
      return params?.userId ? `/user/${params.userId}` : '/profile';
    case 'scoreDetails':
      return params?.scoreId ? `/score/${params.scoreId}` : null;
    case 'mapInfo': {
      const id = params?.map?.mapsetId || params?.mapsetId;
      return id ? `/map/${id}` : null;
    }
    case 'mapSelection':
      return params?.multiplayerRoomCode ? `/multiplayer/${params.multiplayerRoomCode}` : '/';
    case 'browse':
      return '/browse';
    case 'editor':
      return '/editor';
    case 'multiplayerLobby':
      return '/multiplayer';
    case 'multiplayerRoom':
      return params?.roomCode ? `/multiplayer/${params.roomCode}` : null;
    case 'leaderboards': {
      const q = new URLSearchParams();
      if (params?.sort && params.sort !== 'totalPP') q.set('sort', params.sort);
      if (params?.country && params.country !== 'all') q.set('country', params.country);
      if (params?.page && params.page > 1) q.set('page', String(params.page));
      const qs = q.toString();
      return '/leaderboards' + (qs ? `?${qs}` : '');
    }
    case 'menu':
      return '/';
    default:
      return null;
  }
}

type NavigationListener = () => void;

class NavigationStack {
  entries: (NavigationEntry | undefined)[];
  baseIdx: number;
  currentIdx: number;
  suppressCount: number;
  initialized: boolean;
  transient: TransientScreen | null;
  listeners: Set<NavigationListener>;
  snapshot: NavigationSnapshot;

  constructor() {
    this.entries = [];
    this.baseIdx = 0;
    this.currentIdx = 0;
    // Popstates we caused, counted since a timer can't tell ours from the player's
    this.suppressCount = 0;
    this.initialized = false;
    // loading/gameplay have no URL, since Back onto loading would go straight into gameplay
    this.transient = null;
    this.listeners = new Set();
    this.snapshot = { screen: 'menu', params: null };
  }

  subscribe(listener: NavigationListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  // Has to stay the same object between changes, otherwise useSyncExternalStore loops
  getSnapshot(): NavigationSnapshot {
    return this.snapshot;
  }

  // Never call this from setView, which the scroll listener calls every frame
  _emit() {
    const entry = this.current();
    this.snapshot = {
      screen: this.transient || entry?.screen || 'menu',
      params: entry?.params || null
    };
    this.listeners.forEach(listener => listener());
  }

  init(): NavigationEntry | null {
    if (this.initialized) return this.current();
    this.initialized = true;

    const state = window.history.state as Partial<HistoryState> | null;
    // Entries pushed before boot (or by another tab or session) aren't ours
    this.baseIdx = typeof state?.idx === 'number' ? state.idx : 0;
    this.currentIdx = this.baseIdx;

    const { screen, params } = resolveUrl();
    this.entries = [{ screen, params, view: null }];
    this._writeState('replace', screen, urlFor(screen, params));
    this._emit();
    return this.current();
  }

  _writeState(mode: 'push' | 'replace', screen: Screen, url: string | null) {
    const state: HistoryState = { idx: this.currentIdx, key: SESSION_KEY, screen };
    const target = url ?? (window.location.pathname + window.location.search);
    if (mode === 'push') window.history.pushState(state, '', target);
    else window.history.replaceState(state, '', target);
  }

  _slot() {
    return this.currentIdx - this.baseIdx;
  }

  current(): NavigationEntry | null {
    return this.entries[this._slot()] || null;
  }

  canGoBack(): boolean {
    return this.currentIdx > this.baseIdx;
  }

  depth(): number {
    return this.currentIdx - this.baseIdx + 1;
  }

  screens(): (Screen | undefined)[] {
    return this.entries.map(e => e && e.screen);
  }

  isTransient(): TransientScreen | null {
    return this.transient;
  }

  push(screen: Screen, params: NavigationParams | null = null): NavigationEntry | null {
    if (TRANSIENT_SCREENS.has(screen)) {
      this.transient = screen as TransientScreen;
      this._emit();
      return this.current();
    }
    this.transient = null;

    const top = this.current();
    // The same target again adds no entry, or one Back would look like it does nothing
    if (top && top.screen === screen && sameTarget(top, screen, params)) {
      return this.replace(screen, params);
    }

    this.currentIdx += 1;
    const slot = this._slot();
    this.entries.length = slot; // Drop any forward entries we just made invalid
    this.entries[slot] = { screen, params, view: null };

    if (this.entries.length > MAX_ENTRIES) {
      const drop = this.entries.length - MAX_ENTRIES;
      this.entries.splice(0, drop);
      this.baseIdx += drop;
    }

    this._writeState('push', screen, urlFor(screen, params));
    this._emit();
    return this.current();
  }

  replace(screen: Screen, params: NavigationParams | null = null): NavigationEntry | null {
    const slot = this._slot();
    const prev = this.entries[slot];
    this.entries[slot] = { screen, params, view: prev ? prev.view : null };
    this._writeState('replace', screen, urlFor(screen, params));
    this._emit();
    return this.current();
  }

  replaceParams(patch: NavigationParams): NavigationEntry | null {
    const entry = this.current();
    if (!entry) return null;
    return this.replace(entry.screen, { ...entry.params, ...patch });
  }

  setView(view: NavigationView) {
    const entry = this.current();
    if (entry) entry.view = { ...entry.view, ...view };
  }

  getView(): NavigationView | null {
    return this.current()?.view || null;
  }

  // false with nothing of ours behind, since history.back() would leave the site
  back(): boolean {
    if (!this.canGoBack()) return false;
    window.history.back();
    return true;
  }

  prune(predicate: (entry: NavigationEntry) => boolean) {
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry && predicate(entry)) {
        // Keep the slot (history indices can't change) and only change where it goes
        this.entries[i] = { screen: parentOf(entry.screen), params: null, view: null };
      }
    }
  }

  // popstate can't be cancelled, so move forward again and swallow the popstate that causes
  undoPop() {
    this.suppressCount += 1;
    window.history.go(1);
  }

  // Returns null if the event was one of ours and should be ignored
  handlePopState(event: PopStateEvent, canProceed?: (() => boolean) | null): NavigationEntry | null {
    // Check suppression FIRST, or our own undo asks twice and swallows the player's next Back
    if (this.suppressCount > 0) {
      this.suppressCount -= 1;
      return null;
    }

    // Back is ignored mid-song, otherwise GameScreen unmounts with the engine and audio still running
    if (this.transient || (canProceed && !canProceed())) {
      this.undoPop();
      return null;
    }

    const state = event.state as Partial<HistoryState> | null;

    // Not ours (a reload, a duplicated tab, a restored session), so rebuild from the URL
    if (!state || state.key !== SESSION_KEY || typeof state.idx !== 'number') {
      const resolved = resolveUrl();
      this.baseIdx = 0;
      this.currentIdx = 0;
      this.entries = [{ screen: resolved.screen, params: resolved.params, view: null }];
      this._writeState('replace', resolved.screen, null);
      this.transient = null;
      this._emit();
      return this.current();
    }

    this.currentIdx = state.idx;
    this.transient = null;
    const entry = this.entries[this._slot()];
    if (entry) {
      this._emit();
      return entry;
    }

    // Our entry, but trimmed off the stack by MAX_ENTRIES, so rebuild it
    // The menu and song select share the URL '/', so state.screen tells them apart
    const resolved = resolveUrl();
    const rebuilt: NavigationEntry = { screen: state.screen || resolved.screen, params: resolved.params, view: null };
    // Older than anything kept, so start the stack again from it
    if (state.idx < this.baseIdx) {
      this.baseIdx = state.idx;
      this.entries = [rebuilt];
    } else {
      this.entries[this._slot()] = rebuilt;
    }
    this._emit();
    return rebuilt;
  }
}

function sameTarget(top: NavigationEntry, screen: Screen, params: NavigationParams | null): boolean {
  if (urlFor(top.screen, top.params) !== urlFor(screen, params)) return false;
  // mapInfo uses one URL per mapset but carries different payloads
  const idOf = (p: NavigationParams | null) => p?.userId || p?.scoreId || p?.roomCode || p?.map?.mapsetId || p?.mapsetId || null;
  return idOf(top.params) === idOf(params);
}

const navigationStack = new NavigationStack();
export default navigationStack;
