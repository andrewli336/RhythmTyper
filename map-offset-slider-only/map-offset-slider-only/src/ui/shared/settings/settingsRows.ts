// The settings panel as data, in order
// Rows find their setting by path, and sliders use the schema's range unless they set their own
// Side effects outside the settings store go in settingsEffects.ts

import type { ReactNode } from 'react';
import { NORMAL_LIMITS, getLimits, clampToLimits, type Limits } from '../../../constants/settingLimits';
import type { LooseSettings, SettingCategory, SettingKey, SettingPath, Settings } from '../../../core/managers/settingsSchema';
import type { updateSetting } from '../../../hooks/useSetting';
import { SHAPE_TYPES } from '../../../core/rendering/skinShapes';
import { APPROACH_EASING_OPTIONS, resolveApproachEasingId } from '../../../core/systems/notes/approachEasing';

// What a row's label, its onChange and the panel's custom rows are given
// SettingsPanel builds it
export interface SettingsRowCtx {
  settings: Settings;
  set: typeof updateSetting;
  limits: (category: SettingCategory, key: string) => Limits;
  // The online offset (ms) of the map selected in song select, or null if there isn't one
  selectedMapOnlineOffset: number | null;
  // Maps a custom row's id to the element the panel draws for it
  custom: Record<string, ReactNode>;
}

type RowLabel = string | ((ctx: SettingsRowCtx) => string);

interface RowCommon {
  label: RowLabel;
  title?: string;
  hint?: string;
  keywords?: string;
  visibleWhen?: (settings: Settings) => boolean;
  disabledWhen?: (settings: Settings) => boolean;
}

interface ValueRow<V> extends RowCommon {
  path: SettingPath;
  id?: undefined;
  onChange?: (value: V, ctx: SettingsRowCtx) => void;
}

type SelectValue = string | number;
interface SelectOption { value: SelectValue; label: string }

interface ToggleRow extends ValueRow<boolean> { kind: 'toggle' }
interface SliderRow extends ValueRow<number> {
  kind: 'slider';
  step?: number;
  format: (value: number) => string;
  max?: (settings: Settings) => number;
  displayClass?: string;
}
interface OffsetRow extends ValueRow<number> { kind: 'offset' }
interface SelectRow extends ValueRow<SelectValue> {
  kind: 'select';
  options: readonly SelectOption[];
  shown?: (value: SelectValue) => string;
  parse?: (value: string) => number;
}
interface ColorRow extends ValueRow<string> { kind: 'color' }
interface CustomRow extends RowCommon {
  kind: 'custom';
  id: string;
  path?: undefined;
}

export type SettingsRow = ToggleRow | SliderRow | OffsetRow | SelectRow | ColorRow | CustomRow;

type CustomSectionId = 'keybinds' | 'keyboard';
type SettingsSection =
  | { id: string; title: string; keywords?: string; custom?: undefined; rows: readonly SettingsRow[] }
  | { id: string; title: string; keywords: string; custom: CustomSectionId; rows?: undefined };

const seconds = (digits: number) => (v: number) => `${v.toFixed(digits)}s`;
const secondsOrOff = (v: number) => (v === 0 ? 'Off' : `${v.toFixed(2)}s`);
const percentOf1 = (v: number) => `${Math.round(v * 100)}%`;
const percentOf1Fixed = (v: number) => `${(v * 100).toFixed(0)}%`;
const percent = (v: number) => `${v}%`;

// The note fade-in can't last longer than the approach it fades in over
const capNoteFadeIn = (approachRate: number, { settings, set }: SettingsRowCtx) => {
  if (settings.visual.noteFadeInDuration > approachRate) set('visual.noteFadeInDuration', approachRate);
};

