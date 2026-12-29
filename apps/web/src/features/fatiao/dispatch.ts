import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import {
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { StartThreadTurnInput } from "@t3tools/client-runtime/operations";
import type { CommandId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2DispatchCommandResult,
  OrchestrationV2Run,
  OrchestrationV2ThreadLaunchResult,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import type {
  FatiaoAttempt,
  FatiaoCard,
  FatiaoIntent,
  FatiaoPendingDispatch,
  FatiaoResolvedTarget,
  FatiaoThreadMode,
  FatiaoWorkspacePlan,
} from "@t3tools/shared/fatiaoStorage";

import { planComposerTurn } from "../../components/ChatView.logic";

type PlanComposerTurnInput = Parameters<typeof planComposerTurn>[0];

const MISSING_WORKTREE_BASE_MESSAGE =
  "Select a base branch before dispatching in an independent worktree.";

export interface FatiaoDispatchPreparationInput {
  readonly card: Pick<
    FatiaoCard,
    "id" | "title" | "body" | "acceptance" | "intent" | "round" | "createdAt"
  >;
  readonly intent?: FatiaoIntent | undefined;
  readonly target: FatiaoResolvedTarget;
  readonly workspace: FatiaoWorkspacePlan;
  readonly prompt: string;
  readonly threadMode: FatiaoThreadMode;
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly commandId: CommandId;
  readonly attemptId: string;
  readonly now: string;
  readonly projectWorkspaceRoot: string;
  readonly isGitRepo: boolean | undefined;
  readonly threadWorktreePath?: string | null | undefined;
  readonly threadBranch?: string | null | undefined;
  readonly existingMessageCount?: number | undefined;
}

export type FatiaoDispatchPreparation =
  | {
      readonly ok: true;
      readonly pending: FatiaoPendingDispatch;
      readonly attempt: FatiaoAttempt;
      readonly plan: ReturnType<typeof planComposerTurn>;
      readonly startTurnInput: StartThreadTurnInput;
      readonly needsWorktreeApproval: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: "missing_worktree_base";
      readonly message: string;
    };

export function prepareFatiaoDispatch(
  input: FatiaoDispatchPreparationInput,
): FatiaoDispatchPreparation {
  const round = input.card.round + 1;
  const intent: FatiaoIntent = input.intent ?? input.card.intent ?? "research";
  const isNewThread = input.threadMode === "new";
  const sendEnvMode = isNewThread && input.workspace.mode === "worktree" ? "worktree" : "local";
  const baseBranchInput =
    input.workspace.baseBranch?.trim() || input.workspace.plainProjectBaseBranch?.trim() || null;
  const activeThreadBranch = isNewThread && sendEnvMode === "worktree" ? baseBranchInput : null;
  const planInput: PlanComposerTurnInput = {
    messageText: input.prompt,
    sendQueuesBehindSetup: false,
    isServerThread: !isNewThread,
    activeMessageCount: isNewThread ? 0 : Math.max(1, input.existingMessageCount ?? 1),
    sendEnvMode,
    worktreePath: isNewThread ? null : (input.threadWorktreePath ?? null),
    activeThreadBranch: isNewThread ? activeThreadBranch : (input.threadBranch ?? null),
    projectIsGitRepo: input.isGitRepo,
    plainProjectBaseBranch: input.isGitRepo === false ? (baseBranchInput ?? undefined) : undefined,
    isScratchProject: false,
    resumeCompactionTokens: null,
    keepFullHistory: false,
    phase: "ready",
    dispatchMode: "auto",
    freshContext: false,
  };
  const plan = planComposerTurn(planInput);
  if (
    isNewThread &&
    (plan.missingWorktreeBaseBranch ||
      (sendEnvMode === "worktree" && plan.baseBranchForWorktree == null))
  ) {
    return {
      ok: false,
      reason: "missing_worktree_base",
      message: MISSING_WORKTREE_BASE_MESSAGE,
    };
  }

  const pending: FatiaoPendingDispatch = {
    attemptId: input.attemptId,
    commandId: input.commandId,
    threadId: input.threadId,
    messageId: input.messageId,
    threadMode: input.threadMode,
    round,
    target: input.target,
    workspace: input.workspace,
    title: input.card.title,
    prompt: input.prompt,
    acceptance: input.card.acceptance,
    intent,
    createdAt: input.now,
  };
  const attempt: FatiaoAttempt = {
    id: input.attemptId,
    cardId: input.card.id,
    schemaVersion: 1,
    round,
    commandId: input.commandId,
    threadId: input.threadId,
    messageId: input.messageId,
    runId: null,
    environmentId: input.target.environmentId,
    projectId: input.target.projectId,
    threadMode: input.threadMode,
    intent,
    title: input.card.title,
    prompt: input.prompt,
    acceptance: input.card.acceptance,
    target: input.target,
    workspace: input.workspace,
    dispatchStatus: "pending",
    createdAt: input.now,
    updatedAt: input.now,
  };

  if (isNewThread) {
    const prepareWorktree =
      plan.baseBranchForWorktree == null
        ? null
        : input.isGitRepo === false
          ? {
              projectCwd: input.projectWorkspaceRoot,
              ...(plan.baseBranchForWorktree === ""
                ? {}
                : { plainProjectBaseBranch: plan.baseBranchForWorktree }),
              ...(input.workspace.startFromOrigin === true ? { startFromOrigin: true } : {}),
              ...(input.workspace.worktreeRepositories !== undefined
                ? { repositories: input.workspace.worktreeRepositories }
                : {}),
            }
          : {
              projectCwd: input.projectWorkspaceRoot,
              baseBranch: plan.baseBranchForWorktree,
              ...(input.workspace.startFromOrigin === true ? { startFromOrigin: true } : {}),
              ...(input.workspace.worktreeRepositories !== undefined
                ? { repositories: input.workspace.worktreeRepositories }
                : {}),
            };
    const bootstrap: NonNullable<StartThreadTurnInput["bootstrap"]> = {
      createThread: {
        projectId: input.target.projectId,
        title: input.card.title,
        modelSelection: input.target.modelSelection,
        runtimeMode: input.target.runtimeMode,
        interactionMode: input.target.interactionMode,
        branch: sendEnvMode === "local" ? input.workspace.branch?.trim() || null : null,
        worktreePath: null,
        createdAt: input.now,
      },
      ...(prepareWorktree !== null ? { prepareWorktree, runSetupScript: true } : {}),
    };
    return {
      ok: true,
      pending,
      attempt,
      plan,
      needsWorktreeApproval: prepareWorktree !== null,
      startTurnInput: {
        threadId: input.threadId,
        commandId: input.commandId,
        message: {
          messageId: input.messageId,
          role: "user",
          text: input.prompt,
          attachments: [],
        },
        modelSelection: input.target.modelSelection,
        titleSeed: input.card.title,
        runtimeMode: input.target.runtimeMode,
        interactionMode: input.target.interactionMode,
        dispatchMode: "auto",
        bootstrap,
        waitForSession: false,
        resendAfterSocketLoss: false,
      },
    };
  }

  return {
    ok: true,
    pending,
    attempt,
    plan,
    needsWorktreeApproval: false,
    startTurnInput: {
      threadId: input.threadId,
      commandId: input.commandId,
      message: {
        messageId: input.messageId,
        role: "user",
        text: input.prompt,
        attachments: [],
      },
      modelSelection: input.target.modelSelection,
      runtimeMode: input.target.runtimeMode,
      interactionMode: input.target.interactionMode,
      dispatchMode: plan.turnDispatchMode,
      waitForSession: false,
      resendAfterSocketLoss: false,
    },
  };
}

export function findRunByUserMessageId(
  runs: ReadonlyArray<OrchestrationV2Run>,
  messageId: MessageId,
): OrchestrationV2Run | undefined {
  return runs.find((run) => run.userMessageId === messageId);
}

export function findRunById(
  runs: ReadonlyArray<OrchestrationV2Run>,
  runId: RunId,
): OrchestrationV2Run | undefined {
  return runs.find((run) => run.id === runId);
}

export function findRunForAttempt(
  runs: ReadonlyArray<OrchestrationV2Run>,
  attempt: { readonly runId: RunId | null; readonly messageId: MessageId },
): OrchestrationV2Run | undefined {
  return attempt.runId !== null
    ? findRunById(runs, attempt.runId)
    : findRunByUserMessageId(runs, attempt.messageId);
}

export function hasLaterRuns(
  runs: ReadonlyArray<OrchestrationV2Run>,
  boundRun: OrchestrationV2Run,
): boolean {
  return runs.some((run) => run.id !== boundRun.id && run.ordinal > boundRun.ordinal);
}

export function activeRuns(
  runs: ReadonlyArray<OrchestrationV2Run>,
): ReadonlyArray<OrchestrationV2Run> {
  return runs.filter((run) =>
    ["preparing", "queued", "starting", "running", "waiting"].includes(run.status),
  );
}

export function findBoundAssistantText(
  messages: ReadonlyArray<OrchestrationV2ConversationMessage>,
  attempt: { readonly messageId: MessageId; readonly runId: RunId | null },
): string | null {
  const runId =
    attempt.runId ?? messages.find((message) => message.id === attempt.messageId)?.runId ?? null;
  if (runId === null) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.role !== "assistant" || message.runId !== runId) continue;
    const text = message.text.trim();
    if (text.length > 0) return text;
  }
  return null;
}

