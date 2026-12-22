// A cache of at most `max` entries that drops the least recently used one first
// When `make()` returns null or undefined, `get` returns it without caching it
interface LruCache<K, V> {
  get(key: K, make: () => V | null | undefined): V | null | undefined;
}

export function lruCache<K, V>(max: number): LruCache<K, V> {
  const entries = new Map<K, V>();
  return {
    get(key, make) {
      if (entries.has(key)) {
        const value = entries.get(key)!;
        entries.delete(key);
        entries.set(key, value);
        return value;
      }
      const value = make();
      if (value == null) return value;
      if (entries.size >= max) entries.delete(entries.keys().next().value!);
      entries.set(key, value);
      return value;
    },
  };
}
