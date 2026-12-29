import * as NodeServices from "@effect/platform-node/NodeServices";
import { it, describe, expect } from "@effect/vitest";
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
  ensureFatiaoMeta,
  FATIAO_META_PATH,
  fatiaoCardBackupPath,
  fatiaoCardPath,
  fatiaoAttemptPath,
  listFatiaoAttempts,
  normalizeFatiaoCard,
  parseFatiaoCard,
  parseFatiaoExportBundle,
  planFatiaoImport,
  readFatiaoBackupPreview,
  restoreFatiaoCardFromRaw,
  saveFatiaoCard,
  scanFatiaoData,
  serializeFatiaoCard,
  serializeFatiaoExportBundle,
  updateFatiaoAttempt,
  writeNewFatiaoAttempt,
  type FatiaoAttempt,
  type FatiaoCard,
  type FatiaoExportBundle,
  type FatiaoFileStore,
  type FatiaoMeta,
} from "@t3tools/shared/fatiaoStorage";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { makeFatiaoWorkspaceFileStore } from "./FatiaoWorkspaceFileStore.ts";
import * as KnownWorkspaces from "./KnownWorkspaces.ts";
import * as WorkspaceEntries from "./WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "./WorkspaceFileSystem.ts";
import * as WorkspacePaths from "./WorkspacePaths.ts";

const layerKnownWorkspaces = Layer.succeed(
  KnownWorkspaces.KnownWorkspaces,
  KnownWorkspaces.KnownWorkspaces.of({
    contains: () => Effect.succeed(true),
    assertContains: () => Effect.void,
  }),
);

const layerTest = WorkspaceFileSystem.layer.pipe(
  Layer.provide(layerKnownWorkspaces),
  Layer.provideMerge(WorkspaceEntries.layer),
  Layer.provideMerge(WorkspacePaths.layer),
  Layer.provideMerge(
    ServerConfig.ServerConfig.layerTest(process.cwd(), {
      prefix: "t3-fatiao-storage-test-",
    }),
  ),
  Layer.provideMerge(NodeServices.layer),
);

const makeTempDir = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped({
    prefix: "t3code-fatiao-storage-",
  });
});

const environmentId = EnvironmentId.make("environment:fatiao-test");
const projectId = ProjectId.make("project:fatiao-test");

const makeStore = (cwd: string) => makeFatiaoWorkspaceFileStore(cwd);

const CREATED_AT = "2026-12-29T04:00:00.000Z";

