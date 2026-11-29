const DB_NAME = "fextok-local";
const DB_VERSION = 1;
const STORES = ["identity", "media", "records"] as const;

type StoreName = (typeof STORES)[number];

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Close stale connections so a future schema upgrade is not blocked by this tab.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open local database."));
    request.onblocked = () => reject(new Error("Local database upgrade is blocked by another tab."));
  });
}

async function withStore<T>(
  storeName: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();

  return new Promise<T>((resolve, reject) => {
    let request: IDBRequest<T>;
    let result: T;
    let settled = false;

    const fail = (error: DOMException | Error | null, fallback: string) => {
      if (settled) return;
      settled = true;
      reject(error ?? new Error(fallback));
    };

    try {
      const tx = db.transaction(storeName, mode);
      request = action(tx.objectStore(storeName));

      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => {
        fail(request.error, "Local database operation failed.");
      };
      tx.oncomplete = () => {
        db.close();
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      tx.onabort = () => {
        db.close();
        fail(tx.error, "Local database transaction aborted.");
      };
      tx.onerror = () => {
        // The transaction's abort event provides the final failure reason.
      };
    } catch (error) {
      db.close();
      fail(error instanceof Error ? error : new Error("Local database operation failed."), "Local database operation failed.");
    }
  });
}

export const localDb = {
  get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
    return withStore<T | undefined>(store, "readonly", (s) => s.get(key));
  },
  put<T>(store: StoreName, key: IDBValidKey, value: T): Promise<IDBValidKey> {
    return withStore<IDBValidKey>(store, "readwrite", (s) => s.put(value, key));
  },
  delete(store: StoreName, key: IDBValidKey): Promise<undefined> {
    return withStore<undefined>(store, "readwrite", (s) => s.delete(key));
  },
  getAll<T>(store: StoreName): Promise<T[]> {
    return withStore<T[]>(store, "readonly", (s) => s.getAll());
  },
  getAllKeys(store: StoreName): Promise<IDBValidKey[]> {
    return withStore<IDBValidKey[]>(store, "readonly", (s) => s.getAllKeys());
  },
};
