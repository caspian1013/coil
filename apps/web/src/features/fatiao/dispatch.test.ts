import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  OrchestrationV2DispatchCommandError,
  OrchestrationV2ThreadLaunchError,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import type { FatiaoResolvedTarget } from "@t3tools/shared/fatiaoStorage";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Cause from "effect/Cause";
import { describe, expect, it } from "vite-plus/test";

import {
  activeRuns,
  classifyDispatchFailure,
  findBoundAssistantText,
  findRunByUserMessageId,
  findRunForAttempt,
  hasLaterRuns,
  prepareFatiaoDispatch,
  readStartTurnReceipt,
} from "./dispatch";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");
const threadId = ThreadId.make("thread-1");
const messageId = MessageId.make("message-1");
const commandId = CommandId.make("command-1");
const now = "2026-12-29T04:00:00.000Z";

const target: FatiaoResolvedTarget = {
  environmentId,
  projectId,
  projectTitle: "Project",
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  runtimeMode: "approval-required",
  interactionMode: "default",
};

const card = {
  id: "card-1",
  title: "确认接口字段",
  body: "整理字段与缺省值。",
  acceptance: "给出字段说明",
  intent: "research" as const,
  round: 0,
  createdAt: now,
};

function prepare(overrides: Partial<Parameters<typeof prepareFatiaoDispatch>[0]> = {}) {
  return prepareFatiaoDispatch({
    card,
    target,
    workspace: { mode: "local" },
    prompt: "请先调查并给依据。",
    threadMode: "new",
    threadId,
    messageId,
    commandId,
    attemptId: "attempt-1",
    now,
    projectWorkspaceRoot: "/workspace/project",
    isGitRepo: true,
    ...overrides,
  });
}

describe("prepareFatiaoDispatch", () => {
  it("uses planComposerTurn and persists a fresh attempt intent with resend disabled", () => {
    const prepared = prepare();
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.needsWorktreeApproval).toBe(false);
    expect(prepared.pending).toMatchObject({
      attemptId: "attempt-1",
      commandId,
      threadId,
      messageId,
      threadMode: "new",
      round: 1,
      prompt: "请先调查并给依据。",
    });
    expect(prepared.attempt.dispatchStatus).toBe("pending");
    expect(prepared.startTurnInput.commandId).toBe(commandId);
    expect(prepared.startTurnInput.threadId).toBe(threadId);
    expect(prepared.startTurnInput.resendAfterSocketLoss).toBe(false);
    expect(prepared.startTurnInput.waitForSession).toBe(false);
    expect(prepared.startTurnInput.message?.messageId).toBe(messageId);
    expect(prepared.startTurnInput.bootstrap?.createThread).toMatchObject({
      projectId,
      title: "确认接口字段",
      modelSelection: target.modelSelection,
    });
    expect(prepared.startTurnInput.bootstrap?.prepareWorktree).toBeUndefined();
  });

  it("keeps multi-repository and startFromOrigin worktree semantics with approval required", () => {
    const prepared = prepare({
      workspace: {
        mode: "worktree",
        baseBranch: "main",
        startFromOrigin: true,
        worktreeRepositories: [{ path: "/workspace/project/repo-a" }],
      },
    });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.plan.baseBranchForWorktree).toBe("main");
    expect(prepared.needsWorktreeApproval).toBe(true);
    expect(prepared.startTurnInput.bootstrap?.prepareWorktree).toEqual({
      projectCwd: "/workspace/project",
      baseBranch: "main",
      startFromOrigin: true,
      repositories: [{ path: "/workspace/project/repo-a" }],
    });
    expect(prepared.startTurnInput.bootstrap?.runSetupScript).toBe(true);
  });

  it("requires a base branch before creating a Git worktree", () => {
    const prepared = prepare({
      workspace: { mode: "worktree", baseBranch: null },
    });
    expect(prepared).toMatchObject({
      ok: false,
      reason: "missing_worktree_base",
    });
    const unknownRepo = prepare({
      workspace: { mode: "worktree", baseBranch: null },
      isGitRepo: undefined,
    });
    expect(unknownRepo.ok).toBe(false);
  });

  it("uses plainProjectBaseBranch for a plain folder with tracked Git repositories", () => {
    const prepared = prepare({
      workspace: { mode: "worktree", baseBranch: "develop" },
      isGitRepo: false,
    });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.startTurnInput.bootstrap?.prepareWorktree).toMatchObject({
      projectCwd: "/workspace/project",
      plainProjectBaseBranch: "develop",
    });
  });

  it("continues an existing thread without a bootstrap", () => {
    const prepared = prepare({
      threadMode: "existing",
      workspace: { mode: "local" },
      threadWorktreePath: "/workspace/wt",
      threadBranch: "feature",
      existingMessageCount: 3,
    });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.startTurnInput.bootstrap).toBeUndefined();
    expect(prepared.startTurnInput.threadId).toBe(threadId);
    expect(prepared.startTurnInput.resendAfterSocketLoss).toBe(false);
    expect(prepared.startTurnInput.dispatchMode).toBe("auto");
  });

  it("resolves the dispatch intent from the explicit choice, card intent, then research", () => {
    const explicit = prepare({
      card: { ...card, intent: null },
      intent: "plan",
    });
    expect(explicit.ok).toBe(true);
    if (!explicit.ok) return;
    expect(explicit.pending.intent).toBe("plan");
    expect(explicit.attempt.intent).toBe("plan");

    const fromCard = prepare({ card: { ...card, intent: "implement" } });
    expect(fromCard.ok).toBe(true);
    if (!fromCard.ok) return;
    expect(fromCard.pending.intent).toBe("implement");

    const fallback = prepare({ card: { ...card, intent: null } });
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.pending.intent).toBe("research");
    expect(fallback.attempt.intent).toBe("research");
  });
});

