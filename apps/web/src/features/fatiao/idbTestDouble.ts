import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import type {
  FatiaoFileStore,
  FatiaoListResult,
  FatiaoReadResult,
  FatiaoWriteResult,
} from "@t3tools/shared/fatiaoStorage";

interface StoredRow {
  path: string;
  contents: string;
  revision: string;
  updatedAt: string;
}

const MEMORY_CONFLICT = "The file changed in this test store.";

export function createFatiaoMemoryFileStore(): FatiaoFileStore {
  const files = new Map<string, string>();
  const normalize = (path: string) => path.replace(/^\/+|\/+$/g, "");

  const listEntries = async (directoryPath: string): Promise<FatiaoListResult> => {
    const directory = normalize(directoryPath);
    const prefix = directory === "" ? "" : `${directory}/`;
    const entries = new Map<string, { path: string; kind: "file" | "directory" }>();
    for (const filePath of files.keys()) {
      if (prefix !== "" && !filePath.startsWith(prefix)) continue;
      const remainder = filePath.slice(prefix.length);
      if (remainder.length === 0) continue;
      const slash = remainder.indexOf("/");
      if (slash === -1) {
        entries.set(filePath, { path: filePath, kind: "file" });
      } else {
        const childPath = `${prefix}${remainder.slice(0, slash)}`;
        entries.set(childPath, { path: childPath, kind: "directory" });
      }
    }
    return {
      status: "ok",
      entries: [...entries.values()].sort((left, right) => left.path.localeCompare(right.path)),
    };
  };

  const readFile = async (relativePath: string): Promise<FatiaoReadResult> => {
    const path = normalize(relativePath);
    const contents = files.get(path);
    if (contents === undefined) return { status: "missing" };
    return { status: "ok", contents, revision: fileContentRevision(contents) };
  };

  const writeFile = async (
    relativePath: string,
    contents: string,
    options?: { readonly ifRevisions?: ReadonlyArray<string> },
  ): Promise<FatiaoWriteResult> => {
    const path = normalize(relativePath);
    const existing = files.get(path);
    const currentRevision = existing === undefined ? null : fileContentRevision(existing);
    if (options?.ifRevisions !== undefined) {
      if (currentRevision === null || !options.ifRevisions.includes(currentRevision)) {
        return { status: "conflict", message: MEMORY_CONFLICT };
      }
    }
    files.set(path, contents);
    return { status: "ok" };
  };

  return { listEntries, readFile, writeFile };
}

interface FakeRequest {
  result: unknown;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onupgradeneeded: (() => void) | null;
  onblocked: (() => void) | null;
}

function makeFakeRequest(result?: unknown): FakeRequest {
  return {
    result,
    error: null,
    onsuccess: null,
    onerror: null,
    onupgradeneeded: null,
    onblocked: null,
  };
}

class FakeStoreData {
  readonly rows = new Map<string, StoredRow>();
}

class FakeTransaction {
  oncomplete: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onerror: (() => void) | null = null;
  error: Error | null = null;
  private readonly queue: Array<() => void> = [];
  private finished = false;
  private done: (() => void) | null = null;

  constructor(
    private readonly data: FakeStoreData,
    private readonly readwrite: boolean,
  ) {}

  begin(done: () => void) {
    this.done = done;
    this.step();
  }

  abort() {
    if (this.finished) return;
    this.finished = true;
    this.error = new Error("Aborted");
    this.done?.();
    this.onabort?.();
  }

  objectStore(_name: string): IDBObjectStore {
    return {
      get: (key: string) =>
        this.enqueue((request) => {
          request.result = this.data.rows.get(key);
        }),
      getAll: () =>
        this.enqueue((request) => {
          request.result = [...this.data.rows.values()];
        }),
      put: (value: unknown) =>
        this.enqueue((request) => {
          if (!this.readwrite) throw new Error("ReadOnlyError");
          const row = value as StoredRow;
          this.data.rows.set(row.path, { ...row });
          request.result = row.path;
        }),
    } as unknown as IDBObjectStore;
  }

  private enqueue(operation: (request: FakeRequest) => void): FakeRequest {
    if (this.finished) throw new Error("TransactionInactiveError");
    const request = makeFakeRequest();
    this.queue.push(() => {
      try {
        operation(request);
        request.onsuccess?.();
      } catch (error) {
        request.error = error instanceof Error ? error : new Error(String(error));
        this.error = request.error;
        request.onerror?.();
        this.finished = true;
        this.done?.();
        this.onabort?.();
      }
    });
    return request;
  }

  private step() {
    if (this.finished) return;
    const item = this.queue.shift();
    if (item === undefined) {
      this.finished = true;
      this.done?.();
      if (this.error !== null) this.onabort?.();
      else this.oncomplete?.();
      return;
    }
    item();
    if (!this.finished) queueMicrotask(() => this.step());
  }
}

class FakeDatabase {
  readonly stores = new Map<string, FakeStoreData>();
  version = 0;
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  private tail: Promise<void> = Promise.resolve();
  readonly objectStoreNames: { contains(name: string): boolean };

  constructor() {
    this.objectStoreNames = { contains: (name: string) => this.stores.has(name) };
  }

  createObjectStore(name: string): IDBObjectStore {
    this.stores.set(name, new FakeStoreData());
    return { name } as unknown as IDBObjectStore;
  }

  close() {
    this.onclose?.();
  }

  transaction(
    storeName: string | string[],
    mode: "readonly" | "readwrite" = "readonly",
  ): IDBTransaction {
    const names = Array.isArray(storeName) ? storeName : [storeName];
    const data = this.stores.get(names[0] ?? "");
    if (data === undefined) throw new Error(`Object store ${String(names[0])} not found`);
    const transaction = new FakeTransaction(data, mode === "readwrite");
    const previous = this.tail;
    let release: () => void = () => undefined;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    void previous.then(() => transaction.begin(release));
    return transaction as unknown as IDBTransaction;
  }
}

export class FakeIndexedDb {
  private readonly databases = new Map<string, FakeDatabase>();

  open(name: string, version = 1): IDBOpenDBRequest {
    const request = makeFakeRequest();
    queueMicrotask(() => {
      let database = this.databases.get(name);
      if (database === undefined) {
        database = new FakeDatabase();
        this.databases.set(name, database);
      }
      request.result = database;
      if (database.version < version) {
        database.version = version;
        request.onupgradeneeded?.();
      }
      request.onsuccess?.();
    });
    return request as unknown as IDBOpenDBRequest;
  }

  deleteDatabase(name: string): IDBOpenDBRequest {
    this.databases.delete(name);
    const request = makeFakeRequest();
    queueMicrotask(() => request.onsuccess?.());
    return request as unknown as IDBOpenDBRequest;
  }
}

export function createBlockedIndexedDb(): IDBFactory {
  return {
    open: () => {
      const request = makeFakeRequest();
      queueMicrotask(() => request.onblocked?.());
      return request;
    },
  } as unknown as IDBFactory;
}