function makeCard(id: string, overrides: Partial<FatiaoCard> = {}): FatiaoCard {
  return {
    id,
    schemaVersion: 1,
    title: "确认接口字段",
    body: "旧响应缺少 resultUrl 时，界面隐藏链接。",
    sourceRefs: [],
    target: null,
    intent: "research",
    acceptance: "给出字段说明和旧响应的处理方式",
    rank: 1024,
    blockedBy: [],
    activeAttempt: null,
    decision: null,
    decisions: [],
    lane: "ready",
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
    intent: card.intent ?? "research",
    title: card.title,
    prompt: "请先复现并给依据。",
    acceptance: card.acceptance,
    target: {
      environmentId,
      projectId,
      projectTitle: "Fatiao Data",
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

const owner = {
  environmentId,
  projectId,
  workspaceRoot: "",
};

it.layer(layerTest, { excludeTestServices: true })("FatiaoStorageLive", (it) => {
  describe("scan and first write", () => {
    it.effect(
      "creates the data directory on first write and ignores backups and unrelated files",
      () =>
        Effect.gen(function* () {
          const cwd = yield* makeTempDir;
          const store = yield* makeStore(cwd);
          const meta: FatiaoMeta = {
            kind: "fatiao-data-dir",
            schemaVersion: 1,
            environmentId,
            projectId,
            workspaceRoot: cwd,
            createdAt: CREATED_AT,
          };
          const before = yield* Effect.promise(() =>
            scanFatiaoData({ store, expectedOwner: { ...owner, workspaceRoot: cwd } }),
          );
          expect(before.directoryState).toBe("uninitialized");
          expect(before.meta).toBeNull();

          const card = makeCard("11111111-1111-4111-8111-111111111111");
          const created = yield* Effect.promise(() =>
            createFatiaoCard({
              store,
              card,
              owner: { ...owner, workspaceRoot: cwd },
            }),
          );
          expect(created.status).toBe("saved");
          expect(created.revision).toBeTruthy();

          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          expect(yield* fs.exists(path.join(cwd, FATIAO_META_PATH))).toBe(true);
          expect(yield* fs.exists(path.join(cwd, fatiaoCardPath(card.createdAt, card.id)))).toBe(
            true,
          );

          yield* fs.writeFileString(
            path.join(cwd, fatiaoCardBackupPath(card.createdAt, card.id)),
            "backup",
          );
          yield* fs.writeFileString(path.join(cwd, "fatiao/cards/2026-12/notes.txt"), "not-a-card");

          const scan = yield* Effect.promise(() =>
            scanFatiaoData({ store, expectedOwner: { ...owner, workspaceRoot: cwd } }),
          );
          expect(scan.directoryState).toBe("has_cards");
          expect(scan.cards.map((record) => record.card.id)).toEqual([card.id]);
          expect(scan.cards[0]?.revision).toBe(created.revision);
          expect(scan.wrongOwner).toBeNull();
          expect(scan.issues).toHaveLength(0);

          const wrong = yield* Effect.promise(() =>
            scanFatiaoData({
              store,
              expectedOwner: {
                environmentId,
                projectId,
                workspaceRoot: `${cwd}-other`,
              },
            }),
          );
          expect(wrong.wrongOwner).toEqual(meta);
        }),
    );

    it.effect("does not overwrite a data marker owned by another project", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const first = yield* Effect.promise(() =>
          ensureFatiaoMeta(store, {
            kind: "fatiao-data-dir",
            schemaVersion: 1,
            environmentId,
            projectId,
            workspaceRoot: cwd,
            createdAt: CREATED_AT,
          }),
        );
        expect(first.status).toBe("ok");
        const second = yield* Effect.promise(() =>
          ensureFatiaoMeta(store, {
            kind: "fatiao-data-dir",
            schemaVersion: 1,
            environmentId,
            projectId: ProjectId.make("project:other"),
            workspaceRoot: cwd,
            createdAt: CREATED_AT,
          }),
        );
        expect(second.status).toBe("wrong_owner");
      }),
    );
  });

  describe("conditional saves and backups", () => {
    it.effect("writes the previous card to the backup slot and rejects stale revisions", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const card = makeCard("22222222-2222-4222-8222-222222222222");
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        expect(created.status).toBe("saved");
        const initialRevision = created.revision!;

        const first = { ...card, title: "第一版", updatedAt: "2026-12-29T04:10:00.000Z" };
        const saved = yield* Effect.promise(() =>
          saveFatiaoCard({ store, card: first, expectedRevision: initialRevision }),
        );
        expect(saved.status).toBe("saved");
        const secondRevision = saved.revision!;

        const backupPath = fatiaoCardBackupPath(card.createdAt, card.id);
        const backupRead = yield* Effect.promise(() => store.readFile(backupPath));
        expect(backupRead.status).toBe("ok");
        expect(JSON.parse(backupRead.contents!).title).toBe(card.title);
        expect(backupRead.revision).toBe(initialRevision);

        const stale = { ...first, title: "过期窗口", updatedAt: "2026-12-29T04:20:00.000Z" };
        const conflict = yield* Effect.promise(() =>
          saveFatiaoCard({ store, card: stale, expectedRevision: initialRevision }),
        );
        expect(conflict.status).toBe("conflict");
        expect(conflict.disk?.card.title).toBe("第一版");
        expect(conflict.disk?.revision).toBe(secondRevision);

        const cardRead = yield* Effect.promise(() =>
          store.readFile(fatiaoCardPath(card.createdAt, card.id)),
        );
        expect(JSON.parse(cardRead.contents!).title).toBe("第一版");
      }),
    );

    it.effect(
      "keeps one winner when two windows save from the same revision without a backup yet",
      () =>
        Effect.gen(function* () {
          const cwd = yield* makeTempDir;
          const store = yield* makeStore(cwd);
          const card = makeCard("33333333-3333-4333-8333-333333333333");
          const created = yield* Effect.promise(() =>
            createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
          );
          const revision = created.revision!;
          const windowA = { ...card, title: "窗口 A", updatedAt: "2026-12-29T05:00:00.000Z" };
          const windowB = { ...card, title: "窗口 B", updatedAt: "2026-12-29T05:00:01.000Z" };
          const results = yield* Effect.promise(() =>
            Promise.all([
              saveFatiaoCard({ store, card: windowA, expectedRevision: revision }),
              saveFatiaoCard({ store, card: windowB, expectedRevision: revision }),
            ]),
          );
          expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
          expect(results.filter((result) => result.status !== "saved")).toHaveLength(1);

          const cardRead = yield* Effect.promise(() =>
            store.readFile(fatiaoCardPath(card.createdAt, card.id)),
          );
          const finalTitle = JSON.parse(cardRead.contents!).title as string;
          expect(["窗口 A", "窗口 B"]).toContain(finalTitle);
          const backupRead = yield* Effect.promise(() =>
            store.readFile(fatiaoCardBackupPath(card.createdAt, card.id)),
          );
          expect(backupRead.status).toBe("ok");
          expect(JSON.parse(backupRead.contents!).title).toBe(card.title);
        }),
    );

    it.effect("refuses a save when the fixed backup slot changed concurrently", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const realStore = yield* makeStore(cwd);
        const card = makeCard("44444444-4444-4444-8444-444444444444");
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store: realStore, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        const revision = created.revision!;
        const first = { ...card, title: "已保存", updatedAt: "2026-12-29T05:10:00.000Z" };
        const firstSave = yield* Effect.promise(() =>
          saveFatiaoCard({ store: realStore, card: first, expectedRevision: revision }),
        );
        expect(firstSave.status).toBe("saved");
        const secondRevision = firstSave.revision!;
        const backupPath = fatiaoCardBackupPath(card.createdAt, card.id);
        let tampered = false;
        const racingStore: FatiaoFileStore = {
          ...realStore,
          writeFile: async (relativePath, contents, options) => {
            if (relativePath === backupPath && !tampered) {
              tampered = true;
              await realStore.writeFile(
                backupPath,
                serializeFatiaoCard({
                  ...first,
                  title: "另一窗口的新备份",
                  updatedAt: "2026-12-29T05:15:00.000Z",
                }),
              );
            }
            return realStore.writeFile(relativePath, contents, options);
          },
        };
        const next = { ...first, title: "不应写入", updatedAt: "2026-12-29T05:20:00.000Z" };
        const result = yield* Effect.promise(() =>
          saveFatiaoCard({ store: racingStore, card: next, expectedRevision: secondRevision }),
        );
        expect(result.status).toBe("backup_failed");
        const cardRead = yield* Effect.promise(() =>
          realStore.readFile(fatiaoCardPath(card.createdAt, card.id)),
        );
        expect(JSON.parse(cardRead.contents!).title).toBe("已保存");
        const backupRead = yield* Effect.promise(() => realStore.readFile(backupPath));
        expect(JSON.parse(backupRead.contents!).title).toBe("另一窗口的新备份");
      }),
    );

    it.effect("does not expose a backup whose card identity or month does not match", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const card = makeCard("55555555-5555-4555-8555-555555555555");
        const other = makeCard("66666666-6666-4666-8666-666666666666");
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        expect(created.status).toBe("saved");
        yield* Effect.promise(() =>
          store.writeFile(
            fatiaoCardBackupPath(card.createdAt, card.id),
            serializeFatiaoCard(other),
          ),
        );
        const preview = yield* Effect.promise(() => readFatiaoBackupPreview({ store, card }));
        expect(preview.status).toBe("ok");
        if (preview.status === "ok") {
          expect(preview.card).toBeNull();
          expect(preview.preview).toContain(other.id);
        }

        const otherMonth = makeCard("77777777-7777-4777-8777-777777777777", {
          createdAt: "2026-11-29T04:00:00.000Z",
          updatedAt: "2026-11-29T04:00:00.000Z",
        });
        yield* Effect.promise(() =>
          store.writeFile(
            fatiaoCardBackupPath(card.createdAt, card.id),
            serializeFatiaoCard(otherMonth),
          ),
        );
        const wrongMonth = yield* Effect.promise(() => readFatiaoBackupPreview({ store, card }));
        expect(wrongMonth.status).toBe("ok");
        if (wrongMonth.status === "ok") expect(wrongMonth.card).toBeNull();
      }),
    );
  });

  describe("quarantine and recovery", () => {
    it.effect("quarantines corrupt files with a preview and restores them from backup", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const card = makeCard("55555555-5555-4555-8555-555555555555");
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        const first = { ...card, title: "备份里的版本", updatedAt: "2026-12-29T06:00:00.000Z" };
        yield* Effect.promise(() =>
          saveFatiaoCard({ store, card: first, expectedRevision: created.revision! }),
        );
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const cardPath = fatiaoCardPath(card.createdAt, card.id);
        yield* fs.writeFileString(path.join(cwd, cardPath), "{ broken");
        const scan = yield* Effect.promise(() => scanFatiaoData({ store }));
        expect(scan.cards).toHaveLength(0);
        expect(scan.issues).toHaveLength(1);
        expect(scan.issues[0]).toMatchObject({
          path: cardPath,
          reason: "corrupt_json",
          preview: "{ broken",
        });
        expect(scan.issues[0]?.revision).toBe(fileContentRevision("{ broken"));

        const backup = yield* Effect.promise(() => readFatiaoBackupPreview({ store, card }));
        expect(backup.status).toBe("ok");
        if (backup.status !== "ok") return;
        expect(backup.card?.title).toBe(card.title);

        const restored = yield* Effect.promise(() =>
          restoreFatiaoCardFromRaw({
            store,
            path: cardPath,
            contents: backup.preview,
            expectedCurrentRevision: scan.issues[0]?.revision ?? null,
          }),
        );
        expect(restored.status).toBe("saved");
        const after = yield* Effect.promise(() => scanFatiaoData({ store }));
        expect(after.cards.map((record) => record.card.title)).toEqual([card.title]);
      }),
    );

    it.effect("quarantines a truncated card and keeps the raw preview", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const cardId = "66666666-6666-4666-8666-666666666666";
        const cardPath = fatiaoCardPath(CREATED_AT, cardId);
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const huge = `{"pad":"${"x".repeat(1024 * 1024 + 100)}"}`;
        yield* fs.makeDirectory(path.join(cwd, "fatiao/cards/2026-12"), { recursive: true });
        yield* fs.writeFileString(path.join(cwd, cardPath), huge);
        const scan = yield* Effect.promise(() => scanFatiaoData({ store }));
        expect(scan.cards).toHaveLength(0);
        expect(scan.issues[0]).toMatchObject({
          path: cardPath,
          reason: "truncated",
          revision: null,
        });
        expect(scan.issues[0]?.preview?.length).toBeLessThanOrEqual(4_001);
      }),
    );
  });

  describe("attempt records", () => {
    it.effect("creates, updates, and lists independent attempt records", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const card = makeCard("77777777-7777-4777-8777-777777777777");
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        expect(created.status).toBe("saved");
        const attempt = makeAttempt(card);
        const written = yield* Effect.promise(() =>
          writeNewFatiaoAttempt({ store, attempt, cardCreatedAt: card.createdAt }),
        );
        expect(written.status).toBe("saved");
        const sent = {
          ...attempt,
          dispatchStatus: "sent" as const,
          runId: "run-1" as FatiaoAttempt["runId"],
          updatedAt: "2026-12-29T06:30:00.000Z",
        };
        const stale = yield* Effect.promise(() =>
          updateFatiaoAttempt({
            store,
            attempt: sent,
            expectedRevision: "stale",
            cardCreatedAt: card.createdAt,
          }),
        );
        expect(stale.status).toBe("conflict");
        const updated = yield* Effect.promise(() =>
          updateFatiaoAttempt({
            store,
            attempt: sent,
            expectedRevision: written.revision!,
            cardCreatedAt: card.createdAt,
          }),
        );
        expect(updated.status).toBe("saved");
        const listed = yield* Effect.promise(() => listFatiaoAttempts({ store, card }));
        expect(listed.status).toBe("ok");
        if (listed.status === "ok") {
          expect(listed.attempts).toHaveLength(1);
          expect(listed.attempts[0]?.attempt.runId).toBe("run-1");
          expect(listed.attempts[0]?.path).toBe(
            fatiaoAttemptPath(card.createdAt, card.id, attempt.id),
          );
        }
      }),
    );
  });

  describe("new card fields and portable export", () => {
    it.effect("round-trips project ownership, progress, plan and manual decisions", () =>
      Effect.gen(function* () {
        const cwd = yield* makeTempDir;
        const store = yield* makeStore(cwd);
        const base = makeCard("55555555-5555-4555-8555-555555555555");
        const card: FatiaoCard = {
          ...base,
          project: {
            environmentId,
            projectId,
            projectTitle: "示例项目",
          },
          progress: "in_progress",
          plannedDate: "2026-12-29",
          manualOnly: true,
          adoptedPlan: {
            attemptId: "attempt-1",
            round: 1,
            threadId: ThreadId.make("thread-1"),
            runId: null,
            summary: "先复现，再补测试。",
            at: "2026-12-29T05:00:00.000Z",
          },
          version: 3,
          intent: "plan",
          decisions: [
            {
              kind: "plan_adopted",
              at: "2026-12-29T05:00:00.000Z",
              attemptId: "attempt-1",
              round: 1,
              threadId: ThreadId.make("thread-1"),
              runId: null,
              summary: "先复现，再补测试。",
            },
          ],
        };
        const created = yield* Effect.promise(() =>
          createFatiaoCard({ store, card, owner: { ...owner, workspaceRoot: cwd } }),
        );
        expect(created.status).toBe("saved");
        const scan = yield* Effect.promise(() => scanFatiaoData({ store }));
        expect(scan.cards).toHaveLength(1);
        expect(scan.cards[0]?.card).toMatchObject({
          project: card.project,
          progress: "in_progress",
          plannedDate: "2026-12-29",
          manualOnly: true,
          adoptedPlan: card.adoptedPlan,
          version: 3,
          intent: "plan",
        });
        expect(scan.cards[0]?.card.decisions[0]?.kind).toBe("plan_adopted");
      }),
    );
  });
});