// Turning Extended limits off brings every setting that went past its normal range back inside it
const setExtendedLimits = (enabled: boolean, ctx: SettingsRowCtx) => {
  const { settings, set } = ctx;
  set('game.extendedLimits', enabled);
  if (enabled) return;
  for (const path of Object.keys(NORMAL_LIMITS)) {
    const [category, key] = path.split('.') as [string, string];
    const value = (settings as unknown as LooseSettings)[category]![key] as number;
    const clamped = clampToLimits(value, getLimits(category, key, false));
    if (clamped !== value) set(path as SettingPath, clamped);
  }
  capNoteFadeIn(clampToLimits(settings.visual.approachRate, getLimits('visual', 'approachRate', false)), ctx);
};

// Mixed and combined approach can't both be on
const exclusiveWith = (path: SettingPath, other: SettingPath) => (checked: boolean, { set }: SettingsRowCtx) => {
  set(path, checked);
  if (checked) set(other, false);
};

const UI_SCALES = ['0.75', '1.00', '1.25', '1.50', '1.75', '2.00'];
const FRAME_RATE_CAPS = [30, 60, 90, 120, 144, 165, 240];
const SHAPE_LABELS: Record<keyof typeof SHAPE_TYPES, string> = {
  CIRCLE: 'Circle', SQUARE: 'Square', ROUNDED_SQUARE: 'Rounded Square', HEART: 'Heart',
  STAR: 'Star', HEXAGON: 'Hexagon', DIAMOND: 'Diamond', TRIANGLE: 'Triangle',
};

