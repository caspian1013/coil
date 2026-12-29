import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { FatiaoCard } from "@t3tools/shared/fatiaoStorage";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  boardColumnOfGroup,
  computeFatiaoCardStatus,
  isFatiaoEndedGroup,
  isFatiaoMineGroup,
  isPlannedForTodayOrOverdue,
  localTodayIsoDate,
  type FatiaoCardStatusContext,
  type FatiaoComputedGroup,
} from "./status";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");
const threadId = ThreadId.make("thread-1");
const runId = RunId.make("run-1");
const nowDate = DateTime.makeUnsafe("2026-12-29T04:00:00.000Z");

const baseShell: OrchestrationV2ThreadShell = {
  id: threadId,
  projectId,
  title: "Thread",
  providerInstanceId: ProviderInstanceId.make("codex"),
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: null,
  worktreePath: null,
  activeProviderThreadId: null,
  lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
  forkedFrom: null,
  createdBy: "user",
  creationSource: "web",
  latestRunId: runId,
  latestRunRequestedAt: nowDate,
  latestRunStartedAt: nowDate,
  latestRunCompletedAt: nowDate,
  activeRunId: null,
  status: "completed",
  pendingRuntimeRequest: null,
  pendingGuestMessageCount: 0,
  latestVisibleMessage: {
    id: MessageId.make("message-answer"),
    role: "assistant",
    text: "本轮交付摘要",
    updatedAt: nowDate,
  },
  latestUserMessageAt: nowDate,
  hasActionableProposedPlan: false,
  pendingBackgroundTasks: [],
  itemCount: 1,
  visibleItemCount: 1,
  createdAt: nowDate,
  updatedAt: nowDate,
  archivedAt: null,
  settledOverride: null,
  settledAt: null,
  deletedAt: null,
};

function shell(overrides: Partial<OrchestrationV2ThreadShell> = {}) {
  return presentThreadShell(environmentId, { ...baseShell, ...overrides });
}

