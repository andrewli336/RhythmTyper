// A room's `status`, which only its host writes
// 'countdown' lasts for the whole round, until the host takes the room back to waiting
//
//   waiting ──start──► countdown ──cancel / back──► waiting

// 'closed' and 'kicked' only exist on this client: closing a room deletes it
export type RoomStatus = 'waiting' | 'countdown' | 'closed' | 'kicked';

type RoomStatusEvent = 'start' | 'cancel' | 'back';

const TRANSITIONS: Partial<Record<RoomStatus, Partial<Record<RoomStatusEvent, RoomStatus>>>> = {
  waiting: { start: 'countdown' },
  countdown: { cancel: 'waiting', back: 'waiting' },
};

// `status` is missing before the room has loaded
type MaybeStatus = RoomStatus | null | undefined;

export function nextRoomStatus(status: MaybeStatus, event: RoomStatusEvent): MaybeStatus {
  return TRANSITIONS[status as RoomStatus]?.[event] ?? status;
}

export const roomCan = (status: MaybeStatus, event: RoomStatusEvent): boolean => nextRoomStatus(status, event) !== status;

// A round is going on, so the lobby shows the room as playing
export const inRound = (status: MaybeStatus): boolean => status === 'countdown';

// Who takes over as host: the first to join besides `leaving`, or null if nobody's left
export function nextHost(players: Record<string, { joinedAt?: number }>, leaving?: string | null): string | null {
  const remaining = Object.keys(players).filter(uid => uid !== leaving)
    .sort((a, b) => (players[a]!.joinedAt || 0) - (players[b]!.joinedAt || 0));
  return remaining[0] ?? null;
}