export type FatiaoStartReceipt =
  | {
      readonly kind: "launch";
      readonly threadId: ThreadId;
      readonly projection: OrchestrationV2ThreadProjection;
      readonly sequence: number | null;
    }
  | { readonly kind: "dispatch"; readonly sequence: number };

export function readStartTurnReceipt(
  result: OrchestrationV2ThreadLaunchResult | OrchestrationV2DispatchCommandResult,
): FatiaoStartReceipt {
  if ("projection" in result) {
    return {
      kind: "launch",
      threadId: result.threadId,
      projection: result.projection,
      sequence: result.sequence ?? null,
    };
  }
  return { kind: "dispatch", sequence: result.sequence };
}

const PRE_COMMIT_ERROR_CODES = new Set([
  "ThreadLaunchBaseRefError",
  "ThreadLaunchBaseRefRequiredError",
  "ThreadManagementProviderInstanceDisabledError",
  "AttachmentClaimError",
  "EnvironmentAuthorizationError",
]);

const PRE_COMMIT_ERROR_PATTERNS = [
  /^Base ref .* does not resolve/i,
  /Base ref is required/i,
  /Project (?:no longer exists|not found)/i,
  /provider instance .*disabled/i,
  /Unknown workspace/i,
];

function errorProperty(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    return (error as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

export function classifyDispatchFailure(
  result: AtomCommandResult<unknown, unknown>,
): "explicit" | "unknown" {
  if (result._tag === "Success") return "explicit";
  if (isAtomCommandOutcomeUnknown(result)) return "unknown";
  const error = squashAtomCommandFailure(result);
  if (errorProperty(error, "threadIdTaken") === true) return "explicit";
  const tag = errorProperty(error, "_tag");
  const name = errorProperty(error, "name");
  const code = typeof tag === "string" ? tag : typeof name === "string" ? name : null;
  if (code !== null && PRE_COMMIT_ERROR_CODES.has(code)) return "explicit";
  const message =
    typeof errorProperty(error, "message") === "string"
      ? (errorProperty(error, "message") as string)
      : error instanceof Error
        ? error.message
        : "";
  if (PRE_COMMIT_ERROR_PATTERNS.some((pattern) => pattern.test(message))) return "explicit";
  if (errorProperty(error, "commandType") === "message.dispatch") return "explicit";
  return "unknown";
}
