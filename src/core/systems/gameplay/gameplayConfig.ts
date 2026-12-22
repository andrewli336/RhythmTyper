// The fixed rules a run starts with, kept across retries
// Mods and their values come from the live menu or the replay's metadata, never the viewer's
// Everything reads this so the hit, miss and histogram OD agree
// The judgment offset is still deliberately read live

import { getSpeedMultiplier, hasUnrankedMod, normalizeMods, realTimeOD } from "../../../../shared/scoring/odCalculations";
import type { JudgingOD, ModRef, ModSettings } from '../../../../shared/types';
import type { ModsManager } from '../mods/modsSystem';

export type { ModSettings };

// Read back from a replay or a room, so any field might be missing or the wrong type
export type RecordedModSettings = { [K in keyof ModSettings]?: unknown };

interface ReplayModsMetadata {
  mods?: unknown;
  modSettings?: RecordedModSettings | null;
}

interface SettingsReader {
  get(key: string): unknown;
}

export interface GameplayConfig {
  readonly mods: readonly ModRef[];
  readonly unranked: boolean;
  readonly randomNotePlacement: boolean;
  readonly horizontalMirror: boolean;
  readonly verticalMirror: boolean;
  readonly touchscreenInput: boolean;
  readonly rateChangeEnabled: boolean;
  readonly customPlaybackRate: number;
  readonly preservePitch: boolean;
  readonly customOD: number | null;
  readonly placementSeed: number | null;
}

export interface ODSource {
  overallDifficulty?: unknown;
}

// `values` are live Custom Rate and Custom OD values that aren't the player's own, like a room's
// `placementSeed` is a multiplayer round's shared seed, while solo play rolls one per attempt
export function createGameplayConfig({
  replayMetadata = null, values = null, placementSeed = null, sm = null, mods = null,
}: {
  replayMetadata?: ReplayModsMetadata | null;
  values?: RecordedModSettings | null;
  placementSeed?: number | null;
  sm?: SettingsReader | null;
  mods?: Pick<ModsManager, 'getActiveMods'> | null;
} = {}): GameplayConfig {
  if (!replayMetadata && !mods) throw new Error('createGameplayConfig: a live run needs `mods` (core/play/liveGameplayConfig.ts)');
  const active: ModRef[] = replayMetadata
    ? normalizeMods(replayMetadata.mods || [])
    : mods!.getActiveMods().filter(Boolean).map(mod => mod!.shortName);
  const has = (shortName: string) => active.includes(shortName);
  const recorded: RecordedModSettings = replayMetadata?.modSettings || values || {};
  const fromRecord = !!(replayMetadata || values);
  // `fallback` covers replays recorded before the field existed
  const value = <T extends number | boolean>(key: keyof ModSettings, liveKey: string, fallback: T): T => {
    const v = fromRecord ? recorded[key] : sm!.get(liveKey);
    if (typeof fallback === 'number') return (Number.isFinite(v) ? v : fallback) as T;
    return (typeof v === typeof fallback ? v : fallback) as T;
  };

  const customRate = has('CR');
  return Object.freeze({
    mods: Object.freeze([...active]),
    // Saved and submitted, but no pp and no board
    unranked: hasUnrankedMod(active),
    randomNotePlacement: has('RD'),
    horizontalMirror: has('MH'),
    verticalMirror: has('MV'),
    touchscreenInput: has('TS'),
    rateChangeEnabled: customRate,
    customPlaybackRate: customRate ? value('rate', 'mods.customPlaybackRate', 1.0) : 1.0,
    preservePitch: customRate ? value('preservePitch', 'mods.preservePitch', false) : false,
    // null means the map's OD (resolveOD)
    customOD: has('CO') ? finiteOrNull(fromRecord ? recorded.od : sm!.get('mods.customOD')) : null,
    placementSeed: replayMetadata
      ? (Number.isInteger(recorded.seed) ? recorded.seed as number : null)
      : (Number.isInteger(placementSeed) ? placementSeed : null),
  });
}

const finiteOrNull = (v: unknown): number | null => (Number.isFinite(v) ? v as number : null);

// The score/replay modSettings, or null when no mod has a value
export function modSettingsOf(config: GameplayConfig, placementSeed: number | null | undefined): ModSettings | null {
  const out: ModSettings = {};
  if (config.rateChangeEnabled) {
    out.rate = config.customPlaybackRate;
    out.preservePitch = config.preservePitch;
  }
  if (Number.isFinite(config.customOD)) out.od = config.customOD!;
  if (config.randomNotePlacement && Number.isInteger(placementSeed)) out.seed = placementSeed!;
  return Object.keys(out).length ? out : null;
}

// Custom OD means real-time windows whatever the rate, otherwise the map's OD applies
export function resolveOD(difficulty: ODSource | null | undefined, config?: GameplayConfig | null): JudgingOD {
  if (Number.isFinite(config?.customOD)) return realTimeOD(config!.customOD!, runRate(config));
  return mapOD(difficulty);
}

function runRate(config: GameplayConfig | null | undefined): number {
  if (config?.rateChangeEnabled) return config.customPlaybackRate;
  return getSpeedMultiplier(config?.mods || []);
}

// Defaults to 5 like scoringCore's judgingOD and the server's normalizeOD, since a raw NaN
// would mean miss detection never lets a note expire
export function mapOD(difficulty: ODSource | null | undefined): number {
  const od = difficulty?.overallDifficulty;
  return typeof od === 'number' && Number.isFinite(od) ? od : 5;
}

// A uint32
export function rollPlacementSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}
