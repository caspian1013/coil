import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import {
  backgroundWorkHoldsCompletion,
  backgroundWorkNeedsUserAction,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { FatiaoCard } from "@t3tools/shared/fatiaoStorage";

export type FatiaoComputedGroup =
  | "todo"
  | "in_progress"
  | "working"
  | "action"
  | "review"
  | "abnormal"
  | "completed"
  | "cancelled";

export type FatiaoBoardColumn = "todo" | "in_progress" | "mine" | "done";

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
  readonly canCompleteManually: boolean;
  readonly canCancel: boolean;
  readonly canAccept: boolean;
  readonly canAdoptPlan: boolean;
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

export function isFatiaoEndedGroup(group: FatiaoComputedGroup): boolean {
  return group === "completed" || group === "cancelled";
}

export function boardColumnOfGroup(group: FatiaoComputedGroup): FatiaoBoardColumn | null {
  switch (group) {
    case "todo":
      return "todo";
    case "in_progress":
    case "working":
      return "in_progress";
    case "action":
    case "review":
    case "abnormal":
      return "mine";
    case "completed":
      return "done";
    case "cancelled":
      return null;
  }
}

export function localTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isPlannedForTodayOrOverdue(
  card: Pick<FatiaoCard, "plannedDate" | "decision" | "deletedAt">,
  todayIso: string,
): boolean {
  if (card.deletedAt !== null || card.decision !== null) return false;
  const planned = card.plannedDate ?? null;
  if (planned === null) return false;
  return planned <= todayIso;
}

type FatiaoStatusOverrides = Partial<
  Pick<
    FatiaoCardStatus,
    "canDispatch" | "canAccept" | "canAdoptPlan" | "canReturn" | "hasLaterConversation"
  >
>;

export function computeFatiaoCardStatus(
  card: FatiaoCard,
  ctx: FatiaoCardStatusContext,
): FatiaoCardStatus {
  const make = (
    group: FatiaoComputedGroup,
    hint: FatiaoStatusHint = null,
    overrides?: FatiaoStatusOverrides,
  ): FatiaoCardStatus => ({
    group,
    hint,
    canCompleteManually: group === "todo" || group === "in_progress" || group === "review",
    canCancel:
      !isFatiaoEndedGroup(group) &&
      group !== "working" &&
      hint !== "reconcile" &&
      card.pendingDispatch === null,
    canDispatch: false,
    canAccept: false,
    canAdoptPlan: group === "review" && card.activeAttempt !== null && card.intent === "plan",
    canReturn: false,
    canReopen: isFatiaoEndedGroup(group),
    hasLaterConversation: false,
    ...overrides,
  });

  if (card.decision !== null) {
    return make(card.decision.kind === "cancelled" ? "cancelled" : "completed");
  }
  if (card.pendingDispatch !== null) {
    return make("abnormal", "reconcile");
  }
  const attempt = card.activeAttempt;
  if (attempt?.status === "unknown") {
    return make("abnormal", "reconcile");
  }
  if (
    attempt === null ||
    attempt.status === "rejected" ||
    attempt.status === "verified_not_created"
  ) {
    return make(
      (card.progress ?? "todo") === "in_progress" ? "in_progress" : "todo",
      card.pendingDraft !== null ? "pending_draft" : null,
      { canDispatch: card.manualOnly !== true },
    );
  }

  const fallbackKept = (hint: FatiaoStatusHint) => make(ctx.cachedGroup ?? "working", hint);

  if (!ctx.environmentConnected) {
    return fallbackKept("offline");
  }
  if (!ctx.shellLive && ctx.shell === null) {
    return fallbackKept("syncing");
  }
  if (ctx.threadConfirmedMissing) {
    return make("abnormal", "missing_thread");
  }
  const shell = ctx.shell;
  if (shell === null) {
    return fallbackKept("missing_thread");
  }
  if (shell.deletedAt !== null) {
    return make("abnormal", "missing_thread");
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
    return make("action", hasLaterConversation ? "later_conversation" : null, {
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
    return make("working", hasLaterConversation ? "later_conversation" : null, {
      hasLaterConversation,
    });
  }

  const reviewStatus = (later: boolean) =>
    make("review", later ? "later_conversation" : null, {
      canAccept: true,
      canReturn: true,
      hasLaterConversation: later,
    });

  const latestFailed =
    (latestRun !== null && FAILED_RUN_STATUSES.has(latestRun.status)) ||
    shell.runtime?.status === "failed" ||
    shell.source.status === "failed";
  if (latestFailed) {
    if (hasLaterConversation && ctx.cachedGroup === "review") {
      return reviewStatus(true);
    }
    return make("abnormal", hasLaterConversation ? "later_conversation" : null, {
      canReturn: !hasLaterConversation,
      hasLaterConversation,
    });
  }

  if (hasLaterConversation) {
    if (ctx.cachedGroup === "review") {
      return reviewStatus(true);
    }
    return make("abnormal", "later_conversation", { hasLaterConversation: true });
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
      return make("abnormal", "reconcile_round");
    }
  } else if (latestRun === null || latestRun.runId !== attempt.runId) {
    return make("abnormal", "reconcile_round");
  }

  if (latestRun?.status === "completed") {
    return reviewStatus(false);
  }

  return make("abnormal", null, { canReturn: true });
}
