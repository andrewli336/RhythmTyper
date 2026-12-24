// Every setting with its type, range or options, and its only default, by what it's for
// (not where the panel shows it):
//   audio        volumes and how hitsounds play
//   timing       the player's offsets and the ranking team's online offsets
//   keyboard     the on-screen keyboard's layout, size and position
//   visual       how notes, keys and their effects are drawn in play
//   game         how a play runs (delays, extended slider limits)
//   mods         the values the Custom Rate / Custom OD mods use
//   ui           the interface around play: scale, theme, HUD and screen extras
//   performance  rendering trade-offs
//   online       what other players can see about you
//   background   map backgrounds
//   editor       the editor's own sliders and toggles
//   keybinds, skin, layouts

import { APPROACH_EASING_IDS } from '../systems/notes/approachEasing';
import { RELEASE_OFFSET_MAX_MS } from '../../constants/gameplayConstants';
import { MOD_SETTING_RANGES } from '../../../shared/scoring/odCalculations';
import { KEYBOARD_LAYOUT } from '../../constants/uiConstants';
import { DEFAULT_COLOR_SKIN } from '../../constants/defaultColorSkin';
import { DEFAULT_THEME_BACKGROUND, DEFAULT_THEME_ACCENT } from '../rendering/deriveTheme';
import type { ColorSkin } from '../../constants/defaultColorSkin';
import type { CustomLayouts } from '../systems/keyboard/keyboardLayouts';

// One schema entry, by `type`, with what validate() checks
interface NumberSettingSchema {
  readonly type: 'number';
  readonly min?: number;
  readonly max?: number;
  readonly options?: readonly number[];
  readonly default: number;
}
interface BooleanSettingSchema {
  readonly type: 'boolean';
  readonly default: boolean;
}
interface StringSettingSchema {
  readonly type: 'string';
  readonly options?: readonly string[];
  readonly default: string;
}
interface ArraySettingSchema {
  readonly type: 'array';
  readonly default: readonly unknown[];
}
// Any non-null object that isn't an array, since validate() looks no deeper
interface ObjectSettingSchema {
  readonly type: 'object';
  readonly default: object;
}
export type SettingSchemaEntry =
  | NumberSettingSchema | BooleanSettingSchema | StringSettingSchema | ArraySettingSchema | ObjectSettingSchema;

const percent = (value: number) => ({ type: 'number', min: 0, max: 100, default: value }) as const;
const flag = (value: boolean) => ({ type: 'boolean', default: value }) as const;
const key = (value: string) => ({ type: 'string', default: value }) as const;

