import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import {
  backgroundWorkHoldsCompletion,
  backgroundWorkNeedsUserAction,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { FatiaoCard } from "@t3tools/shared/fatiaoStorage";

export type FatiaoComputedGroup =
  | "idea"
  | "ready"
  | "working"
  | "action"
  | "review"
  | "abnormal"
  | "done";

export type FatiaoStatusHint =
  | "offline"
  | "syncing"
  | "missing_thread"
  | "later_conversation"
  | "reconcile"
  | "reconcile_round"
  | "pending_draft"
  | null;

export interface FatiaoCardStatusContext {
  readonly environmentConnected: boolean;
  readonly shellLive: boolean;
  readonly shell: EnvironmentThreadShell | null;
  readonly isWorking: (shell: EnvironmentThreadShell) => boolean;
  readonly cachedGroup: FatiaoComputedGroup | null;
  readonly threadConfirmedMissing: boolean;
}

export interface FatiaoCardStatus {
  readonly group: FatiaoComputedGroup;
  readonly hint: FatiaoStatusHint;
  readonly canAccept: boolean;
  readonly canReturn: boolean;
  readonly canDispatch: boolean;
  readonly canReopen: boolean;
  readonly hasLaterConversation: boolean;
}

const FAILED_RUN_STATUSES = new Set(["failed", "interrupted", "cancelled", "rolled_back"]);

const ACTIVE_RUN_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"]);

const REQUEST_CLOCK_SKEW_MS = 5_000;

export function isFatiaoMineGroup(group: FatiaoComputedGroup): boolean {
  return group === "action" || group === "review" || group === "abnormal";
}

export type FatiaoBoardLane = "idea" | "ready" | "working" | "mine";

export function boardLaneOfGroup(group: FatiaoComputedGroup): FatiaoBoardLane | null {
  switch (group) {
    case "idea":
    case "ready":
    case "working":
      return group;
    case "action":
    case "review":
    case "abnormal":
      return "mine";
    case "done":
      return null;
  }
}

function noActions(
  overrides: Partial<FatiaoCardStatus> & Pick<FatiaoCardStatus, "group">,
): FatiaoCardStatus {
  return {
    hint: null,
    canAccept: false,
    canReturn: false,
    canDispatch: false,
    canReopen: false,
    hasLaterConversation: false,
    ...overrides,
  };
}

function fallbackKept(ctx: FatiaoCardStatusContext, hint: FatiaoStatusHint): FatiaoCardStatus {
  const group = ctx.cachedGroup ?? "working";
  return noActions({ group, hint });
}

export function computeFatiaoCardStatus(
  card: FatiaoCard,
  ctx: FatiaoCardStatusContext,
): FatiaoCardStatus {
  if (card.decision !== null) {
    return noActions({ group: "done", canReopen: true });
  }
  if (card.pendingDispatch !== null) {
    return noActions({
      group: "abnormal",
      hint: "reconcile",
      canAccept: false,
      canReturn: false,
      canDispatch: false,
    });
  }
  const attempt = card.activeAttempt;
  if (attempt?.status === "unknown") {
    return noActions({ group: "abnormal", hint: "reconcile" });
  }
  if (
    attempt === null ||
    attempt.status === "rejected" ||
    attempt.status === "verified_not_created"
  ) {
    return noActions({
      group: card.lane,
      hint: card.pendingDraft !== null ? "pending_draft" : null,
      canDispatch: true,
    });
  }

  if (!ctx.environmentConnected) {
    return fallbackKept(ctx, "offline");
  }
  if (!ctx.shellLive && ctx.shell === null) {
    return fallbackKept(ctx, "syncing");
  }
  if (ctx.threadConfirmedMissing) {
    return noActions({ group: "abnormal", hint: "missing_thread" });
  }
  const shell = ctx.shell;
  if (shell === null) {
    return fallbackKept(ctx, "missing_thread");
  }
  if (shell.deletedAt !== null) {
    return noActions({ group: "abnormal", hint: "missing_thread" });
  }

  const latestRun = shell.latestRun;
  const hasLaterConversation =
    attempt.runId !== null && latestRun !== null && latestRun.runId !== attempt.runId;
  const requestKind = resolveThreadRequest(shell);
  const planActionable = shell.hasActionableProposedPlan && !ctx.isWorking(shell);
  if (
    requestKind !== null ||
    shell.source.pendingRuntimeRequest !== null ||
    backgroundWorkNeedsUserAction(shell.pendingBackgroundTasks) ||
    planActionable
  ) {
    return noActions({
      group: "action",
      hint: hasLaterConversation ? "later_conversation" : null,
      hasLaterConversation,
    });
  }

  const holdsBackground = backgroundWorkHoldsCompletion(shell.pendingBackgroundTasks);
  const runningSubagents = (shell.runningSubagentCount ?? 0) > 0;
  if (
    ctx.isWorking(shell) ||
    shell.remoteWorking === true ||
    runningSubagents ||
    holdsBackground ||
    (latestRun !== null && ACTIVE_RUN_STATUSES.has(latestRun.status))
  ) {
    return noActions({
      group: "working",
      hint: hasLaterConversation ? "later_conversation" : null,
      hasLaterConversation,
    });
  }

  const latestFailed =
    (latestRun !== null && FAILED_RUN_STATUSES.has(latestRun.status)) ||
    shell.runtime?.status === "failed" ||
    shell.source.status === "failed";
  if (latestFailed) {
    if (hasLaterConversation && ctx.cachedGroup === "review") {
      return noActions({
        group: "review",
        hint: "later_conversation",
        canAccept: true,
        canReturn: true,
        hasLaterConversation: true,
      });
    }
    return noActions({
      group: "abnormal",
      hint: hasLaterConversation ? "later_conversation" : null,
      canReturn: !hasLaterConversation,
      hasLaterConversation,
    });
  }

  if (hasLaterConversation) {
    if (ctx.cachedGroup === "review") {
      return noActions({
        group: "review",
        hint: "later_conversation",
        canAccept: true,
        canReturn: true,
        hasLaterConversation: true,
      });
    }
    if (ctx.cachedGroup === "abnormal") {
      return noActions({
        group: "abnormal",
        hint: "later_conversation",
        hasLaterConversation: true,
      });
    }
    return noActions({
      group: "abnormal",
      hint: "later_conversation",
      hasLaterConversation: true,
    });
  }

  if (attempt.runId === null) {
    const requestedAt = latestRun?.requestedAt ?? latestRun?.startedAt ?? null;
    const requestedMs = requestedAt === null ? Number.NaN : Date.parse(requestedAt);
    const attemptMs = Date.parse(attempt.createdAt);
    if (
      latestRun === null ||
      !Number.isFinite(requestedMs) ||
      !Number.isFinite(attemptMs) ||
      requestedMs + REQUEST_CLOCK_SKEW_MS < attemptMs
    ) {
      return noActions({ group: "abnormal", hint: "reconcile_round" });
    }
  } else if (latestRun === null || latestRun.runId !== attempt.runId) {
    return noActions({ group: "abnormal", hint: "reconcile_round" });
  }

  if (latestRun?.status === "completed") {
    return noActions({
      group: "review",
      canAccept: true,
      canReturn: true,
    });
  }

  return noActions({
    group: "abnormal",
    canReturn: true,
  });
}
