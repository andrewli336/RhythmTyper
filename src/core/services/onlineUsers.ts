// The shape and order of the TopBar's online list, built on shared/presence.ts
// It has no Firebase code, so it's easy to test
import { freshPresenceEntries } from '../../../shared/presence';

// presence/{uid} as presenceServiceRtdb writes it, though any client might have written it
interface PresenceEntry {
  userId?: string;
  username?: string;
  country?: string | null;
  globalRank?: number | null;
  profilePictureUrl?: string | null;
  status?: string;
  lastSeen?: number;
}

export interface OnlineUser {
  uid: string;
  username: string;
  country: string | null;
  globalRank: number | null;
  profilePictureUrl: string | null;
}

// Global rank ascending, unranked last, and name breaks ties
function compareOnlineUsers(a: OnlineUser, b: OnlineUser): number {
  if (a.globalRank && b.globalRank) return a.globalRank - b.globalRank;
  if (a.globalRank) return -1;
  if (b.globalRank) return 1;
  return a.username.localeCompare(b.username);
}

// The presence/ snapshot as the sorted list of players online at serverNowMs
export function toOnlineUsers(presence: unknown, serverNowMs: number): OnlineUser[] {
  return (freshPresenceEntries(presence, serverNowMs) as [string, PresenceEntry][])
    .map(([uid, entry]) => ({
      uid,
      username: entry.username || 'User',
      country: entry.country || null,
      globalRank: entry.globalRank || null,
      profilePictureUrl: entry.profilePictureUrl || null,
    }))
    .sort(compareOnlineUsers);
}