export const SETTINGS_SCHEMA = {
  audio: {
    masterVolume: percent(50),
    hitsoundVolume: percent(50),
    musicVolume: percent(50),
    buttonVolume: percent(50),
    metronomeVolume: percent(90),
    autoplayMusic: flag(false),
    muteWhenInactive: flag(true), // Menu music, when the tab is hidden
    metronomeEnabled: flag(false),
    downbeatEnabled: flag(true),
    enableMapHitsounds: flag(true), // The map's sample sets, or always normal when off
    hitsoundsOnTime: flag(false), // At the note's song time instead of when you press
  },

  timing: {
    audioOffset: { type: 'number', min: -1000, max: 1000, default: 0 },
    visualOffset: { type: 'number', min: -1000, max: 1000, default: 0 },
    // Positive only, since a negative value makes holds shorter (see onlineOffset.ts)
    releaseOffset: { type: 'number', min: 0, max: RELEASE_OFFSET_MAX_MS, default: 0 },
    onlineOffsets: flag(true), // The ranking team's per-map correction on ranked/loved maps
  },

  keyboard: {
    size: { type: 'number', min: 0.1, max: 2.0, default: 1.0 },
    spacing: { type: 'number', min: 0.1, max: 2.0, default: 1.0 },
    rowSpacing: { type: 'number', min: 0.1, max: 2.0, default: 1.0 },
    offsetX: { type: 'number', min: -4.0, max: 4.0, default: 0 },
    offsetY: { type: 'number', min: -4.0, max: 4.0, default: 0 },
    rowOffsets: { type: 'array', default: [...KEYBOARD_LAYOUT.rowOffsets] as number[] },
    split: { type: 'number', min: 0, max: 5.0, default: 0 },
    layout: key('qwerty'),
    anchorExtendedLayouts: flag(true), // 31k/40k/41k keep the 30k's keys and add the extra rows
  },

  visual: {
    approachRate: { type: 'number', min: 0.2, max: 10.0, default: 1.0 }, // Seconds
    approachEasing: { type: 'string', options: APPROACH_EASING_IDS as readonly string[], default: 'linear' },
    approachCircleStartScale: { type: 'number', min: 1.0, max: 30.0, default: 3.0 },
    reverseApproachCircles: flag(false),
    mixedApproach: flag(false), // Holds approach from the other side, never with combined
    combinedApproach: flag(false), // Both directions at once, never with mixed
    hiddenApproach: flag(false),
    hiddenFadePoint: { type: 'number', min: 0.1, max: 1.0, default: 0.7 },
    noteFadeInDuration: { type: 'number', min: 0, max: 10.0, default: 0.15 },
    noteFadeDuration: { type: 'number', min: 0, max: 1.0, default: 0.15 },
    typingFadeDuration: { type: 'number', min: 0, max: 2.0, default: 0.2 },
    shapeType: {
      type: 'string',
      options: ['circle', 'square', 'rounded_square', 'heart', 'star', 'hexagon', 'diamond', 'triangle'],
      default: 'circle'
    },
    cornerRadius: { type: 'number', min: 0, max: 50, default: 25 }, // Rounded squares, in percent
    appearingKeysOpacity: { type: 'number', min: 0, max: 1, default: 1 },
    particlesEnabled: flag(false),
    keyPressGlowIntensity: percent(30),
    hitGlowIntensity: percent(30),
    keyPressAnimation: flag(false),
    hidePerfectJudgments: flag(false),
    blurMapBackgrounds: { type: 'number', min: 0, max: 3, default: 0 },
    showTimelineWaveform: flag(true),
    // A block note's thinnest bridge, as a fraction of a key's width
    blockBridgeThickness: { type: 'number', min: 0.1, max: 1, default: 0.5 },
    mineSpikeLength: { type: 'number', min: 0, max: 2, default: 1 },
    burstFadeDuration: { type: 'number', min: 0, max: 2, default: 0.2 }, // Seconds
  },

  game: {
    initialDelay: { type: 'number', min: 0, max: 3.0, default: 1.5 },
    retryDelay: { type: 'number', min: 0, max: 3.0, default: 1.5 },
    extendedLimits: flag(false), // Widens the sliders in settingLimits.ts to the ranges here
  },

  // The mods themselves aren't stored, only the values they play with
  mods: {
    customPlaybackRate: { type: 'number', ...MOD_SETTING_RANGES.rate, default: 1.0 },
    preservePitch: flag(true),
    customOD: { type: 'number', ...MOD_SETTING_RANGES.od, default: 5.0 },
  },

  ui: {
    scale: { type: 'number', options: [0.75, 1.0, 1.25, 1.5, 1.75, 2.0], default: 1.0 },
    // The interface's palette is worked out from these two (core/rendering/deriveTheme.ts)
    themeBackground: key(DEFAULT_THEME_BACKGROUND),
    themeAccent: key(DEFAULT_THEME_ACCENT),
    solidScoreBarColors: flag(false),
    hideGameplayUI: flag(false),
    showCapsLockIndicator: flag(true),
    urBarScale: { type: 'number', min: 0, max: 2.0, default: 1.0 },
    livePP: flag(false), // pp for the notes played so far, under the health bar
    scoreV2: flag(false), // The alternative scoring, live and on the results screen
    inGameLeaderboard: flag(false), // Toggled in play with the leaderboard keybind
    showResultsScreenStats: flag(true), // Hit error histogram, UR, accuracy graph
    showPPInTopBar: flag(true),
    alertForUpdates: flag(true),
  },

  performance: {
    frameRateCap: { type: 'number', options: [30, 60, 90, 120, 144, 165, 240, 0], default: 0 }, // 0 = unlimited
    desynchronizedCanvas: flag(false), // About 16ms less visual latency, but it flickers on some devices
  },

  online: {
    disablePresence: flag(false), // Keeps you out of the online players list
  },

  keybinds: {
    escape: key('Escape'),
    retry: key('`'),
    pause: key('t'),
    fullscreen: key('f'),
    select: key('Enter'),
    randomSelection: key('Tab'),
    freeTyping: key(''), // Unbound (keybindLabel UNBOUND), players turn it on themselves
    leaderboard: key(''), // Unbound, players turn it on themselves
  },

  background: {
    backgroundImageOpacity: { type: 'number', min: 0, max: 1, default: 0.3 },
    backgroundVideoOpacity: { type: 'number', min: 0, max: 1, default: 0.3 },
    backgroundVideoEnabled: flag(true),
    color: key('#1a1a2e'),
  },

  // The editor's compose tab sliders, which replace the music/hitsound volumes but not master
  editor: {
    musicVolume: { type: 'number', min: 0, max: 1, default: 1.0 },
    hitsoundVolume: { type: 'number', min: 0, max: 1, default: 1.0 },
    backgroundOpacity: { type: 'number', min: 0, max: 1, default: 0.5 },
    // The bottom timeline's old look: grey ticks and a full-height line per note
    classicTimeline: flag(false),
    // Placing a note while paused moves the playhead one snap on (placementAdvance.ts)
    advanceOnPlace: flag(false),
  },

  // uploadedSkins live under their own key in SettingsManager, out of save() and exports
  skin: {
    // 'custom' with the stock colours below, since 'default' is the older hardcoded look
    activeSkinType: { type: 'string', options: ['default', 'custom', 'rts'], default: 'custom' },
    activeSkinName: key(''), // '' means none (the string type doesn't allow null)
    customColors: { type: 'object', default: { ...DEFAULT_COLOR_SKIN } as ColorSkin },
  },

  layouts: {
    customLayouts: { type: 'object', default: {} as CustomLayouts },
  },
} as const satisfies Record<string, Record<string, SettingSchemaEntry>>;