const volume = (key: SettingKey<'audio'>, label: string): SliderRow => ({
  kind: 'slider', path: `audio.${key}`, label, format: (v) => `${Math.round(v)}%`, displayClass: 'volumeDisplay',
});

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: 'gameplay',
    title: 'Gameplay',
    rows: [
      {
        kind: 'slider', path: 'visual.approachRate', label: 'Approach rate', step: 0.01, format: seconds(2),
        onChange: (rate, ctx) => { ctx.set('visual.approachRate', rate); capNoteFadeIn(rate, ctx); },
      },
      { kind: 'toggle', path: 'visual.reverseApproachCircles', label: 'Reverse approach circles' },
      {
        kind: 'select', path: 'visual.shapeType', label: 'Key shape',
        options: Object.entries(SHAPE_LABELS).map(([id, label]) => ({ value: SHAPE_TYPES[id as keyof typeof SHAPE_TYPES], label })),
      },
      {
        kind: 'select', path: 'visual.approachEasing', label: 'Approach easing',
        options: APPROACH_EASING_OPTIONS, shown: resolveApproachEasingId as (value: SelectValue) => string,
      },
      { kind: 'slider', path: 'game.initialDelay', label: 'Initial delay', step: 0.1, format: seconds(1) },
      { kind: 'slider', path: 'game.retryDelay', label: 'Retry delay', step: 0.1, format: seconds(1) },
      { kind: 'slider', path: 'visual.typingFadeDuration', label: 'Typing section fade', step: 0.05, format: secondsOrOff },
      {
        kind: 'slider', path: 'visual.noteFadeInDuration', label: 'Note fade in', step: 0.05, format: seconds(2),
        max: (settings) => settings.visual.approachRate,
      },
      { kind: 'slider', path: 'visual.noteFadeDuration', label: 'Note fade out', step: 0.05, format: secondsOrOff },
      { kind: 'slider', path: 'visual.keyPressGlowIntensity', label: 'Key press glow intensity', format: percent },
      { kind: 'slider', path: 'visual.hitGlowIntensity', label: 'Hit glow intensity', format: percent },
      { kind: 'slider', path: 'visual.appearingKeysOpacity', label: 'Appearing keys opacity', step: 0.05, format: percentOf1 },
      { kind: 'toggle', path: 'ui.showCapsLockIndicator', label: 'Caps lock indicator' },
      { kind: 'toggle', path: 'visual.hidePerfectJudgments', label: 'Hide perfect judgments' },
    ],
  },
  {
    id: 'audio',
    title: 'Audio',
    rows: [
      {
        kind: 'offset', path: 'timing.audioOffset', label: 'Audio offset',
        hint: 'Negative - audio plays later, Positive - audio plays earlier',
      },
      { kind: 'custom', id: 'mapOffset', label: 'Map offset', keywords: 'per song timing' },
      {
        kind: 'toggle', path: 'timing.onlineOffsets', keywords: 'ranked loved',
        // The online offset (ms) of the map selected in song select, or null
        label: ({ selectedMapOnlineOffset: ms }) =>
          `Online offsets${ms === null ? '' : ` (${ms > 0 ? '+' : ''}${ms}ms)`}`,
        title: 'Timing corrections set by the ranking team for ranked and loved maps, added to your audio offset',
      },
      volume('masterVolume', 'Master volume'),
      volume('musicVolume', 'Music volume'),
      volume('hitsoundVolume', 'Hitsound volume'),
      volume('buttonVolume', 'Button volume'),
      { kind: 'toggle', path: 'audio.autoplayMusic', label: 'Autoplay music' },
      { kind: 'toggle', path: 'audio.muteWhenInactive', label: 'Mute when inactive' },
      { kind: 'toggle', path: 'audio.enableMapHitsounds', label: 'Enable map hitsounds' },
      { kind: 'toggle', path: 'audio.hitsoundsOnTime', label: 'Hitsounds on note time' },
    ],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    rows: [
      { kind: 'custom', id: 'skinPicker', label: 'Keyboard skin', keywords: 'rts zip upload colors custom' },
      {
        kind: 'select', path: 'ui.scale', label: 'UI scale',
        options: UI_SCALES.map((scale) => ({ value: scale, label: `${Math.round((scale as unknown as number) * 100)}%` })),
        shown: (scale) => Number(scale).toFixed(2), parse: parseFloat,
      },
      { kind: 'color', path: 'ui.themeBackground', label: 'Theme background', keywords: 'color colour dark' },
      { kind: 'color', path: 'ui.themeAccent', label: 'Theme accent', keywords: 'color colour highlight' },
      { kind: 'slider', path: 'background.backgroundImageOpacity', label: 'Background image', step: 0.05, format: percentOf1 },
      { kind: 'toggle', path: 'background.backgroundVideoEnabled', label: 'Enable video backgrounds' },
      {
        kind: 'slider', path: 'background.backgroundVideoOpacity', label: 'Background video', step: 0.05, format: percentOf1,
        disabledWhen: (settings) => !settings.background.backgroundVideoEnabled,
      },
      { kind: 'color', path: 'background.color', label: 'Background color' },
      {
        kind: 'select', path: 'performance.frameRateCap', label: 'Frame rate cap', parse: (v) => parseInt(v), keywords: 'fps',
        options: [...FRAME_RATE_CAPS.map((fps) => ({ value: fps, label: `${fps} FPS` })), { value: '0', label: 'Unlimited' }],
      },
      { kind: 'toggle', path: 'ui.solidScoreBarColors', label: 'Solid score bar colors' },
      { kind: 'slider', path: 'visual.blurMapBackgrounds', label: 'Blur backgrounds', step: 0.05, format: percentOf1 },
    ],
  },
  {
    id: 'keybinds', custom: 'keybinds', title: 'Keybinds',
    keywords: 'keys hotkeys shortcuts pause exit quick retry music fullscreen select play random free typing toggle leaderboard',
  },
  {
    id: 'keyboard', custom: 'keyboard', title: 'Keyboard',
    keywords: 'layout custom preview key size spacing row offset split ur bar scale qwerty azerty dvorak colemak',
  },
  {
    id: 'experimental',
    title: 'Experimental',
    rows: [
      { kind: 'toggle', path: 'ui.hideGameplayUI', label: 'Hide gameplay UI', keywords: 'hud' },
      { kind: 'toggle', path: 'ui.livePP', label: 'Live PP counter' },
      { kind: 'toggle', path: 'visual.hiddenApproach', label: 'Hidden', keywords: 'fade approach' },
      {
        kind: 'slider', path: 'visual.hiddenFadePoint', label: 'Fade threshold', step: 0.05, format: percentOf1Fixed,
        visibleWhen: (settings) => settings.visual.hiddenApproach,
      },
      { kind: 'toggle', path: 'visual.particlesEnabled', label: 'Particles', keywords: 'effects' },
      {
        kind: 'toggle', path: 'visual.mixedApproach', label: 'Mixed approach',
        onChange: exclusiveWith('visual.mixedApproach', 'visual.combinedApproach'),
      },
      {
        kind: 'toggle', path: 'visual.combinedApproach', label: 'Combined approach',
        onChange: exclusiveWith('visual.combinedApproach', 'visual.mixedApproach'),
      },
      { kind: 'toggle', path: 'keyboard.anchorExtendedLayouts', label: 'Anchor extra keys to 30k' },
      { kind: 'offset', path: 'timing.visualOffset', label: 'Visual offset' },
      { kind: 'offset', path: 'timing.releaseOffset', label: 'Hold release offset' },
      {
        kind: 'slider', path: 'visual.approachCircleStartScale', label: 'Approach circle start scale', step: 0.1,
        format: (v) => `${v.toFixed(1)}x`,
      },
      { kind: 'slider', path: 'visual.blockBridgeThickness', label: 'Bridge thickness', keywords: 'block notes', step: 0.01, format: percentOf1Fixed },
      { kind: 'slider', path: 'visual.mineSpikeLength', label: 'Mine spike length', keywords: 'notes', step: 0.05, format: percentOf1Fixed },
      { kind: 'slider', path: 'visual.burstFadeDuration', label: 'Burst note fade', keywords: 'notes', step: 0.05, format: secondsOrOff },
      { kind: 'toggle', path: 'visual.keyPressAnimation', label: 'Key press animation' },
      { kind: 'toggle', path: 'game.extendedLimits', label: 'Extended limits', onChange: setExtendedLimits },
      { kind: 'toggle', path: 'ui.alertForUpdates', label: 'Alert for updates' },
      { kind: 'toggle', path: 'ui.showPPInTopBar', label: 'Show PP in top bar' },
      // Touchscreen, random placement, the mirrors, custom
      // rate and custom OD are unranked mods, not settings
      { kind: 'toggle', path: 'ui.showResultsScreenStats', label: 'Show results screen stats' },
      { kind: 'toggle', path: 'ui.scoreV2', label: 'ScoreV2 display' },
      { kind: 'toggle', path: 'performance.desynchronizedCanvas', label: 'Desynchronized canvas' },
      {
        kind: 'toggle', path: 'online.disablePresence', label: 'Disable online presence', keywords: 'privacy players list',
        title: "Don't show me in the online players list",
      },
    ],
  },
];

// The keyboard section's sliders
// The section itself is custom, with the layout picker and preview
export const KEYBOARD_ROWS_BEFORE_ROW_OFFSETS: SliderRow[] = ([
  ['size', 'Key size', 'x'],
  ['spacing', 'Key spacing', 'x'],
  ['rowSpacing', 'Row spacing', 'x'],
  ['offsetX', 'X offset', ''],
  ['offsetY', 'Y offset', ''],
] as const).map(([key, label, suffix]) => keyboardSlider(`keyboard.${key}`, label, suffix));

export const KEYBOARD_ROWS_AFTER_ROW_OFFSETS: SliderRow[] = [
  keyboardSlider('keyboard.split', 'Keyboard split', ''),
  keyboardSlider('ui.urBarScale', 'UR bar scale', 'x'),
];

function keyboardSlider(path: SettingPath, label: string, suffix: string): SliderRow {
  return { kind: 'slider', path, label, step: 0.05, format: (v) => `${v.toFixed(2)}${suffix}` };
}
