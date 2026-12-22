import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react';
import type { SessionUser } from '../../../core/services/auth';
import type { NavigationParams, Screen } from '../../../core/navigation/navigationStack';
import { globalChat } from '../../../core/services/globalChatService';
import { firstUnreadIndex } from '../../../core/services/globalChatUnread';
import { useQuery } from '@tanstack/react-query';
import { adminQuery } from '../../../core/query/profile';
import { Icon } from '../Icon';
import { chatSendError } from '../../../lib/utils/chatSendError';
import { CHAT_MAX_LENGTH } from '../../../../shared/textLimits';
import styles from './GlobalChatPanel.module.css';

// Being within this many px of the bottom counts as reading the newest messages
const STICK_TO_BOTTOM_PX = 40;
// How much space to leave above the divider when opening onto it
const DIVIDER_MARGIN_PX = 8;

const formatTime = (timestamp: number | null | undefined) => (timestamp
  ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  : '');

// Every event stops here, because screens below listen on window, and some check bubbled
// clicks against their canvas
const stop = (e: SyntheticEvent) => e.stopPropagation();

interface GlobalChatPanelProps {
  user: SessionUser;
  scaleStyle?: CSSProperties;
  onNavigate: (screen: Screen, data?: NavigationParams) => void;
  onClose: () => void;
}

export default function GlobalChatPanel({ user, scaleStyle, onNavigate, onClose }: GlobalChatPanelProps) {
  const { messages, readAtOpen } = useSyncExternalStore(globalChat.subscribe, globalChat.getSnapshot);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const atBottomRef = useRef(true);
  const dividerRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);
  const dividerIndex = firstUnreadIndex(messages, readAtOpen, user.uid);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const isAdmin = Boolean(useQuery(adminQuery(user.uid)).data?.isAdmin);

  // Opens at the bottom, or at the divider if the unread messages don't fit
  // After that it only follows new messages while scrolled to the bottom
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (!placedRef.current && messages.length > 0) {
      placedRef.current = true;
      const bottom = list.scrollHeight - list.clientHeight;
      const divider = dividerRef.current;
      const target = divider ? Math.min(divider.offsetTop - DIVIDER_MARGIN_PX, bottom) : bottom;
      list.scrollTop = target;
      atBottomRef.current = bottom - target < STICK_TO_BOTTOM_PX;
      return;
    }
    if (atBottomRef.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  const handleScroll = () => {
    const list = listRef.current!;
    atBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < STICK_TO_BOTTOM_PX;
  };

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await globalChat.send(text);
      setDraft('');
      atBottomRef.current = true;
    } catch (err) {
      setError(chatSendError(err as Parameters<typeof chatSendError>[0]));
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    stop(e);
    if (e.key === 'Enter') {
      e.preventDefault();
      void send();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const deleteMessage = async (id: string) => {
    try {
      await globalChat.deleteMessage(id);
    } catch {
      setError("Couldn't delete the message");
    }
  };

  return (
    <div
      className={styles.panel}
      style={scaleStyle}
      onClick={stop}
      onMouseDown={stop}
      onMouseUp={stop}
      onMouseMove={stop}
      onWheel={stop}
      onContextMenu={stop}
      onKeyDown={stop}
      onKeyUp={stop}
    >
      <div className={styles.header}>
        <span className={styles.title}>Global chat</span>
        <button className={styles.closeButton} onClick={onClose} title="Close (Esc)">
          <Icon name="close" size="1.1em" />
        </button>
      </div>

      <div className={styles.messages} ref={listRef} onScroll={handleScroll}>
        {messages.length === 0 && <div className={styles.empty}>No messages yet</div>}
        {messages.map((msg, i) => (
          <Fragment key={msg.id}>
            {i === dividerIndex && (
              <div className={styles.unreadDivider} ref={dividerRef}>
                <span>New</span>
              </div>
            )}
            <div className={styles.message}>
              <span className={styles.time}>{formatTime(msg.timestamp)}</span>
              <span
                className={styles.username}
                onClick={() => { onClose(); onNavigate('profile', { userId: msg.uid }); }}
              >
                {msg.username}
              </span>
              <span className={styles.text}>{msg.text}</span>
              {isAdmin && (
                <button className={styles.deleteButton} onClick={() => deleteMessage(msg.id)} title="Delete message">
                  <Icon name="trash" size="1em" />
                </button>
              )}
            </div>
          </Fragment>
        ))}
      </div>

      {error && <div className={styles.error}>{error}</div>}
      <input
        ref={inputRef}
        className={styles.input}
        type="text"
        placeholder="Type something..."
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        maxLength={CHAT_MAX_LENGTH}
        readOnly={sending}
      />
    </div>
  );
}
