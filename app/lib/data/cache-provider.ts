import type { State } from "swr";

const DATABASE_NAME = "shortlist-swr-cache";
const STORE_NAME = "entries";
const MEMORY_ONLY_PREFIXES = [
  "/api/tmdb/",
  "$inf$/api/tmdb/",
  "/api/movies/",
  "/data/",
];

const isPersisted = (key: string) =>
  !MEMORY_ONLY_PREFIXES.some((prefix) => key.startsWith(prefix));

interface CacheLine extends State<unknown, unknown> {
  _k?: unknown;
}

interface SavedEntry extends Pick<CacheLine, "data" | "_k"> {
  userId: string;
  key: string;
}

const connections = new WeakMap<IDBFactory, Promise<IDBDatabase | undefined>>();

function openDatabase(factory: IDBFactory) {
  const existing = connections.get(factory);
  if (existing) return existing;

  const connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, {
        keyPath: ["userId", "key"],
      });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      // The request can still succeed later; don't retain that connection.
      request.onsuccess = () => request.result.close();
      reject(new Error("Opening the SWR cache was blocked by another tab."));
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onclose = () => connections.delete(factory);
      database.onversionchange = () => {
        database.close();
        connections.delete(factory);
      };
      resolve(database);
    };
  }).catch((error: unknown) => {
    console.error("Unable to open the saved SWR cache.", error);
    return undefined;
  });

  connections.set(factory, connection);
  return connection;
}

async function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => { readonly result: T },
) {
  const factory = window.indexedDB;
  if (!factory) return;
  const database = await openDatabase(factory);
  if (!database) return;
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    transaction.onabort = () => reject(transaction.error);
    const request = operation(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve(request.result);
  });
}

function accountRange(userId: string) {
  // An array sorts after every string in an IndexedDB compound key.
  return IDBKeyRange.bound([userId, ""], [userId, []]);
}

function discardLegacyEntries(userId: string) {
  const account = encodeURIComponent(userId);
  try {
    window.localStorage.removeItem(`shortlist:swr-cache:${account}`);
    window.localStorage.removeItem(`shortlist:swr-cache:v2:${account}`);
  } catch (error) {
    console.error("Unable to discard the old SWR cache.", error);
  }
}

class PersistentCache extends Map<string, CacheLine> {
  // Track live changes until the disk snapshot arrives, including deletions.
  private changedDuringHydration: Set<string> | undefined = new Set();
  private hydration?: Promise<void>;

  constructor(private readonly userId?: string) {
    super();
  }

  hydrate() {
    return (this.hydration ??= this.restore());
  }

  private async restore() {
    if (!this.userId || typeof window === "undefined") return;
    const userId = this.userId;
    discardLegacyEntries(userId);

    try {
      const entries: SavedEntry[] | undefined = await transact(
        "readonly",
        (store) => store.getAll(accountRange(userId)),
      );
      entries?.forEach(({ key, data, _k }) => {
        if (
          this.changedDuringHydration &&
          !this.changedDuringHydration.has(key) &&
          isPersisted(key)
        ) {
          super.set(key, { ...this.get(key), data, _k });
        }
      });
    } catch (error) {
      console.error("Unable to read the saved SWR cache.", error);
    } finally {
      this.changedDuringHydration = undefined;
    }
  }

  override set(key: string, value: CacheLine) {
    const previous = this.get(key);
    super.set(key, value);
    if (!isPersisted(key) || !("data" in value)) return this;

    if (
      !previous ||
      !("data" in previous) ||
      !Object.is(previous.data, value.data) ||
      !Object.is(previous._k, value._k)
    ) {
      this.changedDuringHydration?.add(key);
      const { data, _k } = value;
      this.write((store, userId) =>
        data === undefined
          ? store.delete([userId, key])
          : store.put({ userId, key, data, _k } satisfies SavedEntry),
      );
    }
    return this;
  }

  override delete(key: string) {
    if (isPersisted(key)) {
      this.changedDuringHydration?.add(key);
      this.write((store, userId) => store.delete([userId, key]));
    }
    return super.delete(key);
  }

  override clear() {
    this.changedDuringHydration = undefined;
    super.clear();
    this.write((store, userId) => store.delete(accountRange(userId)));
  }

  private write(
    operation: (
      store: IDBObjectStore,
      userId: string,
    ) => IDBRequest<IDBValidKey> | IDBRequest<undefined>,
  ) {
    if (!this.userId || typeof window === "undefined") return;
    const userId = this.userId;
    void transact("readwrite", (store) => operation(store, userId)).catch(
      (error: unknown) => {
        console.error("Unable to save the SWR cache.", error);
      },
    );
  }
}

export function createCacheProvider(userId?: string) {
  return new PersistentCache(userId);
}
