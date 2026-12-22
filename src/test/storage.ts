// An in-memory localStorage for vitest's node environment, seeded as a returning
// player so the settings singleton doesn't measure window.screen, which node lacks

// SettingsManager's storage key
const SETTINGS_KEY = 'rhythmTyper_settings_v1';

function installMemoryStorage(store = new Map<string, string>()): Map<string, string> {
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, String(value)); },
    removeItem: (key: string) => { store.delete(key); },
  } as unknown as Storage;
  return store;
}

// Stores a settings blob, where having "ui" marks a returning player
function seedSettings(store: Map<string, string>, settings: Record<string, unknown> = {}): void {
  store.set(SETTINGS_KEY, JSON.stringify({ ui: { scale: 1 }, ...settings }));
}

export function installSettingsStorage(settings: Record<string, unknown> = {}): Map<string, string> {
  const store = installMemoryStorage();
  seedSettings(store, settings);
  return store;
}
