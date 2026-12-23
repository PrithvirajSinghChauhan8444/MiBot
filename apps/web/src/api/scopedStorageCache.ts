interface StorageEnvelope<T> {
  scope: string;
  cachedAt: number;
  value: T;
}

interface StringStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ScopedStorageCache<T> {
  read(): T | undefined;
  write(value: T): void;
  clear(): void;
}

export function createScopedStorageCache<T>(
  getStorage: () => StringStorage | undefined,
  key: string,
  maxAgeMs: number,
  getScope: () => string,
  now: () => number = Date.now
): ScopedStorageCache<T> {
  const clear = () => {
    try {
      getStorage()?.removeItem(key);
    } catch {
      // Storage may be disabled by browser privacy settings.
    }
  };

  return {
    read() {
      try {
        const raw = getStorage()?.getItem(key);
        if (!raw) return undefined;
        const envelope = JSON.parse(raw) as StorageEnvelope<T>;
        if (
          envelope.scope !== getScope() ||
          typeof envelope.cachedAt !== 'number' ||
          now() - envelope.cachedAt > maxAgeMs ||
          envelope.value === undefined
        ) {
          clear();
          return undefined;
        }
        return envelope.value;
      } catch {
        clear();
        return undefined;
      }
    },
    write(value) {
      try {
        getStorage()?.setItem(key, JSON.stringify({
          scope: getScope(),
          cachedAt: now(),
          value,
        }));
      } catch {
        // Keep the in-memory cache usable when browser storage is unavailable.
      }
    },
    clear,
  };
}
