import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import {
  createFatiaoCard,
  fatiaoAttemptPath,
  fatiaoCardBackupPath,
  fatiaoCardPath,
  listFatiaoAttempts,
  readFatiaoBackupPreview,
  restoreFatiaoCardFromRaw,
  saveFatiaoCard,
  scanFatiaoData,
  serializeFatiaoCard,
  updateFatiaoAttempt,
  writeNewFatiaoAttempt,
  type FatiaoAttempt,
  type FatiaoCard,
} from "@t3tools/shared/fatiaoStorage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  createFatiaoCrossTabSync,
  createFatiaoIdbFileStore,
  fatiaoIdbDatabaseName,
  listAllFatiaoIdbFiles,
} from "./idbStore";
import { FakeIndexedDb, createBlockedIndexedDb } from "./idbTestDouble";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");
const CREATED_AT = "2026-12-29T04:00:00.000Z";

let dbCounter = 0;

function freshDbName(): string {
  dbCounter += 1;
  return fatiaoIdbDatabaseName(`unit-${dbCounter}`);
}

function makeCard(id: string, overrides: Partial<FatiaoCard> = {}): FatiaoCard {
  return {
    id,
    schemaVersion: 1,
    title: "确认接口字段",
    body: "旧响应缺少 resultUrl 时，界面隐藏链接。",
    sourceRefs: [],
    project: { environmentId, projectId, projectTitle: "示例项目" },
    target: null,
    intent: null,
    progress: "todo",
    plannedDate: null,
    manualOnly: false,
    adoptedPlan: null,
    version: 1,
    acceptance: "给出字段说明",
    rank: 1024,
    blockedBy: [],
    activeAttempt: null,
    decision: null,
    decisions: [],
    lane: "idea",
    round: 0,
    threadBinding: null,
    pendingDispatch: null,
    pendingDraft: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    deletedAt: null,
    ...overrides,
  };
}

