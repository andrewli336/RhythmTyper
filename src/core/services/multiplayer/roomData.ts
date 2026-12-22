// A room as the realtime database stores it under rooms/$code, the lobby's summary under
// roomIndex/$code, and what this client writes
// Any field might be missing, since another client may have written it

import type { ModSettings } from '../../systems/gameplay/gameplayConfig';
import type { RoomStatus } from './roomStatus';

export type { RoomStatus };

export type PlayerStatus = 'waiting' | 'ready' | 'playing' | 'finished';

// The room's switches, which the host flips (_toggleSetting)
interface RoomSettings {
  freeplay?: boolean;
  freemod?: boolean;
  allowSpeedMods?: boolean;
  scoreV2?: boolean;
}

export type RoomSettingName = keyof RoomSettings;

// The host's pick (useMultiplayerSelection's selectMap)
export interface RoomMap {
  mapsetId: string;
  difficultyName: string;
  songName: string;
  artistName: string;
  starRating: number;
  mods: string[];
  modNames: string[];
  modSettings: ModSettings | null;
  rtmUrl: string;
}

// A player's own difficulty under freeplay
export interface FreeplayOverride {
  difficultyName: string;
}

// A player's own mods under freemod
export interface FreemodOverride {
  mods: string[];
  modNames: string[];
  modSettings: ModSettings | null;
}

export interface RoomPlayer {
  // Identity fields, which only the server writes
  username: string;
  country: string | null;
  globalRank: number | null;
  profilePictureUrl: string | null;
  joinedAt: number;
  ready: boolean;
  status: PlayerStatus;
  freeplay?: FreeplayOverride | null;
  freemod?: FreemodOverride | null;
}

export interface RoomCountdown {
  // Server time
  gameStartAt: number;
  // The round's Random seed
  seed: number;
}

// What a player reports at the end of a round (gameplaySession's submitResult)
export interface RoomResultInput {
  score: number;
  scoreV2: number;
  accuracy: number;
  maxCombo: number;
  pp: number;
  grade: string;
  mods: string[];
  judgments: { perfect: number; good: number; ok: number; miss: number };
}

export interface RoomResult extends RoomResultInput {
  finishedAt: number;
}

export interface LiveScore {
  score: number;
  maxCombo: number;
  accuracy: number;
  scoreV2: number;
  username: string;
}

// Only the server writes these (POST /v2/multiplayer/:code/chat)
export interface RoomChatMessage {
  uid: string;
  username: string;
  text: string;
  timestamp: number;
  // '!roll'
  type?: 'system';
}

// A chat message the way subscribeToChat passes it on, with its push key as `id`
export type RoomChatEntry = RoomChatMessage & { id: string };

export interface Room {
  host: string;
  name: string;
  status: RoomStatus;
  createdAt: number;
  settings?: RoomSettings;
  map?: RoomMap | null;
  players?: Record<string, RoomPlayer>;
  countdown?: RoomCountdown | null;
  results?: Record<string, RoomResult>;
  liveScores?: Record<string, LiveScore>;
  chat?: Record<string, RoomChatMessage>;
  kicked?: Record<string, boolean>;
}

// roomIndex/$code, kept up to date by the triggers (triggers/roomIndex.ts)
export interface RoomIndexEntry {
  name?: string;
  status?: RoomStatus;
  host?: string | null;
  players?: Record<string, { username?: string; profilePictureUrl?: string | null }>;
  map?: { songName?: string | null; difficultyName?: string | null } | null;
}

// One room in the lobby's list (subscribeToRooms)
export interface LobbyRoom {
  code: string;
  name: string;
  status: RoomStatus;
  host: string | null | undefined;
  players: { uid: string; username: string; profilePictureUrl: string | null }[];
  map: { songName: string | null | undefined; difficultyName: string | null | undefined } | null;
}
