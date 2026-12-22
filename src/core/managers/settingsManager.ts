// The settings store: categories with schema validation, defaults, and saving to localStorage

import { getOptimalUIScale } from '../../lib/utils/ui/displayDetector';
import { SETTINGS_SCHEMA, migrateSettings } from './settingsSchema';
import type { StoredSkin } from '../rendering/skinStorage';
import type {
  LooseSettings, SettingCategory, SettingKey, SettingPath, SettingPathValue, SettingSchemaEntry, SettingValue,
  Settings, SettingsCategoryValues, SettingsSchema,
} from './settingsSchema';

// key is '*' after a reset, with value and oldValue null
type SettingsListener = (category: SettingCategory, key: string, value: unknown, oldValue: unknown) => void;

// The audio settings that are volumes (0-100), which are the channels getEffectiveVolume takes
export type VolumeChannel = 'hitsoundVolume' | 'musicVolume' | 'buttonVolume' | 'metronomeVolume';

type SettingsImportResult = { success: true } | { success: false; error: string };

type SettingsExport = Settings & { version: number; exportDate: string };

// Uploaded .rts skins by name, whose contents skinStorage owns
export type UploadedSkins = Record<string, StoredSkin>;

// Category -> key -> value untyped, for code that takes them as strings (validation, imports)
type LooseStore = Record<string, Record<string, unknown>>;

const SETTINGS_VERSION = 1;
const STORAGE_PREFIX = 'rhythmTyper_';
const SETTINGS_KEY = `${STORAGE_PREFIX}settings_v${SETTINGS_VERSION}`;

// Uploaded skins are multi-MB base64, so they stay out of the JSON rewritten on every save
const UPLOADED_SKINS_KEY = 'uploadedSkins';

// 'audio.musicVolume' -> ['audio', 'musicVolume'], cached since renderers read many a frame
const splitPaths = new Map<string, string[]>();
const splitPath = (path: string): string[] => {
  let parts = splitPaths.get(path);
  if (!parts) {
    parts = path.split('.');
    splitPaths.set(path, parts);
  }
  return parts;
};

class SettingsManager {
  settings: Settings;
  listeners: Map<SettingCategory | '*', Set<SettingsListener>>;
  loaded: boolean;

  constructor() {
    // Filled in by init(), which runs first on every read and write
    this.settings = {} as Settings;
    this.listeners = new Map();
    this.loaded = false;
  }

  init() {
    if (this.loaded) return;

    // Unreadable storage is a first launch, since throwing would retry on every read
    let storedSettings: string | null = null;
    try {
      storedSettings = localStorage.getItem(SETTINGS_KEY);
    } catch {
      // The defaults, which load() falls back to
    }
    const isFirstLaunch = !storedSettings || !storedSettings.includes('"ui"');

    this.settings = this.load();

    if (isFirstLaunch) {
      // The detected scale is valid, and load() always returns the ui category
      this.settings.ui.scale = getOptimalUIScale();
      this.save();
    }

    this.loaded = true;
  }

  // Takes either get('audio', 'musicVolume') or get('audio.musicVolume')
  get<P extends SettingPath>(path: P): SettingPathValue<P>;
  get<C extends SettingCategory, K extends SettingKey<C>>(category: C, key: K): SettingValue<C, K>;
  get(category: string, key?: string): unknown {
    if (!this.loaded) this.init();

    if (key === undefined && category.includes('.')) {
      const [cat, k] = splitPath(category);
      return this.getLoose(cat, k);
    }

    return this.getLoose(category, key as string);
  }

  private getLoose(category: string, key: string): unknown {
    const store = this.settings as unknown as LooseStore;
    if (!store[category] || !(key in store[category])) {
      return getSettingSchema(category, key)?.default;
    }

    return store[category][key];
  }

  // Takes set('audio', 'musicVolume', v) or set('audio.musicVolume', v), false if invalid
  set<P extends SettingPath>(path: P, value: SettingPathValue<P>): boolean;
  set<C extends SettingCategory, K extends SettingKey<C>>(category: C, key: K, value: SettingValue<C, K>): boolean;
  set(category: string, key: unknown, value?: unknown): boolean {
    if (!this.loaded) this.init();

    if (arguments.length === 2) {
      const [cat, k] = splitPath(category);
      return this.setLoose(cat, k, key);
    }

    return this.setLoose(category, key as string, value);
  }

  private setLoose(category: string, key: string, value: unknown): boolean {
    if (!this.loaded) this.init();

    if (!this.validate(category, key, value)) {
      return false;
    }

    const store = this.settings as unknown as LooseStore;
    if (!store[category]) {
      store[category] = {};
    }

    const oldValue = store[category][key];
    store[category][key] = value;

    this.save();

    if (oldValue !== value) {
      this.notify(category as SettingCategory, key, value, oldValue);
    }

    return true;
  }

  getCategory<C extends SettingCategory>(category: C): SettingsCategoryValues<C> {
    if (!this.loaded) this.init();

    if (!this.settings[category]) {
      return this.getDefaultCategory(category);
    }

    return { ...this.settings[category] };
  }

  // Resets the settings at these paths ('keyboard.size', ...) back to their defaults
  resetPaths(paths: readonly SettingPath[]) {
    for (const path of paths) {
      const [category, key] = splitPath(path);
      this.setLoose(category, key, (this.getDefaultCategory(category as SettingCategory) as Record<string, unknown>)[key]);
    }
  }

  resetAll() {
    if (!this.loaded) this.init();

    this.settings = this.getDefaults();
    this.save();

    (Object.keys(this.settings) as SettingCategory[]).forEach(category => {
      this.notify(category, '*', null, null);
    });
  }