function card(overrides: Partial<FatiaoCard> = {}): FatiaoCard {
  return {
    id: "card-1",
    schemaVersion: 1,
    title: "确认接口字段",
    body: "",
    sourceRefs: [],
    project: null,
    target: null,
    intent: "research",
    progress: "todo",
    plannedDate: null,
    manualOnly: false,
    adoptedPlan: null,
    version: 1,
    acceptance: "给出字段说明",
    rank: 1024,
    blockedBy: [],
    activeAttempt: {
      id: "attempt-1",
      commandId: CommandId.make("command-1"),
      threadId,
      messageId: MessageId.make("message-1"),
      runId,
      environmentId,
      projectId,
      round: 1,
      status: "sent",
      createdAt: "2026-12-29T04:00:00.000Z",
      updatedAt: "2026-12-29T04:00:00.000Z",
    },
    decision: null,
    decisions: [],
    lane: "ready",
    round: 1,
    threadBinding: { environmentId, projectId, threadId },
    pendingDispatch: null,
    pendingDraft: null,
    createdAt: "2026-12-29T04:00:00.000Z",
    updatedAt: "2026-12-29T04:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function context(overrides: Partial<FatiaoCardStatusContext> = {}): FatiaoCardStatusContext {
  return {
    environmentConnected: true,
    shellLive: true,
    shell: shell(),
    isWorking: isThreadWorking,
    cachedGroup: null,
    threadConfirmedMissing: false,
    ...overrides,
  };
}

const pendingDispatch = {
  attemptId: "attempt-2",
  commandId: CommandId.make("command-2"),
  threadId: ThreadId.make("thread-2"),
  messageId: MessageId.make("message-2"),
  threadMode: "new" as const,
  round: 2,
  target: {
    environmentId,
    projectId,
    projectTitle: "Project",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode: "approval-required" as const,
    interactionMode: "default" as const,
  },
  workspace: { mode: "local" as const },
  title: "T",
  prompt: "P",
  acceptance: "",
  intent: "research" as const,
  createdAt: "2026-12-29T04:00:00.000Z",
};

describe("computeFatiaoCardStatus", () => {
  it("keeps cards without an attempt in todo or in_progress with manual actions", () => {
    const todo = card({ activeAttempt: null, progress: "todo" });
    expect(computeFatiaoCardStatus(todo, context())).toMatchObject({
      group: "todo",
      canCompleteManually: true,
      canCancel: true,
      canDispatch: true,
      canAccept: false,
      canAdoptPlan: false,
      canReopen: false,
    });
    const inProgress = card({ activeAttempt: null, progress: "in_progress" });
    expect(computeFatiaoCardStatus(inProgress, context())).toMatchObject({
      group: "in_progress",
      canCompleteManually: true,
      canCancel: true,
      canDispatch: true,
    });
  });

  it("does not require projects, threads or models for manual todos", () => {
    const manual = card({
      activeAttempt: null,
      threadBinding: null,
      target: null,
      project: null,
      intent: null,
    });
    expect(
      computeFatiaoCardStatus(manual, context({ shell: null, shellLive: false })),
    ).toMatchObject({
      group: "todo",
      hint: null,
      canCompleteManually: true,
      canCancel: true,
      canDispatch: true,
    });
  });

  it("blocks dispatch for manualOnly cards but still allows complete and cancel", () => {
    const manualOnly = card({ activeAttempt: null, manualOnly: true });
    expect(computeFatiaoCardStatus(manualOnly, context())).toMatchObject({
      group: "todo",
      canDispatch: false,
      canCompleteManually: true,
      canCancel: true,
    });
  });

  it("surfaces pending drafts without an active attempt", () => {
    const draft = card({
      activeAttempt: null,
      pendingDraft: {
        environmentId,
        projectId,
        threadId,
        draftId: "draft-1",
        prompt: "预填内容",
        createdAt: "2026-12-29T04:00:00.000Z",
      },
    });
    expect(computeFatiaoCardStatus(draft, context())).toMatchObject({
      group: "todo",
      hint: "pending_draft",
      canCompleteManually: true,
      canCancel: true,
      canDispatch: true,
    });
  });

  it("treats rejected or verified-not-created attempts as ready for manual actions again", () => {
    for (const status of ["rejected", "verified_not_created"] as const) {
      const result = computeFatiaoCardStatus(
        card({
          activeAttempt: { ...card().activeAttempt!, status, runId: null },
          progress: "in_progress",
        }),
        context(),
      );
      expect(result).toMatchObject({
        group: "in_progress",
        canCompleteManually: true,
        canCancel: true,
        canDispatch: true,
      });
    }
  });

  it("shows a persisted dispatch placeholder for reconciliation", () => {
    const status = computeFatiaoCardStatus(card({ pendingDispatch }), context());
    expect(status).toMatchObject({
      group: "abnormal",
      hint: "reconcile",
      canCompleteManually: false,
      canCancel: false,
      canDispatch: false,
      canAdoptPlan: false,
    });
  });

  it("treats an unknown dispatch as reconciliation instead of an active run", () => {
    const status = computeFatiaoCardStatus(
      card({ activeAttempt: { ...card().activeAttempt!, status: "unknown", runId: null } }),
      context(),
    );
    expect(status).toMatchObject({
      group: "abnormal",
      hint: "reconcile",
      canCompleteManually: false,
      canCancel: false,
      canDispatch: false,
      canAccept: false,
    });
  });

  it("maps manual and accepted decisions to ended groups with reopen", () => {
    const completed = computeFatiaoCardStatus(
      card({
        decision: { kind: "completed", at: "2026-12-29T05:00:00.000Z", note: "done" },
      }),
      context(),
    );
    expect(completed).toMatchObject({
      group: "completed",
      canCompleteManually: false,
      canCancel: false,
      canDispatch: false,
      canReopen: true,
    });
    const cancelled = computeFatiaoCardStatus(
      card({
        decision: { kind: "cancelled", at: "2026-12-29T05:00:00.000Z", reason: "not now" },
      }),
      context(),
    );
    expect(cancelled).toMatchObject({
      group: "cancelled",
      canCompleteManually: false,
      canCancel: false,
      canReopen: true,
    });
    const accepted = computeFatiaoCardStatus(
      card({
        decision: {
          kind: "accepted",
          at: "2026-12-29T05:00:00.000Z",
          attemptId: "attempt-1",
          round: 1,
          threadId,
          runId,
          scope: "范围",
          delivery: "交付",
        },
      }),
      context(),
    );
    expect(accepted).toMatchObject({ group: "completed", canReopen: true });
  });

  it("keeps the previous lane with a hint while offline or syncing", () => {
    const status = computeFatiaoCardStatus(
      card(),
      context({ environmentConnected: false, cachedGroup: "review" }),
    );
    expect(status).toMatchObject({
      group: "review",
      hint: "offline",
      canAccept: false,
      canCompleteManually: true,
      canCancel: true,
    });
    const syncing = computeFatiaoCardStatus(
      card(),
      context({ shellLive: false, shell: null, cachedGroup: "working" }),
    );
    expect(syncing).toMatchObject({
      group: "working",
      hint: "syncing",
      canCompleteManually: false,
      canCancel: false,
    });
  });

  it("routes actionable approvals, questions, guest requests, manual background tasks and settled plans to action", () => {
    const approval = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          pendingRuntimeRequest: {
            id: "request-1" as never,
            kind: "command",
            createdAt: nowDate,
          },
        }),
      }),
    );
    expect(approval).toMatchObject({
      group: "action",
      canCompleteManually: false,
      canCancel: true,
      canAccept: false,
    });

    const question = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          pendingRuntimeRequest: {
            id: "request-2" as never,
            kind: "user_input",
            createdAt: nowDate,
          },
        }),
      }),
    );
    expect(question.group).toBe("action");

    const guest = computeFatiaoCardStatus(
      card(),
      context({ shell: shell({ pendingGuestMessageCount: 2 }) }),
    );
    expect(guest.group).toBe("action");

    const manualBackground = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          pendingBackgroundTasks: [{ kind: "command", taskId: "task-1", needsUserAction: true }],
        }),
      }),
    );
    expect(manualBackground.group).toBe("action");

    const plan = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({ interactionMode: "plan", hasActionableProposedPlan: true }),
      }),
    );
    expect(plan.group).toBe("action");

    const authRefresh = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          pendingRuntimeRequest: {
            id: "request-auth" as never,
            kind: "auth_refresh",
            createdAt: nowDate,
          },
        }),
      }),
    );
    expect(authRefresh.group).toBe("action");
  });

  it("treats active, queued, remote and holding background work as working", () => {
    const running = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          status: "running",
          activeRunId: runId,
          latestRunCompletedAt: null,
        }),
      }),
    );
    expect(running).toMatchObject({
      group: "working",
      canCompleteManually: false,
      canCancel: false,
      canDispatch: false,
    });

    const backgroundHold = computeFatiaoCardStatus(
      card(),
      context({
        shell: shell({
          pendingBackgroundTasks: [{ kind: "subagent", taskId: "subagent-1" }],
        }),
      }),
    );
    expect(backgroundHold.group).toBe("working");

    const remoteShell = { ...shell({ status: "idle" }), remoteWorking: true };
    const remote = computeFatiaoCardStatus(card(), context({ shell: remoteShell }));
    expect(remote.group).toBe("working");
  });

  it("keeps failures and interruptions abnormal even when the thread was just visited", () => {
    for (const status of ["failed", "interrupted", "cancelled", "rolled_back"] as const) {
      const result = computeFatiaoCardStatus(
        card(),
        context({
          shell: shell({
            status,
            latestRunCompletedAt: nowDate,
            lastVisitedAt: nowDate,
          }),
        }),
      );
      expect(result).toMatchObject({
        group: "abnormal",
        canCompleteManually: false,
        canCancel: true,
        canReturn: true,
      });
    }
  });

  it("allows acceptance only after this round completed and no background work blocks it", () => {
    const completed = computeFatiaoCardStatus(card(), context());
    expect(completed).toMatchObject({
      group: "review",
      canAccept: true,
      canReturn: true,
      canCompleteManually: true,
      canCancel: true,
      canAdoptPlan: false,
    });

    const wakeOnly = computeFatiaoCardStatus(
      card(),
      context({ shell: shell({ latestRunBackgroundWake: true }) }),
    );
    expect(wakeOnly).toMatchObject({ group: "review", canAccept: true });
  });

  it("allows adopting a plan only in review for plan intent cards with an active attempt", () => {
    const planReview = computeFatiaoCardStatus(card({ intent: "plan" }), context());
    expect(planReview).toMatchObject({
      group: "review",
      canAdoptPlan: true,
      canAccept: true,
      canReturn: true,
    });
    expect(computeFatiaoCardStatus(card({ intent: "implement" }), context()).canAdoptPlan).toBe(
      false,
    );
    expect(computeFatiaoCardStatus(card({ intent: null }), context()).canAdoptPlan).toBe(false);
    expect(
      computeFatiaoCardStatus(card({ intent: "plan", activeAttempt: null }), context())
        .canAdoptPlan,
    ).toBe(false);
  });

  it("keeps the old conclusion when a later conversation exists but asks for manual confirmation", () => {
    const laterShell = shell({
      latestRunId: RunId.make("run-2"),
      status: "completed",
      latestRunCompletedAt: nowDate,
    });
    const kept = computeFatiaoCardStatus(
      card(),
      context({ shell: laterShell, cachedGroup: "review" }),
    );
    expect(kept).toMatchObject({
      group: "review",
      hint: "later_conversation",
      hasLaterConversation: true,
      canAccept: true,
      canReturn: true,
    });
    const unknown = computeFatiaoCardStatus(
      card(),
      context({ shell: laterShell, cachedGroup: null }),
    );
    expect(unknown).toMatchObject({
      group: "abnormal",
      hint: "later_conversation",
      canAccept: false,
      canCompleteManually: false,
    });
  });

  it("marks deleted or verified-missing threads as abnormal", () => {
    const deleted = computeFatiaoCardStatus(
      card(),
      context({ shell: shell({ deletedAt: nowDate }) }),
    );
    expect(deleted).toMatchObject({ group: "abnormal", hint: "missing_thread" });
    const missing = computeFatiaoCardStatus(
      card(),
      context({ shell: null, threadConfirmedMissing: true }),
    );
    expect(missing).toMatchObject({ group: "abnormal", hint: "missing_thread" });
  });

  it("keeps a cached lane when the shell is absent from a live list", () => {
    const cached: FatiaoComputedGroup = "review";
    const status = computeFatiaoCardStatus(
      card(),
      context({ shell: null, shellLive: true, cachedGroup: cached }),
    );
    expect(status).toMatchObject({ group: "review", hint: "missing_thread" });
  });
});