describe("Fatiao receipt helpers", () => {
  const run1 = {
    id: RunId.make("run-1"),
    userMessageId: messageId,
    ordinal: 1,
    status: "completed",
  } as unknown as OrchestrationV2Run;
  const run2 = {
    id: RunId.make("run-2"),
    userMessageId: MessageId.make("message-2"),
    ordinal: 2,
    status: "running",
  } as unknown as OrchestrationV2Run;

  it("matches runs by user message id and finds later runs", () => {
    expect(findRunByUserMessageId([run1, run2], messageId)).toBe(run1);
    expect(findRunForAttempt([run1, run2], { runId: null, messageId })).toBe(run1);
    expect(findRunForAttempt([run1, run2], { runId: RunId.make("run-2"), messageId })).toBe(run2);
    expect(hasLaterRuns([run1, run2], run1)).toBe(true);
    expect(hasLaterRuns([run1], run1)).toBe(false);
    expect(activeRuns([run1, run2]).map((run) => run.id)).toEqual([run2.id]);
  });

  it("reads launch and dispatch receipts", () => {
    const projection = {
      runs: [run1],
    } as unknown as OrchestrationV2ThreadProjection;
    const launchReceipt = readStartTurnReceipt({
      threadId,
      projection,
      resumed: false,
      sequence: 5,
    });
    expect(launchReceipt).toMatchObject({
      kind: "launch",
      threadId,
      sequence: 5,
    });
    expect(readStartTurnReceipt({ sequence: 7 })).toEqual({ kind: "dispatch", sequence: 7 });
  });

  it("reads delivery text only from the bound run and maps a missing runId by user message", () => {
    const messages = [
      {
        id: MessageId.make("user-1"),
        runId: RunId.make("run-1"),
        role: "user",
        text: "第一轮",
      },
      {
        id: MessageId.make("assistant-1"),
        runId: RunId.make("run-1"),
        role: "assistant",
        text: "第一轮交付",
      },
      {
        id: MessageId.make("assistant-2"),
        runId: RunId.make("run-2"),
        role: "assistant",
        text: "后续对话交付",
      },
    ] as unknown as Parameters<typeof findBoundAssistantText>[0];
    expect(
      findBoundAssistantText(messages, {
        messageId: MessageId.make("user-1"),
        runId: null,
      }),
    ).toBe("第一轮交付");
    expect(
      findBoundAssistantText(messages, {
        messageId: MessageId.make("user-1"),
        runId: RunId.make("run-1"),
      }),
    ).toBe("第一轮交付");
  });

  it("classifies unknown dispatch outcomes without allowing blind resend", () => {
    const dispatchFailure = (cause?: Error) =>
      AsyncResult.failure(
        Cause.fail(
          new OrchestrationV2DispatchCommandError({
            commandId,
            commandType: "message.dispatch",
            message: "failed",
            ...(cause === undefined ? {} : { cause }),
          }),
        ),
      );
    expect(classifyDispatchFailure(dispatchFailure())).toBe("unknown");
    expect(classifyDispatchFailure(dispatchFailure(new Error("validation")))).toBe("explicit");

    const unavailable = AsyncResult.failure(
      Cause.fail(
        new EnvironmentRpcUnavailableError({
          environmentId,
          message: "socket lost",
          outcomeUnknown: true,
        }),
      ),
    );
    expect(classifyDispatchFailure(unavailable)).toBe("unknown");

    const threadTaken = AsyncResult.failure(
      Cause.fail(
        new OrchestrationV2ThreadLaunchError({
          commandId,
          projectId,
          message: "Failed to launch thread",
          threadIdTaken: true,
        }),
      ),
    );
    expect(classifyDispatchFailure(threadTaken)).toBe("explicit");

    const genericLaunchFailure = AsyncResult.failure(
      Cause.fail(
        new OrchestrationV2ThreadLaunchError({
          commandId,
          projectId,
          message: "Failed to launch thread",
        }),
      ),
    );
    expect(classifyDispatchFailure(genericLaunchFailure)).toBe("unknown");
  });
});
