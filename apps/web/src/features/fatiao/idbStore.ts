import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import type {
  FatiaoFileStore,
  FatiaoListEntry,
  FatiaoListResult,
  FatiaoReadResult,
  FatiaoWriteResult,
} from "@t3tools/shared/fatiaoStorage";

import { FATIAO_IDB_PREFIX } from "./constants";

const ENTRIES_STORE = "entries";
const DATABASE_VERSION = 1;
const MISSING_INDEXED_DB = "IndexedDB is unavailable in this browser context.";
const BLOCKED_INDEXED_DB = "IndexedDB is blocked by another tab.";
const INVALID_STORAGE_PATH = "Invalid Fatiao storage path.";

export interface FatiaoIdbFileEntry {
  readonly path: string;
  readonly contents: string;
  readonly revision: string;
  readonly updatedAt: string;
}

const openDatabases = new Map<string, Promise<IDBDatabase>>();

export function fatiaoIdbDatabaseName(scopeKey: string): string {
  return `${FATIAO_IDB_PREFIX}${scopeKey}`;
}

export function fatiaoSyncChannelName(scopeKey: string): string {
  return `${FATIAO_IDB_PREFIX}sync:${scopeKey}`;
}

function describeIdbError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  if (typeof error === "object" && error !== null) {
    const message = (error as { readonly message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0) return message;
  }
  return fallback;
}

function normalizeFatiaoPath(path: string): string | null {
  const trimmed = path.trim();
  if (trimmed === "" || trimmed === "/") return "";
  const segments = trimmed.split("/").filter((segment) => segment.length > 0 && segment !== ".");
  if (segments.some((segment) => segment === "..")) return null;
  return segments.join("/");
}

function toFileEntry(value: unknown): FatiaoIdbFileEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.path !== "string" || typeof record.contents !== "string") return null;
  return {
    path: record.path,
    contents: record.contents,
    revision:
      typeof record.revision === "string" ? record.revision : fileContentRevision(record.contents),
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
  };
}

function openDatabase(dbName: string): Promise<IDBDatabase> {
  const cached = openDatabases.get(dbName);
  if (cached !== undefined) return cached;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error(MISSING_INDEXED_DB));
  }
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(dbName, DATABASE_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRIES_STORE)) {
        db.createObjectStore(ENTRIES_STORE, { keyPath: "path" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) {
        try {
          db.close();
        } catch {
          // The connection is already unusable.
        }
        return;
      }
      settled = true;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // The connection is already closed.
        }
        openDatabases.delete(dbName);
      };
      db.onclose = () => {
        if (openDatabases.get(dbName) === opening) openDatabases.delete(dbName);
      };
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Unknown IndexedDB error."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error(BLOCKED_INDEXED_DB));
    };
  });
  openDatabases.set(dbName, opening);
  void opening.catch(() => {
    if (openDatabases.get(dbName) === opening) openDatabases.delete(dbName);
  });
  return opening;
}

function readAllRows(db: IDBDatabase): Promise<FatiaoIdbFileEntry[]> {
  return new Promise<FatiaoIdbFileEntry[]>((resolve, reject) => {
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(ENTRIES_STORE, "readonly");
    } catch (error) {
      reject(error);
      return;
    }
    const request = transaction.objectStore(ENTRIES_STORE).getAll();
    request.onsuccess = () => {
      const rows = Array.isArray(request.result) ? request.result : [];
      const entries: FatiaoIdbFileEntry[] = [];
      for (const row of rows) {
        const entry = toFileEntry(row);
        if (entry !== null) entries.push(entry);
      }
      resolve(entries);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Unknown IndexedDB read error."));
    };
  });
}