describe("Fatiao group helpers", () => {
  it("classifies mine and ended groups", () => {
    for (const group of ["action", "review", "abnormal"] as const) {
      expect(isFatiaoMineGroup(group)).toBe(true);
      expect(isFatiaoEndedGroup(group)).toBe(false);
    }
    for (const group of ["todo", "in_progress", "working"] as const) {
      expect(isFatiaoMineGroup(group)).toBe(false);
      expect(isFatiaoEndedGroup(group)).toBe(false);
    }
    expect(isFatiaoMineGroup("completed")).toBe(false);
    expect(isFatiaoEndedGroup("completed")).toBe(true);
    expect(isFatiaoEndedGroup("cancelled")).toBe(true);
  });

  it("maps groups to the four board columns", () => {
    expect(boardColumnOfGroup("todo")).toBe("todo");
    expect(boardColumnOfGroup("in_progress")).toBe("in_progress");
    expect(boardColumnOfGroup("working")).toBe("in_progress");
    expect(boardColumnOfGroup("action")).toBe("mine");
    expect(boardColumnOfGroup("review")).toBe("mine");
    expect(boardColumnOfGroup("abnormal")).toBe("mine");
    expect(boardColumnOfGroup("completed")).toBe("done");
    expect(boardColumnOfGroup("cancelled")).toBeNull();
  });
});

