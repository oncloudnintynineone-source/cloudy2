interface TtlEntry<T> {
  value: T;
  fetchedAt: number;
}

interface TtlCacheStore {
  store: Map<string, TtlEntry<unknown>>;
  inflight: Map<string, Promise<unknown>>;
}

/**
 * The two maps live on `globalThis`, not in this module's scope.
 *
 * `next dev` can instantiate this module more than once — the graph that serves
 * server actions is not always the graph that serves route handlers — and a
 * per-module `Map` meant an admin write's `invalidateCachedValue` cleared a copy
 * nobody read, so the next read kept serving the pre-write settings for the full
 * 60s TTL. That is what made a Settings → Feature Flags flip look like a switch
 * that does nothing: the flip had saved, but `/api/dashboard/load` answered from
 * its own stale copy. One map per process makes the invalidation visible to every
 * module instance in it (production runs one graph, so this changes nothing
 * there).
 */
const globalScope = globalThis as typeof globalThis & { __c2TtlCache?: TtlCacheStore };
const { store, inflight } = (globalScope.__c2TtlCache ??= {
  store: new Map<string, TtlEntry<unknown>>(),
  inflight: new Map<string, Promise<unknown>>(),
});

/** Simple cap so an idle instance can't grow the store without bound. */
const MAX_ENTRIES = 32;

/**
 * In-memory TTL cache for global (user-independent) reads — e.g. the pinned
 * events count/list, which are the same for every user and change only on
 * event CRUD. Mirrors the events cache's L1 pattern: per-instance and
 * best-effort, with in-flight coalescing so a burst of callers shares one
 * load. Failed loads are never cached. Callers that need mutation-time
 * freshness call `invalidateCachedValue` alongside their existing
 * invalidation.
 */
export function getCachedValue<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const existing = store.get(key);
  if (existing && Date.now() - existing.fetchedAt < ttlMs) {
    return Promise.resolve(existing.value as T);
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }
  const promise = loader()
    .then((value) => {
      store.set(key, { value, fetchedAt: Date.now() });
      if (store.size > MAX_ENTRIES) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) {
          store.delete(oldest);
        }
      }
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

/** Drop a cached value (and any in-flight load) so the next read reloads. */
export function invalidateCachedValue(key: string): void {
  store.delete(key);
  inflight.delete(key);
}