describe("parseFatiaoCard compatibility", () => {
  const legacyTarget = {
    environmentId,
    projectId,
    projectTitle: "示例项目",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode: "approval-required",
    interactionMode: "default",
  };
  const acceptedDecision = {
    kind: "accepted" as const,
    at: "2026-12-29T05:00:00.000Z",
    attemptId: "attempt-1",
    round: 1,
    threadId: ThreadId.make("thread-1"),
    runId: null,
    scope: "范围",
    delivery: "交付",
    hadLaterConversation: false,
  };

  function legacyRaw(overrides: Record<string, unknown> = {}): string {
    return JSON.stringify({
      id: "legacy-card-1",
      schemaVersion: 1,
      title: "旧卡片",
      body: "旧内容",
      sourceRefs: [],
      target: legacyTarget,
      intent: "research",
      acceptance: "验收目标",
      rank: 1024,
      blockedBy: [],
      activeAttempt: null,
      decision: acceptedDecision,
      decisions: [acceptedDecision],
      lane: "idea",
      round: 1,
      threadBinding: null,
      pendingDispatch: null,
      pendingDraft: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      deletedAt: null,
      ...overrides,
    });
  }

  it("normalizes v1 cards: target becomes project, idea/ready become todo, accepted stays intact", () => {
    const idea = parseFatiaoCard(legacyRaw());
    expect(idea).not.toBeNull();
    expect(idea).toMatchObject({
      project: { environmentId, projectId, projectTitle: "示例项目" },
      progress: "todo",
      plannedDate: null,
      manualOnly: false,
      adoptedPlan: null,
      version: 1,
      intent: "research",
      lane: "idea",
    });
    expect(idea?.decision).toEqual(acceptedDecision);
    expect(idea?.decisions).toEqual([acceptedDecision]);

    const ready = parseFatiaoCard(legacyRaw({ lane: "ready" }));
    expect(ready?.progress).toBe("todo");
    expect(ready?.lane).toBe("ready");
  });

  it("keeps an explicit unassigned project instead of deriving it from target", () => {
    const card = parseFatiaoCard(legacyRaw({ project: null }));
    expect(card?.project).toBeNull();
    expect(card?.target).toEqual(legacyTarget);
    const normalized = normalizeFatiaoCard({ ...card!, project: null });
    expect(normalized.project).toBeNull();
  });

  it("accepts manual todos with a null intent and manual decisions", () => {
    const raw = legacyRaw({
      intent: null,
      decision: { kind: "completed", at: "2026-12-29T05:00:00.000Z", note: "做好了" },
      decisions: [{ kind: "cancelled", at: "2026-12-29T04:30:00.000Z", reason: "不做了" }],
    });
    const card = parseFatiaoCard(raw);
    expect(card?.intent).toBeNull();
    expect(card?.decision).toEqual({
      kind: "completed",
      at: "2026-12-29T05:00:00.000Z",
      note: "做好了",
    });
    expect(card?.decisions[0]).toMatchObject({ kind: "cancelled", reason: "不做了" });
  });

  it("rejects malformed new fields", () => {
    expect(parseFatiaoCard(legacyRaw({ progress: "done" }))).toBeNull();
    expect(parseFatiaoCard(legacyRaw({ plannedDate: "2026/12/29" }))).toBeNull();
    expect(parseFatiaoCard(legacyRaw({ version: 0 }))).toBeNull();
    expect(parseFatiaoCard(legacyRaw({ version: 1.5 }))).toBeNull();
    expect(parseFatiaoCard(legacyRaw({ manualOnly: "yes" }))).toBeNull();
    expect(parseFatiaoCard(legacyRaw({ intent: "bogus" }))).toBeNull();
    expect(
      parseFatiaoCard(
        legacyRaw({
          decision: {
            kind: "plan_adopted",
            at: "2026-12-29T05:00:00.000Z",
            attemptId: "attempt-1",
            round: 1,
            threadId: null,
            runId: null,
            summary: "方案",
          },
        }),
      ),
    ).toBeNull();
    expect(
      parseFatiaoCard(
        legacyRaw({
          adoptedPlan: {
            attemptId: "attempt-1",
            round: 1,
            threadId: null,
            runId: null,
            summary: "方案",
            at: "not-a-time",
          },
        }),
      ),
    ).toBeNull();
  });
});

