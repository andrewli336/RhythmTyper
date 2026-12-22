import { useCallback, useEffect, useRef, useState } from 'react';
import { multiplayerService } from '../../../core/services/multiplayerService';
import { chatSendError } from '../../../lib/utils/chatSendError';
import { s } from '../../uiScaling';
import { CHAT_MAX_LENGTH } from '../../../../shared/textLimits';
import styles from './MultiplayerRoom.module.css';
import type { Dispatch, KeyboardEvent, SetStateAction } from 'react';
import type { RoomChatEntry } from '../../../core/services/multiplayer/roomData';

interface RoomChatProps {
  chatMessages: readonly RoomChatEntry[];
  chatInput: string;
  setChatInput: Dispatch<SetStateAction<string>>;
  isCountingDown: boolean;
}

// Messages and draft live on the room screen so they survive the unmount for the results overlay
export default function RoomChat({ chatMessages, chatInput, setChatInput, isCountingDown }: RoomChatProps) {
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  // A remount starts scrolled to the top, and the effect below won't scroll it down again
  // This must stay a useCallback, because an inline ref would reattach and pull the player
  // to the bottom on every render
  const chatBottomMountRef = useCallback((el: HTMLDivElement | null) => {
    chatBottomRef.current = el;
    el?.scrollIntoView({ block: 'end' });
  }, []);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ block: 'end' });
  }, [chatMessages]);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  // The server fills in the sender, censors the text and handles "!roll"
  // If the server refuses the message, the draft is kept
  const handleSendMessage = async () => {
    const text = chatInput.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await multiplayerService.sendMessage(text);
      setChatInput('');
    } catch (err) {
      setError(chatSendError(err as Parameters<typeof chatSendError>[0]));
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleChatKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  // Stops events reaching canvas hit-testing, since the chat can overlap the action buttons
  return (
    <div className={styles.chatSection}
      onClick={e => e.stopPropagation()}
      onMouseMove={e => e.stopPropagation()}
      onContextMenu={e => e.stopPropagation()}
      style={{
      bottom: s(16), right: s(16), width: s(360),
      opacity: isCountingDown ? 0.15 : 1,
      pointerEvents: isCountingDown ? 'none' : 'auto',
    }}>
      <div className={styles.chatMessages} style={{ maxHeight: s(590), padding: s(10), gap: s(3) }}>
        {chatMessages.map(msg => (
          <div key={msg.id} className={styles.chatMessage} style={{ fontSize: s(17) }}>
            {msg.type === 'system' ? (
              <span className={styles.chatSystem}>{msg.username} {msg.text}</span>
            ) : (
              <>
                <span className={styles.chatUsername} style={{ marginRight: s(6) }}>{msg.username}</span>
                <span className={styles.chatText}>{msg.text}</span>
              </>
            )}
          </div>
        ))}
        <div ref={chatBottomMountRef} />
      </div>
      {error && <div className={styles.chatError} style={{ fontSize: s(14), padding: `${s(4)}px ${s(2)}px` }}>{error}</div>}
      <input
        ref={inputRef}
        className={styles.chatInput}
        style={{ padding: `${s(12)}px ${s(16)}px`, fontSize: s(16), borderRadius: s(6) }}
        type="text"
        placeholder="Type something..."
        value={chatInput}
        onChange={e => setChatInput(e.target.value)}
        onKeyDown={handleChatKeyDown}
        maxLength={CHAT_MAX_LENGTH}
        readOnly={sending}
      />
    </div>
  );
}
