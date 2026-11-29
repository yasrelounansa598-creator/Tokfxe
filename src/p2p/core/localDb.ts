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
    request.onsuccess = () => resolve(request.result);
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
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local database operation failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Local database transaction aborted."));
    tx.oncomplete = () => db.close();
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
  async getAllKeys(store: StoreName): Promise<IDBValidKey[]> {
    return withStore<IDBValidKey[]>(store, "readonly", (s) => s.getAllKeys());
  },
};
