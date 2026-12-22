// Global chat, read from the realtime database and sent through the API,
// since clients can't write to the database
// It lives at module level so it outlasts each screen's TopBar, and loads on sign-in so the
// unread dot is right straight away
// `readAtOpen` is where the player had read up to when the panel opened, for the "new" divider,
// while `lastReadId` keeps moving as they read
import { rtdb } from './firebase';
import { ref, query, limitToLast, onValue, type Unsubscribe } from 'firebase/database';
import api from './api';
import { hasUnread } from './globalChatUnread';
import type { ChatSendResponse } from './apiMethods/social';

// globalChat/messages/{pushKey}, which only the server writes, with the push key as `id`
export interface ChatMessage {
  id: string;
  uid: string;
  username: string;
  text: string;
  timestamp: number;
}

interface GlobalChatState {
  messages: ChatMessage[];
  open: boolean;
  lastReadId: string | null;
  readAtOpen: string | null;
  unread: boolean;
}

type Listener = () => void;
type MessagesListener = (messages: ChatMessage[]) => void;

interface GlobalChat {
  subscribe(listener: Listener): () => void;
  getSnapshot: () => GlobalChatState;
  connect(uid: string | null): void;
  listen(onMessages: MessagesListener): Unsubscribe;
  setOpen(open: boolean): void;
  send: (text: string) => Promise<ChatSendResponse>;
  deleteMessage: (id: string) => Promise<{ success: true }>;
  // Dev only (see below)
  demo?: (count?: number, unread?: number) => string;
}

declare global {
  interface Window {
    __globalChat?: GlobalChat;
  }
}

const SHOWN = 100;
const readKey = (uid: string | null): string => `globalChat.lastRead.${uid}`;

let state: GlobalChatState = { messages: [], open: false, lastReadId: null, readAtOpen: null, unread: false };
let connectedUid: string | null = null;
let unsubscribe: Unsubscribe | null = null;
// Off in the dev demo, so its fake ids never reach the real read position
let persistRead = true;
const listeners = new Set<Listener>();

const emit = (patch: Partial<GlobalChatState>): void => {
  const next = { ...state, ...patch };
  next.unread = !next.open && hasUnread(next.messages[next.messages.length - 1], next.lastReadId, connectedUid);
  state = next;
  listeners.forEach(listener => listener());
};

const loadLastRead = (uid: string | null): string | null => {
  try {
    return uid ? localStorage.getItem(readKey(uid)) : null;
  } catch {
    return null;
  }
};

// Marks everything up to `id` as read, and returns the patch to emit
const readUpTo = (id: string | undefined): Partial<GlobalChatState> => {
  if (!id || (state.lastReadId && id <= state.lastReadId)) return {};
  if (!persistRead) return { lastReadId: id };
  try {
    localStorage.setItem(readKey(connectedUid), id);
  } catch {
    // Private mode, so the read state only lasts the session
  }
  return { lastReadId: id };
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (connectedUid && e.key === readKey(connectedUid) && e.newValue && e.newValue > (state.lastReadId || '')) {
      emit({ lastReadId: e.newValue });
    }
  });
}

export const globalChat: GlobalChat = {
  subscribe(listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },

  getSnapshot: () => state,

  // null signs out of it and clears it
  connect(uid) {
    if (uid === connectedUid) return;
    unsubscribe?.();
    unsubscribe = null;
    connectedUid = uid;
    emit({ messages: [], open: false, lastReadId: loadLastRead(uid), readAtOpen: null });
    if (uid) {
      unsubscribe = globalChat.listen((messages) => {
        emit({ messages, ...(state.open ? readUpTo(messages[messages.length - 1]?.id) : {}) });
      });
    }
  },

  // The newest messages, oldest first, as a property so a browser check can feed it without Firebase
  listen(onMessages) {
    const recent = query(ref(rtdb, 'globalChat/messages'), limitToLast(SHOWN));
    return onValue(recent, (snapshot) => {
      const messages: ChatMessage[] = [];
      // Push keys sort by time
      snapshot.forEach((child) => {
        messages.push({ id: child.key!, ...child.val() as Omit<ChatMessage, 'id'> });
      });
      onMessages(messages);
    }, (error) => console.error(error));
  },

  setOpen(open) {
    if (open && !state.open) {
      emit({ open, readAtOpen: state.lastReadId, ...readUpTo(state.messages[state.messages.length - 1]?.id) });
    } else {
      emit({ open });
    }
  },

  send: (text) => api.sendGlobalChatMessage(text),

  deleteMessage: (id) => api.deleteGlobalChatMessage(id),
};

// Dev only: __globalChat.demo() fills the panel with fake messages, and a reload brings back
// the real chat
// It's on window because a dynamic import can load a second copy during hot reload
if (import.meta.env.DEV) {
  window.__globalChat = globalChat;
  globalChat.demo = (count = 25, unread = 5) => {
    const names = ['Alice', 'Bob', 'Carol'];
    const now = Date.now();
    const fake: ChatMessage[] = Array.from({ length: count }, (_, i) => ({
      id: `-demo${String(i).padStart(4, '0')}`,
      uid: `demo-${i % 3}`,
      username: names[i % 3],
      text: i % 7 === 3
        ? 'a longer message to see how wrapping looks when someone writes a full sentence or two'
        : `message ${i}`,
      timestamp: now - (count - i) * 60000,
    }));
    const uid = connectedUid || 'demo-me';
    const wasOpen = state.open;
    persistRead = false;
    globalChat.listen = (onMessages) => { onMessages(fake); return () => {}; };
    globalChat.connect(null);
    globalChat.connect(uid);
    emit({ lastReadId: fake[count - unread - 1]?.id || null });
    if (wasOpen) globalChat.setOpen(true);
    return `${count} fake messages loaded, ${unread} unread; open the chat from the top bar`;
  };
}
