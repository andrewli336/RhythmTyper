// What a write makes out of date, called by the API client's write methods
import { queryClient } from './queryClient';
import { keys } from './keys';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import { browseKey, commentsKey, filtersOf } from './mapWrites';
import type { Query } from '@tanstack/react-query';
import type { QueryId } from './keys';

// Every board: global, country, top plays, and each map's board
export function invalidateBoards() {
  void queryClient.invalidateQueries({ queryKey: keys.leaderboard() });
  void queryClient.invalidateQueries({
    predicate: (q) => q.queryKey[0] === 'map' && q.queryKey[2] === 'board',
  });
}

export function invalidateMap(mapsetId?: QueryId) {
  if (mapsetId) void queryClient.invalidateQueries({ queryKey: keys.map(mapsetId) });
  else void queryClient.invalidateQueries({ queryKey: keys.maps() });
}

export function invalidateUser(uid: QueryId) {
  if (uid) void queryClient.invalidateQueries({ queryKey: keys.user(uid) });
}

// Every player's favourites list, since a toggle adds or removes one of its maps
export function invalidateFavoriteLists() {
  void queryClient.invalidateQueries({
    queryKey: browseKey(),
    predicate: (q) => Boolean(filtersOf(q).favoritesOf),
  });
}

export function invalidateComments(mapsetId: QueryId) {
  void queryClient.invalidateQueries({ queryKey: commentsKey(mapsetId) });
}

// Every map's comments, since a stale `liked` flag would make the next toggle unlike
export function invalidateAllComments() {
  void queryClient.invalidateQueries({
    predicate: (q) => q.queryKey[0] === 'map' && q.queryKey[2] === 'comments',
  });
}

const isAccount = (q: Query) => q.queryKey[0] === 'user' && q.queryKey[2] === 'account';

// When the viewer changes, clear everything except the account rows, which are kept per player
// This reset fires while Firebase restores a session, and cancelling the account fetch
// then would sign the player out
export function resetForViewer() {
  queryClient.removeQueries({ predicate: (q) => !isAccount(q) });
}

// After a full status sync, any map's status may have changed, which resets its board and tabs
eventBus.on(EVENTS.MAP_STATUS_REFRESHED, () => {
  void queryClient.invalidateQueries({ queryKey: ['map'] });
});