function makeAttempt(card: FatiaoCard, overrides: Partial<FatiaoAttempt> = {}): FatiaoAttempt {
  return {
    id: "attempt-1",
    cardId: card.id,
    schemaVersion: 1,
    round: 1,
    commandId: CommandId.make("command-1"),
    threadId: ThreadId.make("thread-1"),
    messageId: MessageId.make("message-1"),
    runId: null,
    environmentId,
    projectId,
    threadMode: "new",
    intent: "research",
    title: card.title,
    prompt: "请先复现并给依据。",
    acceptance: card.acceptance,
    target: {
      environmentId,
      projectId,
      projectTitle: "示例项目",
      modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
      runtimeMode: "approval-required",
      interactionMode: "default",
    },
    workspace: { mode: "local" },
    dispatchStatus: "pending",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal("indexedDB", new FakeIndexedDb());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createFatiaoIdbFileStore", () => {
  it("reports an empty live store as ok and lists direct children like the file store", async () => {
    const store = createFatiaoIdbFileStore(freshDbName());
    expect(await store.listEntries("")).toEqual({ status: "ok", entries: [] });
    expect(await store.readFile("fatiao/meta.json", { allowMissing: true })).toEqual({
      status: "missing",
    });

    await store.writeFile("fatiao/meta.json", "{}");
    await store.writeFile("fatiao/cards/2026-12/card-a.json", "{}");
    await store.writeFile("fatiao/cards/2026-12/card-a.attempts/attempt-1.json", "{}");

    expect(await store.listEntries("")).toEqual({
      status: "ok",
      entries: [{ path: "fatiao", kind: "directory" }],
    });
    expect(await store.listEntries("fatiao")).toEqual({
      status: "ok",
      entries: [
        { path: "fatiao/cards", kind: "directory" },
        { path: "fatiao/meta.json", kind: "file" },
      ],
    });
    expect(await store.listEntries("fatiao/cards")).toEqual({
      status: "ok",
      entries: [{ path: "fatiao/cards/2026-12", kind: "directory" }],
    });
    expect(await store.listEntries("fatiao/cards/2026-12")).toEqual({
      status: "ok",
      entries: [
        { path: "fatiao/cards/2026-12/card-a.attempts", kind: "directory" },
        { path: "fatiao/cards/2026-12/card-a.json", kind: "file" },
      ],
    });
    expect(await store.listEntries("fatiao/cards/2026-12/card-a.attempts")).toEqual({
      status: "ok",
      entries: [{ path: "fatiao/cards/2026-12/card-a.attempts/attempt-1.json", kind: "file" }],
    });
    expect(await store.listEntries("missing")).toEqual({ status: "ok", entries: [] });
  });

  it("checks ifRevisions atomically inside one readwrite transaction", async () => {
    const dbName = freshDbName();
    const store = createFatiaoIdbFileStore(dbName);
    const path = "fatiao/cards/2026-12/card-a.json";
    expect(await store.writeFile(path, "first")).toEqual({ status: "ok" });
    const firstRead = await store.readFile(path);
    expect(firstRead.status).toBe("ok");
    const firstRevision = firstRead.revision!;
    expect(firstRevision).toBe(fileContentRevision("first"));

    const stale = await store.writeFile(path, "second", { ifRevisions: ["stale"] });
    expect(stale.status).toBe("conflict");
    expect((await store.readFile(path)).contents).toBe("first");

    const matching = await store.writeFile(path, "second", { ifRevisions: [firstRevision] });
    expect(matching).toEqual({ status: "ok" });
    const secondRead = await store.readFile(path);
    expect(secondRead.contents).toBe("second");
    const secondRevision = secondRead.revision!;

    const [left, right] = await Promise.all([
      store.writeFile(path, "window-a", { ifRevisions: [secondRevision] }),
      store.writeFile(path, "window-b", { ifRevisions: [secondRevision] }),
    ]);
    expect([left.status, right.status].sort()).toEqual(["conflict", "ok"]);
    const finalRead = await store.readFile(path);
    expect(["window-a", "window-b"]).toContain(finalRead.contents);
    expect(finalRead.revision).toBe(fileContentRevision(finalRead.contents!));
  });

  it("supports scan, backups, corrupt-file recovery and attempt records", async () => {
    const dbName = freshDbName();
    const store = createFatiaoIdbFileStore(dbName);
    const card = makeCard("card-a");
    const created = await createFatiaoCard({ store, card });
    expect(created.status).toBe("saved");
    const initialRevision = created.revision!;

    const scan = await scanFatiaoData({ store });
    expect(scan.directoryState).toBe("has_cards");
    expect(scan.meta).toBeNull();
    expect(scan.issues).toHaveLength(0);
    expect(scan.cards.map((record) => record.card.id)).toEqual(["card-a"]);
    expect(scan.cards[0]?.revision).toBe(initialRevision);

    const updated = { ...card, title: "第一版", version: 2, updatedAt: "2026-12-29T04:10:00.000Z" };
    const saved = await saveFatiaoCard({ store, card: updated, expectedRevision: initialRevision });
    expect(saved.status).toBe("saved");
    const backup = await readFatiaoBackupPreview({ store, card });
    expect(backup.status).toBe("ok");
    if (backup.status !== "ok") return;
    expect(backup.card?.title).toBe(card.title);
    expect(backup.revision).toBe(initialRevision);

    const stale = { ...card, title: "过期窗口", updatedAt: "2026-12-29T04:20:00.000Z" };
    const conflict = await saveFatiaoCard({
      store,
      card: stale,
      expectedRevision: initialRevision,
    });
    expect(conflict.status).toBe("conflict");
    expect(conflict.disk?.card.title).toBe("第一版");

    await store.writeFile(fatiaoCardPath(card.createdAt, card.id), "{ broken");
    const corrupted = await scanFatiaoData({ store });
    expect(corrupted.cards).toHaveLength(0);
    expect(corrupted.issues[0]).toMatchObject({ reason: "corrupt_json", preview: "{ broken" });
    const restored = await restoreFatiaoCardFromRaw({
      store,
      path: fatiaoCardPath(card.createdAt, card.id),
      contents: serializeFatiaoCard(backup.card!),
      expectedCurrentRevision: corrupted.issues[0]?.revision ?? null,
    });
    expect(restored.status).toBe("saved");
    const afterRestore = await scanFatiaoData({ store });
    expect(afterRestore.cards.map((record) => record.card.title)).toEqual([card.title]);
    expect((await store.readFile(fatiaoCardBackupPath(card.createdAt, card.id))).status).toBe("ok");

    const attempt = makeAttempt(card);
    const written = await writeNewFatiaoAttempt({
      store,
      attempt,
      cardCreatedAt: card.createdAt,
    });
    expect(written.status).toBe("saved");
    const listed = await listFatiaoAttempts({ store, card });
    expect(listed.status).toBe("ok");
    if (listed.status !== "ok") return;
    expect(listed.attempts.map((record) => record.attempt.id)).toEqual(["attempt-1"]);
    expect(listed.attempts[0]?.path).toBe(fatiaoAttemptPath(card.createdAt, card.id, attempt.id));

    const sent = {
      ...attempt,
      dispatchStatus: "sent" as const,
      runId: "run-1" as FatiaoAttempt["runId"],
      updatedAt: "2026-12-29T04:30:00.000Z",
    };
    const staleAttempt = await updateFatiaoAttempt({
      store,
      attempt: sent,
      expectedRevision: "stale",
      cardCreatedAt: card.createdAt,
    });
    expect(staleAttempt.status).toBe("conflict");
    const updatedAttempt = await updateFatiaoAttempt({
      store,
      attempt: sent,
      expectedRevision: written.revision!,
      cardCreatedAt: card.createdAt,
    });
    expect(updatedAttempt.status).toBe("saved");
    const afterUpdate = await listFatiaoAttempts({ store, card });
    expect(afterUpdate.status).toBe("ok");
    if (afterUpdate.status === "ok") {
      expect(afterUpdate.attempts[0]?.attempt.runId).toBe("run-1");
    }

    const files = await listAllFatiaoIdbFiles(dbName);
    expect(files.map((entry) => entry.path)).toContain(
      fatiaoAttemptPath(CREATED_AT, "card-a", "attempt-1"),
    );
  });

  it("keeps deleted cards in scans so a trash viewer can restore them", async () => {
    const store = createFatiaoIdbFileStore(freshDbName());
    const card = makeCard("card-deleted", {
      deletedAt: "2026-12-29T05:00:00.000Z",
      version: 2,
    });
    expect((await createFatiaoCard({ store, card })).status).toBe("saved");
    const scan = await scanFatiaoData({ store });
    expect(scan.cards).toHaveLength(1);
    expect(scan.cards[0]?.card.deletedAt).toBe("2026-12-29T05:00:00.000Z");
  });

  it("returns errors instead of throwing when IndexedDB is unavailable or blocked", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const unavailable = createFatiaoIdbFileStore(freshDbName());
    expect((await unavailable.listEntries("")).status).toBe("error");
    expect((await unavailable.readFile("fatiao/meta.json")).status).toBe("error");
    expect((await unavailable.writeFile("fatiao/meta.json", "{}")).status).toBe("error");
    await expect(listAllFatiaoIdbFiles("unavailable")).rejects.toThrow();

    vi.stubGlobal("indexedDB", createBlockedIndexedDb());
    const blocked = createFatiaoIdbFileStore(freshDbName());
    const blockedResult = await blocked.listEntries("");
    expect(blockedResult.status).toBe("error");
    expect(blockedResult.message).toContain("blocked");
  });

  it("rejects unsafe storage paths", async () => {
    const store = createFatiaoIdbFileStore(freshDbName());
    expect((await store.readFile("../escape")).status).toBe("error");
    expect((await store.writeFile("fatiao/../escape", "x")).status).toBe("error");
  });
});

