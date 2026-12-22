// An event bus so components can talk to each other

// An event whose payload allows undefined can be emitted with nothing
export interface EventPayloads {
  score_submitted: { userId: string | null | undefined; mapId: string; score: number };
  profile_updated: { userId: string; profilePictureUrl?: string | null };
  map_status_refreshed: undefined;
  map_downloaded: { mapsetId: string };
  map_statuses_synced: undefined;
  map_library_changed: { mapsetId?: string };
  local_scores_updated: { mapsetId: string; difficultyName: string };
}

type EventName = keyof EventPayloads;
type EventListener<E extends EventName> = (data: EventPayloads[E]) => void;
type EmitArgs<E extends EventName> = undefined extends EventPayloads[E] ? [data?: EventPayloads[E]] : [data: EventPayloads[E]];
type StoredListener = (data: unknown) => void;

class EventBus {
  events = new Map<EventName, StoredListener[]>();

  on<E extends EventName>(event: E, callback: EventListener<E>): () => void {
    this.events.set(event, [...(this.events.get(event) ?? []), callback as StoredListener]);
    return () => this.off(event, callback);
  }

  emit<E extends EventName>(event: E, ...[data]: EmitArgs<E>): void {
    this.events.get(event)?.forEach(callback => callback(data));
  }

  off<E extends EventName>(event: E, callback: EventListener<E>): void {
    const listeners = this.events.get(event);
    if (listeners) this.events.set(event, listeners.filter(cb => cb !== callback));
  }
}

export const eventBus = new EventBus();

export const EVENTS = {
  SCORE_SUBMITTED: 'score_submitted',
  PROFILE_UPDATED: 'profile_updated',
  MAP_STATUS_REFRESHED: 'map_status_refreshed',
  MAP_DOWNLOADED: 'map_downloaded',
  // The status sync at launch, which runs in the background, changed a status, a star rating
  // or the library
  MAP_STATUSES_SYNCED: 'map_statuses_synced',
  // A play found a map's stored rows gone, because another tab replaced or deleted it,
  // so mapLoader read it again from storage
  MAP_LIBRARY_CHANGED: 'map_library_changed',
  LOCAL_SCORES_UPDATED: 'local_scores_updated',
} as const satisfies Record<string, EventName>;