export type SettingsSchema = typeof SETTINGS_SCHEMA;
export type SettingCategory = keyof SettingsSchema;
export type SettingKey<C extends SettingCategory> = keyof SettingsSchema[C] & string;

// What a stored setting holds: a string with options is one of them, a number stays a number
type ValueOfSchema<E> =
  E extends { type: 'number' } ? number
    : E extends { type: 'boolean' } ? boolean
      : E extends { type: 'string'; options: readonly (infer O extends string)[] } ? O
        : E extends { type: 'string' } ? string
          : E extends { default: infer D } ? D
            : never;

export type SettingValue<C extends SettingCategory, K extends SettingKey<C>> = ValueOfSchema<SettingsSchema[C][K]>;

export type SettingsCategoryValues<C extends SettingCategory> = { [K in SettingKey<C>]: SettingValue<C, K> };

// Every setting, the way settingsManager holds them
export type Settings = { [C in SettingCategory]: SettingsCategoryValues<C> };

// 'audio.musicVolume', for every setting
export type SettingPath = { [C in SettingCategory]: `${C}.${SettingKey<C>}` }[SettingCategory];

export type SettingPathValue<P extends SettingPath> =
  P extends `${infer C extends SettingCategory}.${infer K}`
    ? K extends SettingKey<C> ? SettingValue<C, K> : never
    : never;

// Settings as they come from storage or an imported file: anything, by category
export type LooseSettings = Record<string, Record<string, unknown> | undefined>;

