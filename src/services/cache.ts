interface CacheRecord<T> {
  value: T;
  cachedAt: number;
  expiresAt: number;
}

const STORAGE_PREFIX = 'meteo_radar_cache_v1:';
const MAX_MEMORY_ENTRIES = 50;

const memoryCache = new Map<string, CacheRecord<unknown>>();

function isBrowserStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function pruneMemoryCache(): void {
  const now = Date.now();
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  while (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (!oldestKey) break;
    memoryCache.delete(oldestKey);
  }
}

export function getCached<T>(key: string): { value: T; cachedAt: number } | null {
  const now = Date.now();

  const memEntry = memoryCache.get(key) as CacheRecord<T> | undefined;
  if (memEntry) {
    if (memEntry.expiresAt > now) {
      return { value: memEntry.value, cachedAt: memEntry.cachedAt };
    }
    memoryCache.delete(key);
  }

  if (!isBrowserStorageAvailable()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as CacheRecord<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= now) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }

    memoryCache.set(key, parsed);
    return { value: parsed.value, cachedAt: parsed.cachedAt };
  } catch {
    return null;
  }
}

export function setCached<T>(key: string, value: T, ttlMs: number): void {
  const now = Date.now();
  const record: CacheRecord<T> = {
    value,
    cachedAt: now,
    expiresAt: now + ttlMs,
  };

  memoryCache.set(key, record);
  pruneMemoryCache();

  if (!isBrowserStorageAvailable()) {
    return;
  }

  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(record));
  } catch {
    // Ignore quota or privacy mode errors; in-memory cache still works
  }
}
