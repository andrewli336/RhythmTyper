// localStorage keys that were renamed
// main.tsx imports this first, so every module finds its new key when it loads
// Old values are moved over once
const MOVED_STORAGE_KEYS: Readonly<Record<string, string>> = {
  beatmapSortBy: 'mapSortBy',
  beatmapSelectedCollection: 'mapSelectedCollection',
  beatmapStatusLastSync: 'mapStatusLastSync',
  beatmapStatusSyncedIds: 'mapStatusSyncedIds',
  beatmapStatusLastFullSync: 'mapStatusLastFullSync',
};

function moveStorageKeys(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, moved: Readonly<Record<string, string>> = MOVED_STORAGE_KEYS,
): void {
  for (const [from, to] of Object.entries(moved)) {
    const value = storage.getItem(from);
    if (value === null) continue;
    if (storage.getItem(to) === null) storage.setItem(to, value);
    storage.removeItem(from);
  }
}

try {
  if (typeof localStorage !== 'undefined') moveStorageKeys(localStorage);
} catch (error) {
  // Storage might not be available (private mode, quota), and then the keys just start fresh
  console.error(error);
}
