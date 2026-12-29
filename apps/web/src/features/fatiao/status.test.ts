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
  computeFatiaoCardStatus,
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
    target: null,
    intent: "research",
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

describe("computeFatiaoCardStatus", () => {
  it("keeps cards without an attempt in their user lane", () => {
    const idea = card({ activeAttempt: null, lane: "idea" });
    expect(computeFatiaoCardStatus(idea, context()).group).toBe("idea");
    expect(computeFatiaoCardStatus(idea, context()).canDispatch).toBe(true);
  });

  it("shows a persisted dispatch placeholder for reconciliation", () => {
    const pending = card({
      pendingDispatch: {
        attemptId: "attempt-2",
        commandId: CommandId.make("command-2"),
        threadId: ThreadId.make("thread-2"),
        messageId: MessageId.make("message-2"),
        threadMode: "new",
        round: 2,
        target: {
          environmentId,
          projectId,
          projectTitle: "Project",
          modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
          runtimeMode: "approval-required",
          interactionMode: "default",
        },
        workspace: { mode: "local" },
        title: "T",
        prompt: "P",
        acceptance: "",
        intent: "research",
        createdAt: "2026-12-29T04:00:00.000Z",
      },
    });
    const status = computeFatiaoCardStatus(pending, context());
    expect(status).toMatchObject({ group: "abnormal", hint: "reconcile", canDispatch: false });
  });

  it("keeps the previous lane with a hint while offline or syncing", () => {
    const status = computeFatiaoCardStatus(
      card(),
      context({ environmentConnected: false, cachedGroup: "review" }),
    );
    expect(status).toMatchObject({ group: "review", hint: "offline", canAccept: false });
    const syncing = computeFatiaoCardStatus(
      card(),
      context({ shellLive: false, shell: null, cachedGroup: "working" }),
    );
    expect(syncing).toMatchObject({ group: "working", hint: "syncing" });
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
    expect(approval.group).toBe("action");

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
    expect(running.group).toBe("working");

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
      expect(result.group).toBe("abnormal");
    }
  });

  it("allows acceptance only after this round completed and no background work blocks it", () => {
    const completed = computeFatiaoCardStatus(card(), context());
    expect(completed).toMatchObject({
      group: "review",
      canAccept: true,
      canReturn: true,
    });

    const wakeOnly = computeFatiaoCardStatus(
      card(),
      context({ shell: shell({ latestRunBackgroundWake: true }) }),
    );
    expect(wakeOnly).toMatchObject({ group: "review", canAccept: true });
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
    });
    const unknown = computeFatiaoCardStatus(
      card(),
      context({ shell: laterShell, cachedGroup: null }),
    );
    expect(unknown).toMatchObject({
      group: "abnormal",
      hint: "later_conversation",
      canAccept: false,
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