// Settings that moved, old path -> new path, applied to saves and imports by migrateSettings
const MOVED_SETTINGS: Readonly<Record<string, SettingPath>> = {
  'audio.enableBeatmapHitsounds': 'audio.enableMapHitsounds',
  'visual.blurBeatmapBackgrounds': 'visual.blurMapBackgrounds',
  'game.audioOffset': 'timing.audioOffset',
  'game.visualOffset': 'timing.visualOffset',
  'game.releaseOffset': 'timing.releaseOffset',
  'audio.onlineOffsets': 'timing.onlineOffsets',
  'game.anchorExtendedLayouts': 'keyboard.anchorExtendedLayouts',
  'game.approachEasing': 'visual.approachEasing',
  'game.approachCircleStartScale': 'visual.approachCircleStartScale',
  'game.mixedApproach': 'visual.mixedApproach',
  'game.combinedApproach': 'visual.combinedApproach',
  'game.hiddenApproach': 'visual.hiddenApproach',
  'game.hiddenFadePoint': 'visual.hiddenFadePoint',
  'game.noteFadeInDuration': 'visual.noteFadeInDuration',
  'game.noteFadeDuration': 'visual.noteFadeDuration',
  'game.typingFadeDuration': 'visual.typingFadeDuration',
  'game.hidePerfectJudgments': 'visual.hidePerfectJudgments',
  'game.customPlaybackRate': 'mods.customPlaybackRate',
  'game.preservePitch': 'mods.preservePitch',
  'game.customOD': 'mods.customOD',
  'game.showCapsLockIndicator': 'ui.showCapsLockIndicator',
  'keyboard.urBarScale': 'ui.urBarScale',
  'game.livePP': 'ui.livePP',
  'game.scoreV2': 'ui.scoreV2',
  'game.inGameLeaderboard': 'ui.inGameLeaderboard',
  'game.showResultsScreenStats': 'ui.showResultsScreenStats',
  'game.showPPInTopBar': 'ui.showPPInTopBar',
  'game.alertForUpdates': 'ui.alertForUpdates',
  'game.frameRateCap': 'performance.frameRateCap',
  'game.desynchronizedCanvas': 'performance.desynchronizedCanvas',
  'game.disablePresence': 'online.disablePresence',
};

// The named themes ui.theme used to pick from, as the background and accent a save maps to
const LEGACY_THEMES: Readonly<Record<string, readonly [string, string]>> = {
  default: [DEFAULT_THEME_BACKGROUND, DEFAULT_THEME_ACCENT],
  sakura: ['#2d1b2e', '#ec4899'],
  ocean: ['#0c1829', '#06b6d4'],
  sunset: ['#2d1810', '#f97316'],
  neon: ['#0a0014', '#f0abfc'],
  crimson: ['#1a0a0f', '#dc2626'],
  ice: ['#0f172a', '#38bdf8'],
  lavender: ['#1a1625', '#a78bfa'],
  mint: ['#0a1514', '#10b981'],
  carbon: ['#0a0a0a', '#737373'],
};

// `data` with moved settings put in their new place
// A value already at the new place wins, so running this twice or a save from an older tab
// never undoes a change
export function migrateSettings(data: LooseSettings): LooseSettings;
export function migrateSettings(data: unknown): unknown;
export function migrateSettings(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input;
  const data = input as LooseSettings;
  const out: LooseSettings = { ...data };
  for (const [from, to] of Object.entries(MOVED_SETTINGS)) {
    const [fromCat, fromKey] = from.split('.');
    const [toCat, toKey] = to.split('.');
    const value = data[fromCat]?.[fromKey];
    if (value === undefined || out[toCat]?.[toKey] !== undefined) continue;
    out[toCat] = { ...out[toCat], [toKey]: value };
  }
  const legacyTheme = LEGACY_THEMES[data.ui?.theme as string];
  if (legacyTheme && out.ui?.themeBackground === undefined && out.ui?.themeAccent === undefined) {
    out.ui = { ...out.ui, themeBackground: legacyTheme[0], themeAccent: legacyTheme[1] };
  }
  return out;
}