describe("Fatiao export bundles and import planning", () => {
  function bundleCard(id: string, overrides: Partial<FatiaoCard> = {}): FatiaoCard {
    return normalizeFatiaoCard({
      id,
      schemaVersion: 1,
      title: `卡片 ${id}`,
      body: "",
      sourceRefs: [],
      project: null,
      target: null,
      intent: null,
      progress: "todo",
      plannedDate: null,
      manualOnly: false,
      adoptedPlan: null,
      version: 1,
      acceptance: "",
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
    });
  }

  function bundleAttempt(id: string, cardId: string): FatiaoAttempt {
    return {
      id,
      cardId,
      schemaVersion: 1,
      round: 1,
      commandId: CommandId.make(`command-${id}`),
      threadId: ThreadId.make(`thread-${id}`),
      messageId: MessageId.make(`message-${id}`),
      runId: null,
      environmentId,
      projectId,
      threadMode: "new",
      intent: "research",
      title: "卡片",
      prompt: "请调研",
      acceptance: "",
      target: {
        environmentId,
        projectId,
        projectTitle: "示例项目",
        modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
        runtimeMode: "approval-required",
        interactionMode: "default",
      },
      workspace: { mode: "local" },
      dispatchStatus: "sent",
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    };
  }

  function makeBundle(overrides: Partial<FatiaoExportBundle> = {}): FatiaoExportBundle {
    return {
      kind: "fatiao-export",
      schemaVersion: 1,
      exportedAt: "2026-12-29T06:00:00.000Z",
      cards: [bundleCard("card-a")],
      attempts: [bundleAttempt("attempt-a", "card-a")],
      ...overrides,
    };
  }

  it("serializes and parses a portable bundle without host transcripts or credentials", () => {
    const bundle = makeBundle();
    const raw = serializeFatiaoExportBundle(bundle);
    const parsed = parseFatiaoExportBundle(raw);
    expect(parsed).toEqual(bundle);
    expect(raw).not.toContain("apiKey");
    expect(raw).not.toContain("cookie");
  });

  it("rejects invalid, incompatible, duplicated or extra-field bundles", () => {
    expect(parseFatiaoExportBundle("{not-json")).toBeNull();
    expect(parseFatiaoExportBundle(JSON.stringify({ ...makeBundle(), kind: "other" }))).toBeNull();
    expect(
      parseFatiaoExportBundle(JSON.stringify({ ...makeBundle(), schemaVersion: 2 })),
    ).toBeNull();
    expect(
      parseFatiaoExportBundle(JSON.stringify({ ...makeBundle(), exportedAt: "bad" })),
    ).toBeNull();
    expect(parseFatiaoExportBundle(JSON.stringify({ ...makeBundle(), extra: true }))).toBeNull();
    expect(
      parseFatiaoExportBundle(
        JSON.stringify(
          makeBundle({
            cards: [bundleCard("card-a"), bundleCard("card-a")],
          }),
        ),
      ),
    ).toBeNull();
    expect(
      parseFatiaoExportBundle(
        JSON.stringify(
          makeBundle({
            attempts: [bundleAttempt("attempt-a", "card-a"), bundleAttempt("attempt-a", "card-a")],
          }),
        ),
      ),
    ).toBeNull();
    expect(
      parseFatiaoExportBundle(
        JSON.stringify(
          makeBundle({
            cards: [{ ...bundleCard("card-a"), progress: "done" } as unknown as FatiaoCard],
          }),
        ),
      ),
    ).toBeNull();
  });

  it("plans imports with deduplication and conflict detection", () => {
    const existingA = bundleCard("card-a");
    const existingB = bundleCard("card-b");
    const incomingA = bundleCard("card-a");
    const incomingB = bundleCard("card-b", { title: "卡片 B 新版本" });
    const incomingC = bundleCard("card-c");
    const existingAttempt = bundleAttempt("attempt-a", "card-a");
    const identicalAttempt = bundleAttempt("attempt-a", "card-a");
    const newAttempt = bundleAttempt("attempt-b", "card-a");
    const orphanAttempt = bundleAttempt("attempt-orphan", "missing-card");

    const plan = planFatiaoImport(
      { cards: [existingA, existingB], attempts: [existingAttempt] },
      makeBundle({
        cards: [incomingA, incomingB, incomingC, incomingC],
        attempts: [identicalAttempt, newAttempt, orphanAttempt],
      }),
    );
    expect(plan.newCards.map((card) => card.id)).toEqual(["card-c"]);
    expect(plan.identicalCardIds).toEqual(["card-a"]);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]).toMatchObject({
      cardId: "card-b",
      existing: { id: "card-b", title: "卡片 card-b" },
      incoming: { id: "card-b", title: "卡片 B 新版本" },
    });
    expect(plan.newAttempts.map((attempt) => attempt.id)).toEqual(["attempt-b"]);
    expect(plan.identicalAttemptIds).toEqual(["attempt-a"]);
  });

  it("reports duplicate incoming cards with different content as conflicts", () => {
    const first = bundleCard("card-dup");
    const second = bundleCard("card-dup", { title: "另一版本" });
    const plan = planFatiaoImport(
      { cards: [], attempts: [] },
      makeBundle({ cards: [first, second], attempts: [] }),
    );
    expect(plan.newCards).toHaveLength(1);
    expect(plan.conflicts).toEqual([{ cardId: "card-dup", existing: first, incoming: second }]);
  });
});
