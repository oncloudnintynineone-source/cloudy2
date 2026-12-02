import { isStoredViewPreview, type StoredViewPreview } from "./viewPreview";

/**
 * Device-local store for remembered view previews (docs/pwa-offline.md §1.18).
 *
 * Deliberately a **separate IndexedDB database** from the dashboard snapshot
 * cache (`cloudy2/dashboardSnapshots`):
 *
 * - the snapshot cache is a warm, LRU, per-context cache that is cleared on
 *   every mutation / filter apply / Force refresh — a preview must survive all
 *   of those (it is "what you last saw", not "what is true now");
 * - the snapshot store is upgraded by deleting and recreating it, which must
 *   never be allowed to wipe remembered previews;
 * - the two stores have independent read paths, so the gallery's small marker
 *   map never rides the dashboard's full-snapshot hydration.
 *
 * One marker per account + tab. There is no TTL: invalidation is a preview
 * version bump, deletion of the view, or sign-out. All functions are safe on
 * the server (they no-op) and swallow IndexedDB failures, so an unavailable /
 * quota-limited / private-mode store degrades to wireframe cards.
 */

const DB_NAME = "cloudy2-view-previews";
const DB_VERSION = 1;
const STORE_NAME = "previews";

/**
 * Wall-clock of the last whole-store purge. A pending/deferred write whose
 * marker predates it is dropped, so a sign-out clear cannot be undone by the
 * outgoing dashboard's idle write (or its unmount flush). Markers are stamped
 * on the visit that produced them, so a genuine post-clear visit still writes.
 */
let clearedAt = 0;

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The per-account key prefix, so one account never reads another's markers. */
function userPrefix(userId: string): string {
  return `${userId}::`;
}

function userRange(userId: string): IDBKeyRange {
  const prefix = userPrefix(userId);
  return IDBKeyRange.bound(prefix, `${prefix}\uffff`);
}

export function viewPreviewStorageKey(userId: string, tabId: string): string {
  return `${userPrefix(userId)}${tabId}`;
}

function runRequest<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, mode);
          const request = operation(tx.objectStore(STORE_NAME));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
          tx.oncomplete = () => db.close();
          tx.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
        } catch {
          db.close();
          resolve(null);
        }
      }),
  );
}

/** Every marker for the account, keyed by tab id. Invalid/stale ones are skipped. */
export async function readViewPreviews(
  userId: string,
): Promise<Map<string, StoredViewPreview>> {
  const out = new Map<string, StoredViewPreview>();
  if (!hasIndexedDb()) return out;
  const values = await runRequest<unknown[]>("readonly", (store) => store.getAll(userRange(userId)));
  for (const value of values ?? []) {
    if (isStoredViewPreview(value)) {
      out.set(value.tabId, value);
    }
  }
  return out;
}

/** Persist one marker (one write per settled visit, coalesced by the hook). */
export async function writeViewPreview(
  userId: string,
  preview: StoredViewPreview,
): Promise<void> {
  if (!hasIndexedDb() || preview.savedAt <= clearedAt) return;
  await runRequest("readwrite", (store) =>
    store.put(preview, viewPreviewStorageKey(userId, preview.tabId)),
  );
}

/** Drop one view's remembered preview (the view was deleted). */
export async function deleteViewPreview(userId: string, tabId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  await runRequest("readwrite", (store) => store.delete(viewPreviewStorageKey(userId, tabId)));
}

/**
 * Drop markers for tabs the account no longer has (views deleted elsewhere, or
 * a stale set after a share import). Keys carry the tab id, so no values are
 * deserialized.
 */
export async function pruneViewPreviews(
  userId: string,
  validTabIds: readonly string[],
): Promise<void> {
  if (!hasIndexedDb()) return;
  const valid = new Set(validTabIds);
  const prefix = userPrefix(userId);
  const keys = await runRequest<IDBValidKey[]>("readonly", (store) =>
    store.getAllKeys(userRange(userId)),
  );
  const stale = (keys ?? []).filter(
    (key): key is string =>
      typeof key === "string" && key.startsWith(prefix) && !valid.has(key.slice(prefix.length)),
  );
  if (stale.length === 0) return;
  await openDb().then(
    (db) =>
      new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          for (const key of stale) {
            store.delete(key);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      }),
  );
}

/** Drop every remembered preview on this device (sign-out / shared-device isolation). */
export async function clearAllViewPreviews(): Promise<void> {
  if (!hasIndexedDb()) return;
  clearedAt = Date.now();
  try {
    await runRequest("readwrite", (store) => store.clear());
  } catch {
    // Best-effort, like the snapshot purge it accompanies.
  }
}
