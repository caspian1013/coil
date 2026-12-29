import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  createFatiaoCard,
  fatiaoAttemptPath,
  listFatiaoAttempts,
  parseFatiaoExportBundle,
  scanFatiaoData,
  writeNewFatiaoAttempt,
  type FatiaoAttempt,
  type FatiaoAttemptPointer,
  type FatiaoCard,
  type FatiaoTarget,
} from "@t3tools/shared/fatiaoStorage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createFatiaoIdbFileStore, fatiaoIdbDatabaseName } from "./idbStore";
import { FakeIndexedDb, createFatiaoMemoryFileStore } from "./idbTestDouble";
import { migrateFatiaoStore } from "./migrate";
import { useFatiaoStore } from "./store";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");
const otherEnvironmentId = EnvironmentId.make("env-2");
const otherProjectId = ProjectId.make("project-2");
const threadId = ThreadId.make("thread-1");
const CREATED_AT = "2026-12-29T04:00:00.000Z";

let scopeCounter = 0;
let scope = "";

function freshScope(): string {
  scopeCounter += 1;
  return `store-test-${scopeCounter}`;
}

function localStore() {
  return createFatiaoIdbFileStore(fatiaoIdbDatabaseName(scope));
}

function resetStoreState(scopeKey: string) {
  useFatiaoStore.setState({
    config: null,
    storageMode: "local",
    storageScopeKey: scopeKey,
    configStatus: "ready",
    configError: null,
    directoryState: null,
    scanState: "idle",
    scanError: null,
    cards: {},
    issues: [],
    metaIssue: null,
    truncated: false,
    lastLoadedAt: null,
    pendingQuickInput: "",
    pendingCaptures: [],
    drafts: {},
    conflicts: {},
    busy: {},
    errors: {},
    attempts: {},
    threadChecks: {},
    viewCache: {},
  });
}