class FakeBroadcastChannel {
  static readonly channels = new Set<FakeBroadcastChannel>();
  readonly listeners: Array<(event: { readonly data: unknown }) => void> = [];
  closed = false;

  constructor(readonly name: string) {
    FakeBroadcastChannel.channels.add(this);
  }

  addEventListener(_type: string, listener: (event: { readonly data: unknown }) => void) {
    this.listeners.push(listener);
  }

  removeEventListener(_type: string, listener: (event: { readonly data: unknown }) => void) {
    const index = this.listeners.indexOf(listener);
    if (index !== -1) this.listeners.splice(index, 1);
  }

  postMessage(data: unknown) {
    for (const channel of FakeBroadcastChannel.channels) {
      if (channel === this || channel.closed || channel.name !== this.name) continue;
      for (const listener of channel.listeners) listener({ data });
    }
  }

  close() {
    this.closed = true;
    FakeBroadcastChannel.channels.delete(this);
  }
}

describe("createFatiaoCrossTabSync", () => {
  afterEach(() => {
    FakeBroadcastChannel.channels.clear();
  });

  it("is a no-op when BroadcastChannel is unavailable", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const sync = createFatiaoCrossTabSync("fatiao-test", () => undefined);
    expect(sync.supported).toBe(false);
    expect(() => sync.notify()).not.toThrow();
    expect(() => sync.close()).not.toThrow();
  });

  it("notifies other channels on the same name and stops after close", () => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
    let leftCount = 0;
    let rightCount = 0;
    const left = createFatiaoCrossTabSync("fatiao-test", () => {
      leftCount += 1;
    });
    const right = createFatiaoCrossTabSync("fatiao-test", () => {
      rightCount += 1;
    });
    expect(left.supported).toBe(true);

    left.notify();
    expect(leftCount).toBe(0);
    expect(rightCount).toBe(1);

    right.close();
    left.notify();
    expect(rightCount).toBe(1);
    left.close();
  });

  it("ignores messages from another channel that shares this tab's origin id", () => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
    let count = 0;
    const first = createFatiaoCrossTabSync(
      "fatiao-same-tab",
      () => {
        count += 1;
      },
      { originId: "tab-1" },
    );
    const second = createFatiaoCrossTabSync(
      "fatiao-same-tab",
      () => {
        count += 1;
      },
      { originId: "tab-1" },
    );
    first.notify();
    expect(count).toBe(0);
    first.close();
    second.close();
  });
});
