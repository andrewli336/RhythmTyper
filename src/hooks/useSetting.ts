// Settings in React
// Components re-render when their category changes, and handlers read settingsManager.get()
// when they run
// Snapshots are cached until the next write, because useSyncExternalStore needs a stable identity
import { useSyncExternalStore } from 'react';
import settingsManager from '../core/managers/settingsManager';
import { SETTINGS_SCHEMA } from '../core/managers/settingsSchema';
import type {
  Settings, SettingCategory, SettingKey, SettingPath, SettingPathValue, SettingValue, SettingsCategoryValues,
} from '../core/managers/settingsSchema';

const CATEGORIES = Object.keys(SETTINGS_SCHEMA) as SettingCategory[];

// Each subscription clears the cache itself, because a category's listeners run before
// the '*' listeners
// React reads the snapshot inside the listener, so clearing it on '*' would be too late
type Subscribe = (onChange: () => void) => () => void;

const cache = new Map<string, unknown>();
const clearing = (onChange: () => void) => () => { cache.clear(); onChange(); };
// And this is for a write while nothing is subscribed
settingsManager.subscribe('*', () => cache.clear());

const cached = <T>(key: string, read: () => T): T => {
  if (!cache.has(key)) cache.set(key, read());
  return cache.get(key) as T;
};

const categoryOf = (path: SettingPath) => path.split('.')[0] as SettingCategory;
const subscribeTo = (category: SettingCategory): Subscribe => (onChange) => settingsManager.subscribe(category, clearing(onChange));
const subscribers = new Map<string, Subscribe>();
const subscriberFor = (category: SettingCategory): Subscribe => {
  if (!subscribers.has(category)) subscribers.set(category, subscribeTo(category));
  return subscribers.get(category)!;
};
const subscriberForMany = (key: string): Subscribe => {
  if (!subscribers.has(key)) {
    subscribers.set(key, (onChange) => {
      const unsubscribes = key.split(',').map(c => settingsManager.subscribe(c as SettingCategory, clearing(onChange)));
      return () => unsubscribes.forEach(unsubscribe => unsubscribe());
    });
  }
  return subscribers.get(key)!;
};
const subscribeAll: Subscribe = (onChange) => settingsManager.subscribe('*', clearing(onChange));

// One setting, by its path ('visual.approachRate')
export function useSetting<P extends SettingPath>(path: P): SettingPathValue<P> {
  return useSyncExternalStore(subscriberFor(categoryOf(path)),
    () => cached(path, () => settingsManager.get(path)));
}

// Several categories as { keyboard, game, … }, re-rendering when any of them changes
export type SettingsCategories<C extends SettingCategory> = { [K in C]: SettingsCategoryValues<K> };

export function useSettingsCategories<C extends SettingCategory>(...categories: C[]): SettingsCategories<C> {
  const key = categories.join(',');
  return useSyncExternalStore(subscriberForMany(key), () => cached(`categories:${key}`, () =>
    Object.fromEntries(categories.map(c => [c, cached(`category:${c}`, () => settingsManager.getCategory(c))])) as SettingsCategories<C>));
}

// Every category, for the settings panel only
// Anything else should read just the settings it uses
export function useAllSettings(): Settings {
  return useSyncExternalStore(subscribeAll, () => cached('all', () =>
    Object.fromEntries(CATEGORIES.map(c => [c, settingsManager.getCategory(c)])) as Settings));
}

// Saves a setting: updateSetting('audio', 'musicVolume', v) or ('audio.musicVolume', v)
export function updateSetting<P extends SettingPath>(path: P, value: SettingPathValue<P>): boolean;
export function updateSetting<C extends SettingCategory, K extends SettingKey<C>>(category: C, key: K, value: SettingValue<C, K>): boolean;
export function updateSetting(...args: unknown[]): boolean {
  return (settingsManager.set as (...a: unknown[]) => boolean)(...args);
}