function makeAttempt(card: FatiaoCard, overrides: Partial<FatiaoAttempt> = {}): FatiaoAttempt {
  return {
    id: "attempt-1",
    cardId: card.id,
    schemaVersion: 1,
    round: 1,
    commandId: CommandId.make("command-1"),
    threadId,
    messageId: MessageId.make("message-1"),
    runId: null,
    environmentId,
    projectId,
    threadMode: "new",
    intent: "research",
    title: card.title,
    prompt: "请先调查并给依据。",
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
    dispatchStatus: "sent",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function makeAttemptPointer(overrides: Partial<FatiaoAttemptPointer> = {}): FatiaoAttemptPointer {
  return {
    id: "attempt-1",
    commandId: CommandId.make("command-1"),
    threadId,
    messageId: MessageId.make("message-1"),
    runId: null,
    environmentId,
    projectId,
    round: 1,
    workspace: { mode: "local" },
    status: "sent",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function resolvedTarget(
  targetEnvironmentId: EnvironmentId = environmentId,
  targetProjectId: ProjectId = projectId,
): FatiaoTarget & {
  readonly projectTitle: string;
  readonly modelSelection: { readonly instanceId: ProviderInstanceId; readonly model: string };
  readonly runtimeMode: "approval-required";
  readonly interactionMode: "default";
} {
  return {
    environmentId: targetEnvironmentId,
    projectId: targetProjectId,
    projectTitle: "示例项目",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode: "approval-required",
    interactionMode: "default",
  };
}

function makeCard(overrides: Partial<FatiaoCard> = {}): FatiaoCard {
  return {
    id: "card-1",
    schemaVersion: 1,
    title: "找产品确认入口文案",
    body: "",
    sourceRefs: [],
    project: { environmentId, projectId, projectTitle: "示例项目" },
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
  };
}

async function seedCard(overrides: Partial<FatiaoCard> = {}): Promise<FatiaoCard> {
  const card = makeCard(overrides);
  const saved = await createFatiaoCard({ store: localStore(), card });
  expect(saved.status).toBe("saved");
  await useFatiaoStore.getState().load({ refreshListCache: true });
  return card;
}

function storedCard(cardId: string): FatiaoCard {
  const record = useFatiaoStore.getState().cards[cardId];
  expect(record).toBeDefined();
  return record!.card;
}

beforeEach(async () => {
  vi.stubGlobal("indexedDB", new FakeIndexedDb());
  scope = freshScope();
  resetStoreState(scope);
  await useFatiaoStore.getState().load({ refreshListCache: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("captureQuickIdea", () => {
  it("creates zero-model manual todos with ownership, planned date and legacy target support", async () => {
    const store = useFatiaoStore.getState();
    const created = await store.captureQuickIdea({
      text: "找产品确认入口文案",
      project: { environmentId, projectId, projectTitle: "示例项目" },
      plannedDate: "2026-12-29",
    });
    expect(created.ok).toBe(true);
    expect(created.createdIds).toHaveLength(1);
    expect(useFatiaoStore.getState().pendingQuickInput).toBe("");

    const card = storedCard(created.createdIds[0]!);
    expect(card).toMatchObject({
      title: "找产品确认入口文案",
      intent: null,
      target: null,
      progress: "todo",
      lane: "idea",
      manualOnly: false,
      plannedDate: "2026-12-29",
      version: 1,
      round: 0,
      project: { environmentId, projectId, projectTitle: "示例项目" },
    });
    expect(card.activeAttempt).toBeNull();
    expect(card.decisions).toEqual([]);

    const legacyTarget = await store.captureQuickIdea({
      text: "沿用 target 的项目归属",
      target: resolvedTarget(),
    });
    expect(legacyTarget.ok).toBe(true);
    expect(storedCard(legacyTarget.createdIds[0]!).project).toEqual({
      environmentId,
      projectId,
      projectTitle: "示例项目",
    });
    expect(storedCard(legacyTarget.createdIds[0]!).plannedDate).toBeNull();

    const unassigned = await store.captureQuickIdea({ text: "个人杂事" });
    expect(unassigned.ok).toBe(true);
    expect(storedCard(unassigned.createdIds[0]!).project).toBeNull();

    const attempts = await listFatiaoAttempts({
      store: localStore(),
      card: { id: card.id, createdAt: card.createdAt },
    });
    expect(attempts.status).toBe("ok");
    if (attempts.status === "ok") expect(attempts.attempts).toHaveLength(0);
  });

  it("rejects malformed planned dates and keeps the input pending", async () => {
    useFatiaoStore.getState().setPendingQuickInput("明天做");
    const result = await useFatiaoStore.getState().captureQuickIdea({
      text: "明天做",
      plannedDate: "2026/12/29",
    });
    expect(result.ok).toBe(false);
    expect(result.createdIds).toEqual([]);
    expect(useFatiaoStore.getState().pendingQuickInput).toBe("明天做");
  });
});

describe("manual decisions", () => {
  it("completes a card manually, blocks double completion and supports undo", async () => {
    const card = await seedCard({ id: "card-complete", progress: "in_progress", rank: 500 });
    const result = await useFatiaoStore.getState().completeCardManually(card.id, " 做完了 ");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const completed = storedCard(card.id);
    expect(completed.decision).toMatchObject({ kind: "completed", note: "做完了" });
    expect(completed.decisions).toHaveLength(1);
    expect(completed.progress).toBe("todo");
    expect(completed.activeAttempt).toBeNull();
    expect(completed.version).toBe(2);

    const second = await useFatiaoStore.getState().completeCardManually(card.id);
    expect(second).toMatchObject({ ok: false });
    expect(storedCard(card.id).decisions).toHaveLength(1);

    const undone = await useFatiaoStore.getState().undoCardDecision(card.id, result.undoSnapshot);
    expect(undone.ok).toBe(true);
    const restored = storedCard(card.id);
    expect(restored.decision).toBeNull();
    expect(restored.progress).toBe("in_progress");
    expect(restored.rank).toBe(500);
    expect(restored.decisions).toEqual([]);
    expect(restored.version).toBe(3);
  });

  it("completes a review card manually and restores its active attempt on undo", async () => {
    const pointer = makeAttemptPointer();
    const card = await seedCard({
      id: "card-review",
      progress: "in_progress",
      activeAttempt: pointer,
      intent: "research",
      threadBinding: { environmentId, projectId, threadId },
    });
    useFatiaoStore.setState({ viewCache: { [card.id]: "review" } });

    const result = await useFatiaoStore.getState().completeCardManually(card.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const completed = storedCard(card.id);
    expect(completed.decision).toMatchObject({ kind: "completed" });
    expect(completed.activeAttempt).toBeNull();

    const undone = await useFatiaoStore.getState().undoCardDecision(card.id, result.undoSnapshot);
    expect(undone.ok).toBe(true);
    expect(storedCard(card.id).activeAttempt).toEqual(pointer);
    expect(storedCard(card.id).progress).toBe("in_progress");
  });

  it("blocks manual completion while dispatch is pending or unknown", async () => {
    const pending = await seedCard({
      id: "card-pending",
      pendingDispatch: {
        attemptId: "attempt-pending",
        commandId: CommandId.make("command-pending"),
        threadId: ThreadId.make("thread-pending"),
        messageId: MessageId.make("message-pending"),
        threadMode: "new",
        round: 1,
        target: resolvedTarget(),
        workspace: { mode: "local" },
        title: "卡片",
        prompt: "p",
        acceptance: "",
        intent: "research",
        createdAt: CREATED_AT,
      },
    });
    const pendingResult = await useFatiaoStore.getState().completeCardManually(pending.id);
    expect(pendingResult).toMatchObject({ ok: false });
    if (!pendingResult.ok) expect(pendingResult.message).toContain("核对派发");

    const unknown = await seedCard({
      id: "card-unknown",
      activeAttempt: makeAttemptPointer({ status: "unknown" }),
    });
    const unknownResult = await useFatiaoStore.getState().completeCardManually(unknown.id);
    expect(unknownResult).toMatchObject({ ok: false });
  });

  it("keeps a double-clicked completion idempotent without recording a conflict", async () => {
    const card = await seedCard({ id: "card-double", progress: "in_progress" });
    const [first, second] = await Promise.all([
      useFatiaoStore.getState().completeCardManually(card.id, "第一次"),
      useFatiaoStore.getState().completeCardManually(card.id, "第二次"),
    ]);
    expect([first.ok, second.ok].sort()).toEqual([false, true]);
    const winner = first.ok ? first : second.ok ? second : null;
    expect(winner).not.toBeNull();
    const stored = storedCard(card.id);
    expect(stored.decision).toMatchObject({ kind: "completed" });
    expect(stored.decisions).toHaveLength(1);
    expect(useFatiaoStore.getState().conflicts[card.id]).toBeUndefined();
  });

  it("cancels with a reason, blocks reconcile/working cards and supports undo", async () => {
    const card = await seedCard({ id: "card-cancel" });
    const result = await useFatiaoStore.getState().cancelCard(card.id, " 决定不做了 ");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cancelled = storedCard(card.id);
    expect(cancelled.decision).toMatchObject({ kind: "cancelled", reason: "决定不做了" });
    expect(cancelled.progress).toBe("todo");
    expect(cancelled.version).toBe(2);

    expect(await useFatiaoStore.getState().cancelCard(card.id)).toMatchObject({ ok: false });
    const undone = await useFatiaoStore.getState().undoCardDecision(card.id, result.undoSnapshot);
    expect(undone.ok).toBe(true);
    expect(storedCard(card.id).decision).toBeNull();
    expect(storedCard(card.id).decisions).toEqual([]);

    const reconcile = await seedCard({
      id: "card-reconcile",
      pendingDispatch: {
        attemptId: "attempt-reconcile",
        commandId: CommandId.make("command-reconcile"),
        threadId: ThreadId.make("thread-reconcile"),
        messageId: MessageId.make("message-reconcile"),
        threadMode: "new",
        round: 1,
        target: resolvedTarget(),
        workspace: { mode: "local" },
        title: "卡片",
        prompt: "p",
        acceptance: "",
        intent: "research",
        createdAt: CREATED_AT,
      },
    });
    const reconcileResult = await useFatiaoStore.getState().cancelCard(reconcile.id);
    expect(reconcileResult).toMatchObject({ ok: false });

    const working = await seedCard({
      id: "card-working",
      activeAttempt: makeAttemptPointer(),
    });
    useFatiaoStore.setState({ viewCache: { [working.id]: "working" } });
    const workingResult = await useFatiaoStore.getState().cancelCard(working.id);
    expect(workingResult).toMatchObject({ ok: false });
    if (!workingResult.ok) expect(workingResult.message).toContain("先在 T3 停止");
  });

  it("reopens completed, cancelled and accepted cards with history preserved", async () => {
    const acceptedDecision = {
      kind: "accepted" as const,
      at: CREATED_AT,
      attemptId: "attempt-1",
      round: 1,
      threadId,
      runId: null,
      scope: "范围",
      delivery: "交付",
    };
    const accepted = await seedCard({
      id: "card-accepted",
      progress: "in_progress",
      decision: acceptedDecision,
      decisions: [acceptedDecision],
      activeAttempt: makeAttemptPointer(),
      threadBinding: { environmentId, projectId, threadId },
      round: 1,
    });
    const reopenedAccepted = await useFatiaoStore.getState().reopenCard(accepted.id);
    expect(reopenedAccepted.ok).toBe(true);
    const afterAccepted = storedCard(accepted.id);
    expect(afterAccepted.decision).toBeNull();
    expect(afterAccepted.progress).toBe("todo");
    expect(afterAccepted.activeAttempt).toBeNull();
    expect(afterAccepted.decisions.map((decision) => decision.kind)).toEqual([
      "accepted",
      "reopened",
    ]);
    expect(afterAccepted.decisions[1]).toMatchObject({ attemptId: "attempt-1", round: 1 });

    const completed = await seedCard({
      id: "card-completed-reopen",
      decision: { kind: "completed", at: CREATED_AT, note: "done" },
      decisions: [{ kind: "completed", at: CREATED_AT, note: "done" }],
      progress: "in_progress",
    });
    await useFatiaoStore.getState().reopenCard(completed.id);
    const afterCompleted = storedCard(completed.id);
    expect(afterCompleted.decision).toBeNull();
    expect(afterCompleted.progress).toBe("todo");
    expect(afterCompleted.decisions.at(-1)?.kind).toBe("reopened");

    const cancelled = await seedCard({
      id: "card-cancelled-reopen",
      decision: { kind: "cancelled", at: CREATED_AT },
      decisions: [{ kind: "cancelled", at: CREATED_AT }],
    });
    await useFatiaoStore.getState().reopenCard(cancelled.id);
    expect(storedCard(cancelled.id).decision).toBeNull();
    expect(storedCard(cancelled.id).decisions.at(-1)?.kind).toBe("reopened");

    expect(await useFatiaoStore.getState().reopenCard(cancelled.id)).toEqual({ ok: true });

    await seedCard({ id: "card-existing-progress", progress: "in_progress", rank: 2048 });
    const completedToProgress = await seedCard({
      id: "card-completed-to-progress",
      decision: { kind: "completed", at: CREATED_AT, note: "done" },
      decisions: [{ kind: "completed", at: CREATED_AT, note: "done" }],
      progress: "todo",
      rank: 1024,
    });
    expect(
      await useFatiaoStore.getState().reopenCard(completedToProgress.id, "in_progress"),
    ).toEqual({ ok: true });
    const afterProgress = storedCard(completedToProgress.id);
    expect(afterProgress).toMatchObject({
      decision: null,
      progress: "in_progress",
      rank: 3072,
    });
    expect(afterProgress.decisions.at(-1)?.kind).toBe("reopened");
    expect(afterProgress.version).toBe(2);

    const completedToRanked = await seedCard({
      id: "card-completed-to-ranked",
      decision: { kind: "completed", at: CREATED_AT, note: "done" },
      decisions: [{ kind: "completed", at: CREATED_AT, note: "done" }],
    });
    expect(await useFatiaoStore.getState().reopenCard(completedToRanked.id, "todo", 4096)).toEqual({
      ok: true,
    });
    expect(storedCard(completedToRanked.id)).toMatchObject({
      decision: null,
      progress: "todo",
      rank: 4096,
    });
  });
});

describe("manual progress and ownership", () => {
  it("moves cards between todo and in_progress and rebalances ranks without model calls", async () => {
    const first = await seedCard({ id: "card-a", rank: 1024 });
    const second = await seedCard({ id: "card-b", rank: 2048 });
    const third = await seedCard({ id: "card-c", rank: 3072 });

    expect(await useFatiaoStore.getState().setCardProgress(first.id, "in_progress")).toEqual({
      ok: true,
    });
    expect(storedCard(first.id)).toMatchObject({
      progress: "in_progress",
      lane: "idea",
      version: 2,
    });

    expect(
      await useFatiaoStore.getState().arrangeProgressGroup("todo", [third.id, second.id]),
    ).toEqual({ ok: true });
    expect(storedCard(third.id).rank).toBe(1024);
    expect(storedCard(second.id).rank).toBe(2048);

    expect(await useFatiaoStore.getState().arrangeProgressGroup("in_progress", [first.id])).toEqual(
      { ok: true },
    );
    expect(storedCard(first.id).rank).toBe(1024);

    const ended = await seedCard({
      id: "card-ended",
      decision: { kind: "completed", at: CREATED_AT },
    });
    expect(await useFatiaoStore.getState().setCardProgress(ended.id, "in_progress")).toMatchObject({
      ok: false,
    });

    const active = await seedCard({
      id: "card-active",
      activeAttempt: makeAttemptPointer(),
    });
    expect(await useFatiaoStore.getState().setCardProgress(active.id, "in_progress")).toMatchObject(
      { ok: false },
    );
  });

  it("changes project ownership without touching execution target, thread binding or attempts", async () => {
    const pointer = makeAttemptPointer();
    const target = resolvedTarget();
    const card = await seedCard({
      id: "card-owner",
      project: { environmentId, projectId, projectTitle: "示例项目" },
      target,
      activeAttempt: pointer,
      threadBinding: { environmentId, projectId, threadId },
      round: 1,
      intent: "research",
    });
    const attempt = makeAttempt(card, { target: target as FatiaoAttempt["target"] });
    const written = await writeNewFatiaoAttempt({
      store: localStore(),
      attempt,
      cardCreatedAt: card.createdAt,
    });
    expect(written.status).toBe("saved");
    const attemptBefore = await localStore().readFile(
      fatiaoAttemptPath(card.createdAt, card.id, attempt.id),
    );

    const result = await useFatiaoStore.getState().setCardProject(card.id, {
      environmentId: otherEnvironmentId,
      projectId: otherProjectId,
      projectTitle: "新归属",
    });
    expect(result.ok).toBe(true);
    const updated = storedCard(card.id);
    expect(updated.project).toEqual({
      environmentId: otherEnvironmentId,
      projectId: otherProjectId,
      projectTitle: "新归属",
    });
    expect(updated.target).toEqual(target);
    expect(updated.activeAttempt).toEqual(pointer);
    expect(updated.threadBinding).toEqual({ environmentId, projectId, threadId });
    expect(updated.round).toBe(1);
    expect(updated.version).toBe(2);

    const attemptAfter = await localStore().readFile(
      fatiaoAttemptPath(card.createdAt, card.id, attempt.id),
    );
    expect(attemptAfter).toEqual(attemptBefore);

    expect(await useFatiaoStore.getState().setCardProject(card.id, null)).toEqual({ ok: true });
    expect(storedCard(card.id).project).toBeNull();
  });

  it("updates plannedDate and manualOnly, and blocks dispatch for manualOnly cards", async () => {
    const card = await seedCard({ id: "card-flags" });
    expect(await useFatiaoStore.getState().setCardPlannedDate(card.id, "2026-12-29")).toEqual({
      ok: true,
    });
    expect(storedCard(card.id).plannedDate).toBe("2026-12-29");
    expect(await useFatiaoStore.getState().setCardPlannedDate(card.id, "2026/12/29")).toMatchObject(
      { ok: false },
    );
    expect(await useFatiaoStore.getState().setCardPlannedDate(card.id, null)).toEqual({ ok: true });
    expect(storedCard(card.id).plannedDate).toBeNull();

    expect(await useFatiaoStore.getState().setCardManualOnly(card.id, true)).toEqual({ ok: true });
    expect(storedCard(card.id).manualOnly).toBe(true);

    const blocked = await useFatiaoStore.getState().dispatchCard({
      cardId: card.id,
      target: resolvedTarget(),
      workspace: { mode: "local" },
      prompt: "请调研",
      threadMode: "new",
      isGitRepo: true,
    });
    expect(blocked).toMatchObject({ ok: false });
    expect(blocked.message).toContain("仅自己处理");
    expect(storedCard(card.id).pendingDispatch).toBeNull();

    await useFatiaoStore.getState().setCardManualOnly(card.id, false);
    const notManual = await useFatiaoStore.getState().dispatchCard({
      cardId: card.id,
      target: resolvedTarget(),
      workspace: { mode: "local" },
      prompt: "请调研",
      threadMode: "new",
      isGitRepo: true,
    });
    expect(notManual.ok).toBe(false);
    expect(notManual.message).not.toContain("仅自己处理");
    expect(storedCard(card.id).pendingDispatch).toBeNull();
  });
});

describe("plan adoption and switch to manual", () => {
  it("adopts a completed plan review, persists the snapshot and clears the attempt", async () => {
    const pointer = makeAttemptPointer({ round: 2 });
    const card = await seedCard({
      id: "card-plan",
      intent: "plan",
      activeAttempt: pointer,
      threadBinding: { environmentId, projectId, threadId },
      round: 2,
    });
    useFatiaoStore.setState({ viewCache: { [card.id]: "review" } });

    const result = await useFatiaoStore.getState().adoptPlan(card.id, {
      summary: " 先按项目聚合查询，再补周报接口。 ",
    });
    expect(result).toEqual({ ok: true });
    const updated = storedCard(card.id);
    expect(updated.adoptedPlan).toMatchObject({
      attemptId: "attempt-1",
      round: 2,
      threadId,
      runId: null,
      summary: "先按项目聚合查询，再补周报接口。",
    });
    expect(updated.adoptedPlan?.at).toBeTruthy();
    expect(updated.activeAttempt).toBeNull();
    expect(updated.threadBinding).toEqual({ environmentId, projectId, threadId });
    expect(updated.decisions.at(-1)).toMatchObject({
      kind: "plan_adopted",
      attemptId: "attempt-1",
      round: 2,
      summary: "先按项目聚合查询，再补周报接口。",
    });
    expect(updated.version).toBe(2);

    await useFatiaoStore.getState().load({ refreshListCache: true });
    expect(storedCard(card.id).adoptedPlan?.summary).toBe("先按项目聚合查询，再补周报接口。");

    const again = await useFatiaoStore.getState().adoptPlan(card.id, { summary: "再来一次" });
    expect(again).toMatchObject({ ok: false });
  });

  it("rejects plan adoption outside review and for non-plan intents", async () => {
    const planTodo = await seedCard({ id: "card-plan-todo", intent: "plan" });
    expect(
      await useFatiaoStore.getState().adoptPlan(planTodo.id, { summary: "方案" }),
    ).toMatchObject({ ok: false });

    const researchReview = await seedCard({
      id: "card-research-review",
      intent: "research",
      activeAttempt: makeAttemptPointer(),
    });
    useFatiaoStore.setState({ viewCache: { [researchReview.id]: "review" } });
    const result = await useFatiaoStore.getState().adoptPlan(researchReview.id, {
      summary: "方案",
    });
    expect(result).toMatchObject({ ok: false });
  });

  it("switches a review card to manual work after clearing the finished attempt", async () => {
    const pointer = makeAttemptPointer();
    const card = await seedCard({
      id: "card-manual-switch",
      activeAttempt: pointer,
      threadBinding: { environmentId, projectId, threadId },
    });
    useFatiaoStore.setState({ viewCache: { [card.id]: "review" } });

    expect(await useFatiaoStore.getState().switchToManualFromReview(card.id)).toEqual({
      ok: true,
    });
    const updated = storedCard(card.id);
    expect(updated.activeAttempt).toBeNull();
    expect(updated.progress).toBe("in_progress");
    expect(updated.threadBinding).toEqual({ environmentId, projectId, threadId });
    expect(updated.version).toBe(2);

    const unknown = await seedCard({
      id: "card-switch-unknown",
      activeAttempt: makeAttemptPointer({ status: "unknown" }),
    });
    expect(await useFatiaoStore.getState().switchToManualFromReview(unknown.id)).toMatchObject({
      ok: false,
    });
  });
});

describe("portable backup and import", () => {
  it("exports cards and attempts, previews them and imports with deduplication and conflicts", async () => {
    const cardA = await seedCard({
      id: "card-export-a",
      title: "导出卡片 A",
      progress: "in_progress",
      plannedDate: "2026-12-29",
      manualOnly: true,
      adoptedPlan: {
        attemptId: "attempt-1",
        round: 1,
        threadId,
        runId: null,
        summary: "已采纳方案",
        at: "2026-12-29T05:00:00.000Z",
      },
      decisions: [
        {
          kind: "plan_adopted",
          at: "2026-12-29T05:00:00.000Z",
          attemptId: "attempt-1",
          round: 1,
          threadId,
          runId: null,
          summary: "已采纳方案",
        },
      ],
      version: 2,
    });
    await seedCard({
      id: "card-export-b",
      title: "已取消卡片",
      decision: { kind: "cancelled", at: CREATED_AT, reason: "不做了" },
      decisions: [{ kind: "cancelled", at: CREATED_AT, reason: "不做了" }],
    });
    const attempt = makeAttempt(cardA, { id: "attempt-export-1" });
    expect(
      (
        await writeNewFatiaoAttempt({
          store: localStore(),
          attempt,
          cardCreatedAt: cardA.createdAt,
        })
      ).status,
    ).toBe("saved");

    const exported = await useFatiaoStore.getState().exportFatiaoBundle();
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.cardCount).toBe(2);
    expect(exported.attemptCount).toBe(1);
    const parsedBundle = parseFatiaoExportBundle(exported.json);
    expect(parsedBundle?.cards.map((card) => card.id).sort()).toEqual([
      "card-export-a",
      "card-export-b",
    ]);

    // Move to a fresh local store and import the backup.
    scope = freshScope();
    resetStoreState(scope);
    await useFatiaoStore.getState().load({ refreshListCache: true });

    const preview = await useFatiaoStore.getState().previewImportBundle(exported.json);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.plan.newCards).toHaveLength(2);
    expect(preview.plan.newAttempts).toHaveLength(1);
    expect(preview.plan.conflicts).toHaveLength(0);

    const imported = await useFatiaoStore
      .getState()
      .importFatiaoBundle(exported.json, "skip_conflicts");
    expect(imported).toMatchObject({
      ok: true,
      importedCards: 2,
      importedAttempts: 1,
      overwrittenCards: 0,
    });
    expect(storedCard("card-export-a")).toMatchObject({
      title: "导出卡片 A",
      progress: "in_progress",
      plannedDate: "2026-12-29",
      manualOnly: true,
      adoptedPlan: { summary: "已采纳方案" },
    });
    expect(storedCard("card-export-b").decision).toMatchObject({
      kind: "cancelled",
      reason: "不做了",
    });
    const importedAttempts = await listFatiaoAttempts({
      store: localStore(),
      card: { id: cardA.id, createdAt: cardA.createdAt },
    });
    expect(importedAttempts.status).toBe("ok");
    if (importedAttempts.status === "ok") {
      expect(importedAttempts.attempts.map((record) => record.attempt.id)).toEqual([
        "attempt-export-1",
      ]);
    }

    const repeated = await useFatiaoStore
      .getState()
      .importFatiaoBundle(exported.json, "skip_conflicts");
    expect(repeated).toMatchObject({
      ok: true,
      importedCards: 0,
      importedAttempts: 0,
      identicalCards: 2,
      identicalAttempts: 1,
    });

    const modifiedBundle = {
      ...parsedBundle!,
      cards: parsedBundle!.cards.map((card) =>
        card.id === "card-export-a"
          ? { ...card, title: "导入覆盖后的标题", version: (card.version ?? 1) + 1 }
          : card,
      ),
    };
    const modifiedRaw = JSON.stringify(modifiedBundle);
    const skipped = await useFatiaoStore
      .getState()
      .importFatiaoBundle(modifiedRaw, "skip_conflicts");
    expect(skipped).toMatchObject({ ok: true, overwrittenCards: 0, skippedConflicts: 1 });
    expect(storedCard("card-export-a").title).toBe("导出卡片 A");

    const overwritten = await useFatiaoStore
      .getState()
      .importFatiaoBundle(modifiedRaw, "overwrite_conflicts");
    expect(overwritten).toMatchObject({ ok: true, overwrittenCards: 1 });
    expect(storedCard("card-export-a").title).toBe("导入覆盖后的标题");
  });

  it("rejects malformed bundles", async () => {
    const preview = await useFatiaoStore.getState().previewImportBundle("{broken");
    expect(preview).toMatchObject({ ok: false });
    const imported = await useFatiaoStore
      .getState()
      .importFatiaoBundle(JSON.stringify({ kind: "other" }), "skip_conflicts");
    expect(imported).toMatchObject({ ok: false });
  });

  it("copies the bootstrap default scope forward once the local environment is known", async () => {
    useFatiaoStore.setState({ storageScopeKey: "default" });
    resetStoreState("default");
    await useFatiaoStore.getState().load({ refreshListCache: true });
    const created = await useFatiaoStore.getState().captureQuickIdea({
      text: "环境就绪前记下的想法",
    });
    expect(created.ok).toBe(true);

    await useFatiaoStore.getState().setStorageScopeKey("env-scope-1");
    await useFatiaoStore.getState().load({ refreshListCache: true });
    expect(storedCard(created.createdIds[0]!).title).toBe("环境就绪前记下的想法");
  });
});

describe("migration core", () => {
  function legacyCard(id: string, overrides: Partial<FatiaoCard> = {}): FatiaoCard {
    return makeCard({ id, ...overrides });
  }

  it("copies cards and attempts from a file store double into local storage and verifies them", async () => {
    const source = createFatiaoMemoryFileStore();
    const card = legacyCard("card-migrate", { title: "迁移卡片" });
    expect((await createFatiaoCard({ store: source, card })).status).toBe("saved");
    const attempt = makeAttempt(card, { id: "attempt-migrate-1" });
    expect(
      (await writeNewFatiaoAttempt({ store: source, attempt, cardCreatedAt: card.createdAt }))
        .status,
    ).toBe("saved");

    const destination = createFatiaoIdbFileStore(fatiaoIdbDatabaseName(freshScope()));
    const migrated = await migrateFatiaoStore({
      sourceStore: source,
      sourceOwner: null,
      localStore: destination,
    });
    expect(migrated).toEqual({ ok: true, cardCount: 1, attemptCount: 1 });
    const scan = await scanFatiaoData({ store: destination });
    expect(scan.cards.map((record) => record.card.id)).toEqual(["card-migrate"]);
    const attempts = await listFatiaoAttempts({ store: destination, card });
    expect(attempts.status).toBe("ok");
    if (attempts.status === "ok") {
      expect(attempts.attempts.map((record) => record.attempt.id)).toEqual(["attempt-migrate-1"]);
    }

    const repeated = await migrateFatiaoStore({
      sourceStore: source,
      sourceOwner: null,
      localStore: destination,
    });
    expect(repeated).toEqual({ ok: true, cardCount: 1, attemptCount: 1 });
    expect((await scanFatiaoData({ store: destination })).cards).toHaveLength(1);
  });

  it("refuses to overwrite local cards with conflicting content and refuses corrupt sources", async () => {
    const source = createFatiaoMemoryFileStore();
    const card = legacyCard("card-conflict", { title: "源版本" });
    await createFatiaoCard({ store: source, card });
    const destination = createFatiaoIdbFileStore(fatiaoIdbDatabaseName(freshScope()));
    await createFatiaoCard({
      store: destination,
      card: legacyCard("card-conflict", { title: "本机版本" }),
    });
    const conflict = await migrateFatiaoStore({
      sourceStore: source,
      sourceOwner: null,
      localStore: destination,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.message).toContain("同 ID");

    const corruptSource = createFatiaoMemoryFileStore();
    await corruptSource.writeFile("fatiao/cards/2026-12/card-broken.json", "{ broken");
    const broken = await migrateFatiaoStore({
      sourceStore: corruptSource,
      sourceOwner: null,
      localStore: createFatiaoIdbFileStore(fatiaoIdbDatabaseName(freshScope())),
    });
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.message).toContain("无法读取");
  });
});
