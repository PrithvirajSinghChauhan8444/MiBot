export interface RequestCache<T> {
  get(loader: () => Promise<T>, force?: boolean): Promise<T>;
  set(value: T): void;
  invalidate(): void;
}

export function createRequestCache<T>(ttlMs: number): RequestCache<T> {
  let value: T | undefined;
  let cachedAt = 0;
  let pending: Promise<T> | undefined;

  return {
    get(loader, force = false) {
      if (!force && value !== undefined && Date.now() - cachedAt < ttlMs) {
        return Promise.resolve(value);
      }
      if (pending) return pending;
      pending = loader()
        .then((loaded) => {
          value = loaded;
          cachedAt = Date.now();
          return loaded;
        })
        .finally(() => {
          pending = undefined;
        });
      return pending;
    },
    set(next) {
      value = next;
      cachedAt = Date.now();
    },
    invalidate() {
      value = undefined;
      cachedAt = 0;
    },
  };
}