  validate(category: string, key: string, value: unknown): boolean {
    const schema = getSettingSchema(category, key);
    if (!schema) return false;

    // Any non-null object that isn't an array (the schema doesn't go deeper)
    if (schema.type === 'object') {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    const actualType = Array.isArray(value) ? 'array' : typeof value;
    if (actualType !== schema.type) {
      return false;
    }

    if (schema.type === 'number') {
      if (schema.min !== undefined && (value as number) < schema.min) return false;
      if (schema.max !== undefined && (value as number) > schema.max) return false;
    }

    const { options } = schema as { options?: readonly unknown[] };
    return !options || options.includes(value);
  }

  getDefaultCategory<C extends SettingCategory>(category: C): SettingsCategoryValues<C> {
    const schema: Record<string, SettingSchemaEntry> = SETTINGS_SCHEMA[category] ?? {};
    // Copies arrays and objects so nothing can change the shared schema defaults
    return Object.fromEntries(Object.entries(schema).map(([key, { default: value }]) => [key,
      Array.isArray(value) ? [...value]
        : value && typeof value === 'object' ? structuredClone(value)
          : value,
    ])) as SettingsCategoryValues<C>;
  }

  getDefaults(): Settings {
    return Object.fromEntries((Object.keys(SETTINGS_SCHEMA) as SettingCategory[])
      .map(category => [category, this.getDefaultCategory(category)])) as Settings;
  }

  load(): Settings {
    try {
      const stored = localStorage.getItem(SETTINGS_KEY);
      if (stored) {
        const parsed = migrateSettings(JSON.parse(stored) as unknown);
        return this.knownSettings(parsed);
      }
    } catch (error) {
      console.error(error);
    }

    return this.getDefaults();
  }

  // `data` laid over the defaults, keeping only keys in the schema
  // So a setting that moved can't linger at its old path for something to read by mistake
  knownSettings(data: unknown): Settings {
    const out: LooseStore = {};
    const source = data as LooseSettings | null | undefined;
    for (const [category, schema] of Object.entries(SETTINGS_SCHEMA)) {
      out[category] = this.getDefaultCategory(category as SettingCategory);
      const stored = source?.[category];
      if (!stored || typeof stored !== 'object') continue;
      for (const key of Object.keys(schema)) {
        if (key in stored) out[category][key] = stored[key];
      }
    }
    return out as unknown as Settings;
  }

  exportSettings(): SettingsExport {
    if (!this.loaded) this.init();

    return {
      version: SETTINGS_VERSION,
      exportDate: new Date().toISOString(),
      ...this.settings
    };
  }

  importSettings(file: unknown): SettingsImportResult {
    if (!file || typeof file !== 'object') {
      return { success: false, error: 'Invalid settings file.' };
    }

    if (!this.loaded) this.init();

    // A file exported before a setting changed category still imports it
    const data = migrateSettings(file as LooseSettings);
    let importedAny = false;

    for (const category of Object.keys(SETTINGS_SCHEMA)) {
      const values = data[category];
      if (!values || typeof values !== 'object') continue;

      for (const [key, value] of Object.entries(values)) {
        if (this.validate(category, key, value)) {
          this.setLoose(category, key, value);
          importedAny = true;
        }
      }
    }

    return importedAny ? { success: true } : { success: false, error: 'No valid settings found in file.' };
  }

  save() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch (error) {
      console.error(error);
    }
  }

  getUploadedSkins(): UploadedSkins {
    try {
      const raw = localStorage.getItem(UPLOADED_SKINS_KEY);
      return raw ? JSON.parse(raw) as UploadedSkins : {};
    } catch (error) {
      console.error(error);
      return {};
    }
  }

  setUploadedSkins(skins: UploadedSkins | null | undefined) {
    try {
      localStorage.setItem(UPLOADED_SKINS_KEY, JSON.stringify(skins || {}));
    } catch (error) {
      console.error(error);
    }
  }

  clearUploadedSkins() {
    try {
      localStorage.removeItem(UPLOADED_SKINS_KEY);
    } catch (error) {
      console.error(error);
    }
  }

  // Category '*' hears everything, and the return value unsubscribes
  subscribe(category: SettingCategory | '*', callback: SettingsListener): () => void {
    let listeners = this.listeners.get(category);
    if (!listeners) this.listeners.set(category, listeners = new Set());
    listeners.add(callback);

    return () => {
      this.listeners.get(category)?.delete(callback);
    };
  }

  notify(category: SettingCategory, key: string, value: unknown, oldValue: unknown) {
    for (const listeners of [this.listeners.get(category), this.listeners.get('*')]) {
      listeners?.forEach(callback => callback(category, key, value, oldValue));
    }
  }

  // A channel's volume after the master slider, 0-100
  getEffectiveVolume(channel: VolumeChannel): number {
    return (this.get('audio', 'masterVolume') / 100) * this.get('audio', channel);
  }

  getEffectiveHitsoundVolume(): number { return this.getEffectiveVolume('hitsoundVolume'); }
  getEffectiveMusicVolume(): number { return this.getEffectiveVolume('musicVolume'); }
  getEffectiveButtonVolume(): number { return this.getEffectiveVolume('buttonVolume'); }
  getEffectiveMetronomeVolume(): number { return this.getEffectiveVolume('metronomeVolume'); }
}

// A setting's schema entry ({ type, min, max, default, options }), or undefined
export function getSettingSchema<C extends SettingCategory, K extends SettingKey<C>>(category: C, key: K): SettingsSchema[C][K];
export function getSettingSchema(category: string, key: string): SettingSchemaEntry | undefined;
export function getSettingSchema(category: string, key: string): SettingSchemaEntry | undefined {
  return (SETTINGS_SCHEMA as Record<string, Record<string, SettingSchemaEntry> | undefined>)[category]?.[key];
}

const settingsManager = new SettingsManager();
export default settingsManager;
