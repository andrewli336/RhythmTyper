// Which global chat messages a player hasn't read, compared by push key, which sorts by time
// A player's own messages are never unread

import type { ChatMessage } from './globalChatService';

// What these read from a message
type UnreadMessage = Pick<ChatMessage, 'id' | 'uid'>;

const isNewer = (msg: UnreadMessage, lastReadId: string | null | undefined): boolean => !lastReadId || msg.id > lastReadId;

// Whether the newest message is one the player hasn't seen
export const hasUnread = (latest: UnreadMessage | null | undefined, lastReadId: string | null | undefined, uid: string | null | undefined): boolean => (
  !!latest && latest.uid !== uid && isNewer(latest, lastReadId)
);

// The index of the first unread message, where the divider goes
// -1 when none of the loaded messages has been read, since a divider above them all says nothing
export const firstUnreadIndex = (messages: readonly UnreadMessage[], lastReadId: string | null | undefined, uid: string | null | undefined): number => {
  if (!lastReadId) return -1;
  const index = messages.findIndex(msg => msg.uid !== uid && isNewer(msg, lastReadId));
  return index > 0 ? index : -1;
};