describe("Fatiao date helpers", () => {
  it("formats the local calendar date rather than the UTC date", () => {
    const local = new Date(2026, 11, 29, 0, 5, 0);
    expect(localTodayIsoDate(local)).toBe("2026-12-29");
    const month = String(local.getMonth() + 1).padStart(2, "0");
    const day = String(local.getDate()).padStart(2, "0");
    expect(localTodayIsoDate(local)).toBe(`${local.getFullYear()}-${month}-${day}`);
  });

  it("includes overdue items planned before today and excludes ended or deleted cards", () => {
    const today = "2026-12-29";
    const base = { plannedDate: "2026-12-28", decision: null, deletedAt: null };
    expect(isPlannedForTodayOrOverdue(base, today)).toBe(true);
    expect(isPlannedForTodayOrOverdue({ ...base, plannedDate: "2026-12-29" }, today)).toBe(true);
    expect(isPlannedForTodayOrOverdue({ ...base, plannedDate: "2026-12-30" }, today)).toBe(false);
    expect(isPlannedForTodayOrOverdue({ ...base, plannedDate: null }, today)).toBe(false);
    expect(
      isPlannedForTodayOrOverdue(
        {
          ...base,
          decision: { kind: "completed", at: "2026-12-29T04:00:00.000Z" },
        },
        today,
      ),
    ).toBe(false);
    expect(
      isPlannedForTodayOrOverdue({ ...base, deletedAt: "2026-12-29T04:00:00.000Z" }, today),
    ).toBe(false);
  });
});