export async function listAllFatiaoIdbFiles(dbName: string): Promise<FatiaoIdbFileEntry[]> {
  const db = await openDatabase(dbName);
  const entries = await readAllRows(db);
  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

function directChildren(
  directory: string,
  files: ReadonlyArray<FatiaoIdbFileEntry>,
): FatiaoListEntry[] {
  const prefix = directory === "" ? "" : `${directory}/`;
  const entries = new Map<string, FatiaoListEntry>();
  for (const file of files) {
    if (prefix !== "" && !file.path.startsWith(prefix)) continue;
    const remainder = file.path.slice(prefix.length);
    if (remainder.length === 0) continue;
    const slash = remainder.indexOf("/");
    if (slash === -1) {
      entries.set(file.path, { path: file.path, kind: "file" });
      continue;
    }
    const childPath = `${prefix}${remainder.slice(0, slash)}`;
    entries.set(childPath, { path: childPath, kind: "directory" });
  }
  return [...entries.values()].sort((left, right) => left.path.localeCompare(right.path));
}

export function createFatiaoIdbFileStore(dbName: string): FatiaoFileStore {
  const listEntries = async (directoryPath: string): Promise<FatiaoListResult> => {
    const directory = normalizeFatiaoPath(directoryPath);
    if (directory === null) {
      return { status: "error", message: INVALID_STORAGE_PATH };
    }
    try {
      const files = await listAllFatiaoIdbFiles(dbName);
      return { status: "ok", entries: directChildren(directory, files) };
    } catch (error) {
      return {
        status: "error",
        message: describeIdbError(error, `Could not list ${directoryPath || "/"}.`),
      };
    }
  };

  const readFile = async (relativePath: string): Promise<FatiaoReadResult> => {
    const path = normalizeFatiaoPath(relativePath);
    if (path === null || path === "") {
      return { status: "error", message: INVALID_STORAGE_PATH };
    }
    try {
      const db = await openDatabase(dbName);
      const record = await new Promise<FatiaoIdbFileEntry | undefined>((resolve, reject) => {
        let transaction: IDBTransaction;
        try {
          transaction = db.transaction(ENTRIES_STORE, "readonly");
        } catch (error) {
          reject(error);
          return;
        }
        const request = transaction.objectStore(ENTRIES_STORE).get(path);
        request.onsuccess = () => {
          resolve(toFileEntry(request.result) ?? undefined);
        };
        request.onerror = () => {
          reject(request.error ?? new Error("Unknown IndexedDB read error."));
        };
      });
      if (record === undefined) return { status: "missing" };
      return { status: "ok", contents: record.contents, revision: record.revision };
    } catch (error) {
      return {
        status: "error",
        message: describeIdbError(error, `Could not read ${relativePath}.`),
      };
    }
  };

  const writeFile = async (
    relativePath: string,
    contents: string,
    options?: { readonly ifRevisions?: ReadonlyArray<string> },
  ): Promise<FatiaoWriteResult> => {
    const path = normalizeFatiaoPath(relativePath);
    if (path === null || path === "") {
      return { status: "error", message: INVALID_STORAGE_PATH };
    }
    try {
      const db = await openDatabase(dbName);
      return await new Promise<FatiaoWriteResult>((resolve) => {
        let settled = false;
        const finish = (result: FatiaoWriteResult) => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        let transaction: IDBTransaction;
        try {
          transaction = db.transaction(ENTRIES_STORE, "readwrite");
        } catch (error) {
          finish({
            status: "error",
            message: describeIdbError(error, `Could not write ${relativePath}.`),
          });
          return;
        }
        const store = transaction.objectStore(ENTRIES_STORE);
        const ifRevisions = options?.ifRevisions;
        const conflictMessage = `The file changed in local storage: ${relativePath}`;
        let conflicted = false;
        let failureMessage: string | null = null;
        const getRequest = store.get(path);
        getRequest.onerror = () => {
          // A failed request aborts the transaction; onabort reports the error.
        };
        getRequest.onsuccess = () => {
          const current = toFileEntry(getRequest.result);
          if (ifRevisions !== undefined) {
            const currentRevision = current?.revision ?? null;
            if (currentRevision === null || !ifRevisions.includes(currentRevision)) {
              conflicted = true;
              return;
            }
          }
          try {
            store.put({
              path,
              contents,
              revision: fileContentRevision(contents),
              updatedAt: new Date().toISOString(),
            } satisfies FatiaoIdbFileEntry);
          } catch (error) {
            failureMessage = describeIdbError(error, `Could not write ${relativePath}.`);
            try {
              transaction.abort();
            } catch {
              finish({ status: "error", message: failureMessage });
            }
          }
        };
        transaction.oncomplete = () => {
          if (conflicted) {
            finish({ status: "conflict", message: conflictMessage });
            return;
          }
          finish({ status: "ok" });
        };
        transaction.onabort = () => {
          if (conflicted) {
            finish({ status: "conflict", message: conflictMessage });
            return;
          }
          finish({
            status: "error",
            message:
              failureMessage ??
              describeIdbError(transaction.error, `Could not write ${relativePath}.`),
          });
        };
        transaction.onerror = () => {
          if (conflicted) finish({ status: "conflict", message: conflictMessage });
        };
      });
    } catch (error) {
      return {
        status: "error",
        message: describeIdbError(error, `Could not write ${relativePath}.`),
      };
    }
  };

  return { listEntries, readFile, writeFile };
}

export interface FatiaoCrossTabSync {
  readonly supported: boolean;
  notify(): void;
  close(): void;
}

function newSenderId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

let tabSyncOriginId: string | null = null;

export function fatiaoTabSyncOriginId(): string {
  tabSyncOriginId ??= newSenderId();
  return tabSyncOriginId;
}

export function createFatiaoCrossTabSync(
  channelName: string,
  onExternalChange: () => void,
  options?: { readonly originId?: string | undefined },
): FatiaoCrossTabSync {
  if (typeof BroadcastChannel === "undefined") {
    return { supported: false, notify: () => undefined, close: () => undefined };
  }
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(channelName);
  } catch {
    return { supported: false, notify: () => undefined, close: () => undefined };
  }
  const senderId = options?.originId ?? newSenderId();
  let closed = false;
  const onMessage = (event: MessageEvent) => {
    if (closed) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const message = data as { readonly type?: unknown; readonly senderId?: unknown };
    if (message.type !== "fatiao-changed" || message.senderId === senderId) return;
    onExternalChange();
  };
  channel.addEventListener("message", onMessage);
  return {
    supported: true,
    notify: () => {
      if (closed) return;
      try {
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
        channel.postMessage({ type: "fatiao-changed", senderId, at: Date.now() });
      } catch {
        // A closed channel only loses a change hint; readers still reload on mount.
      }
    },
    close: () => {
      if (closed) return;
      closed = true;
      try {
        channel.removeEventListener("message", onMessage);
        channel.close();
      } catch {
        // The channel is already closed.
      }
    },
  };
}
