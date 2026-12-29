import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  FatiaoAdoptedPlan,
  FatiaoAttempt,
  FatiaoCard,
  FatiaoDecision,
  FatiaoIntent,
} from "@t3tools/shared/fatiaoStorage";
import { useGT, useMessages, T, Var } from "gt-react";
import {
  BotIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FileTextIcon,
  HistoryIcon,
  LockIcon,
  PlayIcon,
  RefreshCwIcon,
  SearchIcon,
  Undo2Icon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Spinner } from "../../../components/ui/spinner";
import { Textarea } from "../../../components/ui/textarea";
import { useClientSettings } from "../../../hooks/useSettings";
import { cn } from "../../../lib/utils";
import { readEnvironment } from "../../../state/environments";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import { findBoundAssistantText, findRunForAttempt } from "../dispatch";
import { readFatiaoThreadProjection } from "../rpc";
import { isFatiaoEndedGroup, type FatiaoCardStatus } from "../status";
import { useFatiaoStore } from "../store";
import {
  coilAgentAssistCta,
  coilIntentLabel,
  coilManualOnlyNotice,
  coilReviewAcceptBubble,
  coilReviewReturnBubble,
  resolveCoilCompanion,
} from "../themes/copy";
import { CoilAnimatedSticker } from "../themes/CoilAnimatedSticker";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { useCoilThemeStore } from "../themes/themeStore";
import { useLocalTodayIso } from "../useLocalToday";

const PROJECTION_ENV_OFFLINE = "原线程所在机器未连接";

interface ProjectionState {
  readonly key: string | null;
  readonly projection: OrchestrationV2ThreadProjection | null;
  readonly error: string | null;
}

function cardThreadBinding(card: FatiaoCard): {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
} | null {
  if (card.threadBinding !== null) {
    return {
      environmentId: card.threadBinding.environmentId,
      threadId: card.threadBinding.threadId,
    };
  }
  if (card.activeAttempt !== null) {
    return {
      environmentId: card.activeAttempt.environmentId,
      threadId: card.activeAttempt.threadId,
    };
  }
  if (card.pendingDispatch !== null) {
    return {
      environmentId: card.pendingDispatch.target.environmentId,
      threadId: card.pendingDispatch.threadId,
    };
  }
  if (card.pendingDraft !== null) {
    return {
      environmentId: card.pendingDraft.environmentId,
      threadId: card.pendingDraft.threadId,
    };
  }
  return null;
}

async function loadProjectionForBinding(
  environmentId: EnvironmentId,
  threadId: ThreadId,
): Promise<{
  readonly projection: OrchestrationV2ThreadProjection | null;
  readonly error: string | null;
}> {
  const environment = readEnvironment(environmentId);
  if (environment === null || environment.connection.phase !== "connected") {
    return { projection: null, error: PROJECTION_ENV_OFFLINE };
  }
  const result = await readFatiaoThreadProjection(environmentId, threadId);
  if (result.status === "ok") {
    return { projection: result.value, error: null };
  }
  return { projection: null, error: result.message };
}

function intentText(intent: FatiaoIntent | null) {
  if (intent === null) return <T>未指定</T>;
  if (intent === "research") return <T>先调研</T>;
  if (intent === "plan") return <T>出方案</T>;
  return <T>直接做</T>;
}

function attemptStatusText(status: FatiaoAttempt["dispatchStatus"]) {
  switch (status) {
    case "pending":
      return <T>待核对</T>;
    case "sent":
      return <T>已发送</T>;
    case "unknown":
      return <T>结果未知</T>;
    case "rejected":
      return <T>已被拒绝</T>;
    case "verified_not_created":
      return <T>确认未创建</T>;
  }
}

function decisionKindText(decision: FatiaoDecision) {
  switch (decision.kind) {
    case "accepted":
      return <T>验收</T>;
    case "completed":
      return <T>完成</T>;
    case "cancelled":
      return <T>取消</T>;
    case "plan_adopted":
      return <T>采纳方案</T>;
    case "returned":
      return <T>退回补充</T>;
    case "reopened":
      return <T>重新打开</T>;
  }
}

function decisionDetail(decision: FatiaoDecision): string | null {
  switch (decision.kind) {
    case "accepted":
      return decision.scope || decision.delivery || null;
    case "completed":
      return decision.note ?? null;
    case "cancelled":
      return decision.reason ?? null;
    case "plan_adopted":
      return decision.summary;
    case "returned":
      return decision.note;
    case "reopened":
      return null;
  }
}

export interface FatiaoDispatchOptions {
  readonly initialIntent?: FatiaoIntent;
  readonly adoptedPlan?: FatiaoAdoptedPlan | null;
}

export interface FatiaoAgentPanelProps {
  readonly cardId: string;
  readonly card: FatiaoCard;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly onOpenDispatch: (cardId: string, options?: FatiaoDispatchOptions) => void;
  readonly onOpenThread: (environmentId: EnvironmentId, threadId: string) => void;
  readonly onOpenDraft: (draftId: string) => void;
}

export function FatiaoAgentPanel(props: FatiaoAgentPanelProps) {
  const gt = useGT();
  const m = useMessages();
  const todayIso = useLocalTodayIso();
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const triggerCoilBubble = useCoilThemeStore((state) => state.triggerBubble);
  const triggerCoilReaction = useCoilThemeStore((state) => state.triggerReactionBubble);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;
  const { card, cardId, status, shell, onOpenDispatch, onOpenThread, onOpenDraft } = props;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const attemptsState = useFatiaoStore((state) => state.attempts[cardId]);
  const draft = useFatiaoStore((state) => state.drafts[cardId]);
  const loadAttempts = useFatiaoStore((state) => state.loadAttempts);
  const verifyCardThread = useFatiaoStore((state) => state.verifyCardThread);
  const reconcilePendingDispatch = useFatiaoStore((state) => state.reconcilePendingDispatch);
  const reconcilePendingDraft = useFatiaoStore((state) => state.reconcilePendingDraft);
  const acceptCard = useFatiaoStore((state) => state.acceptCard);
  const returnCard = useFatiaoStore((state) => state.returnCard);
  const adoptPlan = useFatiaoStore((state) => state.adoptPlan);
  const switchToManualFromReview = useFatiaoStore((state) => state.switchToManualFromReview);
  const setCardManualOnly = useFatiaoStore((state) => state.setCardManualOnly);
  const completeCardManually = useFatiaoStore((state) => state.completeCardManually);
  const setReturnNoteDraft = useFatiaoStore((state) => state.setReturnNoteDraft);
  const clearReturnNoteDraft = useFatiaoStore((state) => state.clearReturnNoteDraft);
  const setAcceptanceScopeDraft = useFatiaoStore((state) => state.setAcceptanceScopeDraft);
  const clearAcceptanceScopeDraft = useFatiaoStore((state) => state.clearAcceptanceScopeDraft);

  const binding = cardThreadBinding(card);
  const bindingEnvironmentId = binding?.environmentId ?? null;
  const bindingThreadId = binding?.threadId ?? null;
  const [projectionState, setProjectionState] = useState<ProjectionState>({
    key: null,
    projection: null,
    error: null,
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [checkedAcceptance, setCheckedAcceptance] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    readonly action: "accept" | "return";
    readonly laterRuns: number;
  } | null>(null);
  const [adoptSummaryOverride, setAdoptSummaryOverride] = useState<string | null>(null);

  const projectionKey =
    bindingEnvironmentId !== null && bindingThreadId !== null
      ? `${bindingEnvironmentId}\u0000${bindingThreadId}`
      : null;
  const projectionMatches = projectionState.key === projectionKey;
  const projection = projectionMatches ? projectionState.projection : null;
  const projectionError = projectionMatches ? projectionState.error : null;
  const projectionLoading = projectionKey !== null && !projectionMatches;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the one-off attempt history when the panel opens or the attempt changes
  useEffect(() => {
    void loadAttempts(cardId);
  }, [cardId, loadAttempts]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the thread projection on demand when the bound thread changes
  useEffect(() => {
    if (bindingEnvironmentId === null || bindingThreadId === null) return;
    let cancelled = false;
    void loadProjectionForBinding(bindingEnvironmentId, bindingThreadId).then((result) => {
      if (cancelled) return;
      setProjectionState({
        key: `${bindingEnvironmentId}\u0000${bindingThreadId}`,
        projection: result.projection,
        error: result.error,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [bindingEnvironmentId, bindingThreadId]);

  const refreshProjection = () => {
    if (bindingEnvironmentId === null || bindingThreadId === null) return;
    void loadProjectionForBinding(bindingEnvironmentId, bindingThreadId).then((result) => {
      setProjectionState({
        key: `${bindingEnvironmentId}\u0000${bindingThreadId}`,
        projection: result.projection,
        error: result.error,
      });
    });
  };

  const attempts = attemptsState?.records ?? [];
  const boundRun =
    projection !== null && card.activeAttempt !== null
      ? findRunForAttempt(projection.runs, card.activeAttempt)
      : undefined;
  const boundAssistantText =
    projection !== null && card.activeAttempt !== null
      ? findBoundAssistantText(projection.messages, card.activeAttempt)
      : null;
  const deliveryText =
    boundAssistantText ||
    (projection === null && shell?.source.latestVisibleMessage?.role === "assistant"
      ? shell.source.latestVisibleMessage.text.trim()
      : "") ||
    card.body ||
    card.acceptance;
  const pendingRequests =
    projection?.runtimeRequests.filter((request) => request.status === "pending") ?? [];
  const returnNote = draft?.returnNote ?? "";
  const acceptanceScope = draft?.acceptanceScope ?? card.acceptance;
  const adoptSummary = adoptSummaryOverride ?? deliveryText;
  const isEnded = isFatiaoEndedGroup(status.group);
  const hasHistory = card.decisions.length > 0 || card.round > 0 || attempts.length > 0;
  const threadEnvironmentId =
    card.activeAttempt?.environmentId ??
    card.threadBinding?.environmentId ??
    card.pendingDispatch?.target.environmentId ??
    card.pendingDraft?.environmentId ??
    null;
  const threadId =
    card.activeAttempt?.threadId ??
    card.threadBinding?.threadId ??
    card.pendingDispatch?.threadId ??
    card.pendingDraft?.threadId ??
    null;

  const runLabel = (() => {
    if (status.group !== "working") return "";
    const runStatus = shell?.latestRun?.status ?? shell?.runtime?.status;
    if (runStatus === "queued") return gt`排队中`;
    if (runStatus === "preparing") return gt`准备中`;
    if (runStatus === "starting") return gt`启动中`;
    if (runStatus === "running") return gt`运行中`;
    if (runStatus === "waiting") return gt`等待中`;
    return gt`进行中`;
  })();

  const completeManually = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void completeCardManually(cardId).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message ?? gt`操作失败`);
        return;
      }
      useCoilThemeStore.getState().recordOrangeEarned(todayIso);
      useCoilThemeStore.getState().triggerBubble("completed");
      setFeedback(gt`已完成`);
    });
  };

  const switchManual = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void switchToManualFromReview(cardId).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message ?? gt`操作失败`);
        return;
      }
      setFeedback(gt`已改为自己处理，完成后点勾即可。`);
    });
  };

  const unlockManualOnly = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void setCardManualOnly(cardId, false).then((result) => {
      setBusy(false);
      if (!result.ok) setFeedback(result.message ?? gt`操作失败`);
    });
  };

  const adopt = () => {
    if (busy) return;
    const summary = adoptSummary.trim();
    if (summary.length === 0) {
      setFeedback(gt`请先填写方案摘要。`);
      return;
    }
    setBusy(true);
    setFeedback(null);
    void adoptPlan(cardId, { summary }).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message ?? gt`操作失败`);
        return;
      }
      setFeedback(gt`已采纳方案`);
    });
  };

  const runAccept = (allowLater: boolean) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void acceptCard({
      cardId,
      scope: acceptanceScope.trim() || card.acceptance,
      delivery: deliveryText,
      allowLaterConversation: allowLater,
    }).then((result) => {
      setBusy(false);
      if (result.ok) {
        setPendingConfirmation(null);
        setCheckedAcceptance(false);
        clearAcceptanceScopeDraft(cardId);
        useCoilThemeStore.getState().recordOrangeEarned(todayIso, 2);
        if (coilActive) {
          const text = coilReviewAcceptBubble(coilSettings, m);
          if (text !== null) {
            triggerCoilReaction({
              text,
              stickerId: coilSettings.roleId === "lumei" ? "tangerine-win" : "couple-lift",
            });
          }
        } else {
          triggerCoilBubble("completed");
        }
        setFeedback(gt`已验收完成`);
        return;
      }
      if (result.needsConfirmation === true) {
        setPendingConfirmation({ action: "accept", laterRuns: result.laterRuns ?? 0 });
        return;
      }
      setFeedback(result.message);
    });
  };

  const runReturn = (allowLater: boolean) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void returnCard({
      cardId,
      note: returnNote,
      allowLaterConversation: allowLater,
    }).then((result) => {
      setBusy(false);
      if (result.ok) {
        setPendingConfirmation(null);
        clearReturnNoteDraft(cardId);
        if (coilActive) {
          const text = coilReviewReturnBubble(coilSettings, m);
          if (text !== null) {
            triggerCoilReaction({
              text,
              stickerId: coilSettings.roleId === "lumei" ? "know-wrong" : "tears-eyes",
            });
          }
        } else {
          triggerCoilBubble("returned");
        }
        setFeedback(gt`已发回原线程`);
        return;
      }
      if (result.needsConfirmation === true) {
        setPendingConfirmation({ action: "return", laterRuns: result.laterRuns ?? 0 });
        return;
      }
      setFeedback(result.message);
      if (result.outcomeUnknown === true) setPendingConfirmation(null);
    });
  };

  const verifyThread = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void verifyCardThread(cardId).then((result) => {
      setBusy(false);
      setFeedback(result.message ?? null);
      if (result.ok) {
        refreshProjection();
        void loadAttempts(cardId);
      }
    });
  };

  const reconcileDispatch = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void reconcilePendingDispatch(cardId).then((result) => {
      setBusy(false);
      setFeedback(result.message ?? (result.status === "linked" ? gt`已核对并关联本轮` : null));
      if (result.ok && result.status === "linked") refreshProjection();
    });
  };

  const reconcileDraft = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void reconcilePendingDraft(cardId).then((result) => {
      setBusy(false);
      setFeedback(result.message ?? (result.status === "linked" ? gt`已关联真实发送` : null));
      if (result.ok && result.status === "linked") refreshProjection();
    });
  };

  const timelineItems: ReadonlyArray<
    | {
        readonly id: string;
        readonly at: string;
        readonly kind: "attempt";
        readonly attempt: FatiaoAttempt;
      }
    | {
        readonly id: string;
        readonly at: string;
        readonly kind: "decision";
        readonly decision: FatiaoDecision;
      }
  > = [
    ...attempts.map((record) => ({
      id: `attempt:${record.attempt.id}`,
      at: record.attempt.createdAt,
      kind: "attempt" as const,
      attempt: record.attempt,
    })),
    ...card.decisions.map((decision, index) => ({
      id: `decision:${decision.kind}:${decision.at}:${index}`,
      at: decision.at,
      kind: "decision" as const,
      decision,
    })),
  ].sort((left, right) => right.at.localeCompare(left.at));

  const adoptedPlan = card.adoptedPlan ?? null;
  const adoptedThreadEnvironmentId =
    card.threadBinding?.environmentId ??
    card.activeAttempt?.environmentId ??
    card.target?.environmentId ??
    null;
  const canSwitchManualFromAbnormal =
    card.pendingDispatch === null &&
    card.activeAttempt?.status !== "unknown" &&
    card.activeAttempt?.status !== "pending" &&
    status.hint !== "reconcile" &&
    status.hint !== "reconcile_round" &&
    status.group !== "working" &&
    status.group !== "action";
  const showAssistBar =
    !isEnded &&
    card.manualOnly !== true &&
    card.pendingDispatch === null &&
    card.pendingDraft === null &&
    card.activeAttempt === null &&
    adoptedPlan === null;
  const showActiveAttempt = card.activeAttempt !== null && card.pendingDispatch === null;

  return (
    <section className="flex flex-col gap-3 border-t border-border/60 pt-4">
      {feedback !== null ? (
        <Alert variant="info" size="compact">
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      ) : null}

      {card.manualOnly === true ? (
        <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          {coilActive ? (
            <CoilCompanionAvatar
              character={coilCompanion.companionCharacter}
              slot="secret"
              size={28}
              label={gt`戳一下搭档`}
              onClick={() => triggerCoilBubble("poke")}
            />
          ) : (
            <LockIcon aria-hidden className="size-3.5 shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            {coilActive ? (
              coilManualOnlyNotice(coilSettings, m)
            ) : (
              <T>已设为「仅自己处理」，不会发送给 Agent</T>
            )}
          </span>
          {!isEnded ? (
            <Button
              type="button"
              size="compact"
              variant="ghost-muted"
              disabled={busy}
              onClick={unlockManualOnly}
            >
              <T>解除</T>
            </Button>
          ) : null}
        </div>
      ) : null}

      {showAssistBar ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-muted/20 p-3">
          <div className="flex items-center gap-1.5">
            {coilActive ? (
              <CoilCompanionAvatar
                character={coilCompanion.companionCharacter}
                slot="idle"
                size={28}
                label={gt`戳一下搭档`}
                onClick={() => triggerCoilBubble("poke")}
              />
            ) : (
              <BotIcon aria-hidden className="size-3.5 text-primary" />
            )}
            <span className="text-xs font-medium text-foreground">
              {coilActive ? (
                coilAgentAssistCta(coilSettings, m)
              ) : hasHistory ? (
                <T>请 Agent 再帮一次</T>
              ) : (
                <T>请 Agent 帮忙</T>
              )}
            </span>
          </div>
          <span className="flex-1" />
          <Button
            type="button"
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenDispatch(card.id, { initialIntent: "research" })}
          >
            <SearchIcon aria-hidden />
            {coilActive ? coilIntentLabel(coilSettings, "research", m) : <T>先调研</T>}
          </Button>
          <Button
            type="button"
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenDispatch(card.id, { initialIntent: "plan" })}
          >
            <FileTextIcon aria-hidden />
            {coilActive ? coilIntentLabel(coilSettings, "plan", m) : <T>出方案</T>}
          </Button>
          <Button
            type="button"
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenDispatch(card.id, { initialIntent: "implement" })}
          >
            <PlayIcon aria-hidden />
            {coilActive ? coilIntentLabel(coilSettings, "implement", m) : <T>直接做</T>}
          </Button>
        </div>
      ) : null}

      {adoptedPlan !== null ? (
        <section className="flex flex-col gap-3 rounded-xl border border-success/25 bg-success/5 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2Icon aria-hidden className="size-4 text-success-foreground" />
            <h3 className="text-xs font-semibold text-success-foreground">
              <T>已采纳方案</T>
            </h3>
            <span className="text-2xs text-muted-foreground">
              <T>
                第 <Var>{adoptedPlan.round}</Var> 轮
              </T>
            </span>
            <span className="flex-1" />
            <span className="text-2xs tabular-nums text-muted-foreground">
              {formatShortTimestamp(adoptedPlan.at, timestampFormat)}
            </span>
          </div>
          <p
            className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground"
            dir={textDirection(adoptedPlan.summary) ?? "auto"}
          >
            {adoptedPlan.summary}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {adoptedPlan.threadId !== null && adoptedThreadEnvironmentId !== null ? (
              <Button
                type="button"
                size="compact"
                variant="ghost-muted"
                onClick={() => onOpenThread(adoptedThreadEnvironmentId, adoptedPlan.threadId!)}
              >
                <ExternalLinkIcon aria-hidden />
                <T>打开方案原线程</T>
              </Button>
            ) : null}
            {!isEnded ? (
              <>
                <Button
                  type="button"
                  size="compact"
                  disabled={busy}
                  onClick={() =>
                    onOpenDispatch(card.id, {
                      initialIntent: "implement",
                      adoptedPlan,
                    })
                  }
                >
                  <PlayIcon aria-hidden />
                  <T>按此方案实施</T>
                </Button>
                <Button
                  type="button"
                  size="compact"
                  variant="outline"
                  disabled={busy}
                  onClick={completeManually}
                >
                  <CheckCircle2Icon aria-hidden />
                  <T>以此完成</T>
                </Button>
                <Button
                  type="button"
                  size="compact"
                  variant="ghost-muted"
                  disabled={busy}
                  onClick={switchManual}
                >
                  <T>继续自己做</T>
                </Button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {card.pendingDraft !== null ? (
        <Alert variant="info" size="compact">
          <AlertTitle>
            <T>已预填 T3 草稿（待发送）</T>
          </AlertTitle>
          <AlertDescription>
            <span
              className="block whitespace-pre-wrap break-words"
              dir={textDirection(card.pendingDraft.prompt) ?? "auto"}
            >
              {card.pendingDraft.prompt}
            </span>
            <span className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                size="compact"
                onClick={() => onOpenDraft(card.pendingDraft!.draftId)}
              >
                <T>打开草稿</T>
              </Button>
              <Button
                type="button"
                size="compact"
                variant="outline"
                disabled={busy}
                onClick={reconcileDraft}
              >
                <T>核对是否已发送</T>
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {card.pendingDispatch !== null ? (
        <Alert variant="warning" size="compact">
          <AlertTitle>
            <T>核对派发</T>
          </AlertTitle>
          <AlertDescription>
            <span className="block text-2xs text-muted-foreground">
              <T>
                命令 <Var>{card.pendingDispatch.commandId}</Var> · 线程{" "}
                <Var>{card.pendingDispatch.threadId}</Var>
              </T>
            </span>
            <span
              className="mt-1 block whitespace-pre-wrap break-words"
              dir={textDirection(card.pendingDispatch.prompt) ?? "auto"}
            >
              {card.pendingDispatch.prompt}
            </span>
            <span className="mt-2 flex flex-wrap gap-2">
              <Button type="button" size="compact" disabled={busy} onClick={reconcileDispatch}>
                <T>核对派发</T>
              </Button>
              <Button
                type="button"
                size="compact"
                variant="outline"
                onClick={() =>
                  onOpenThread(
                    card.pendingDispatch!.target.environmentId,
                    card.pendingDispatch!.threadId,
                  )
                }
              >
                <ExternalLinkIcon aria-hidden />
                <T>去 T3 查看原线程</T>
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {showActiveAttempt && card.activeAttempt !== null ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border/60 bg-card p-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold">
              <T>
                第 <Var>{card.activeAttempt.round}</Var> 轮
              </T>
            </span>
            <span className="text-muted-foreground">
              {card.activeAttempt.runId ? (
                <span dir="ltr">run {card.activeAttempt.runId}</span>
              ) : card.activeAttempt.needsReceiptBackfill ? (
                <T>回执待回填</T>
              ) : (
                <T>run 未回填</T>
              )}
            </span>
            <span className="flex-1" />
            <Button
              type="button"
              size="compact"
              variant="outline"
              disabled={busy}
              onClick={verifyThread}
            >
              <RefreshCwIcon aria-hidden />
              <T>核对轮次</T>
            </Button>
          </div>
          <div className="grid gap-1 break-all font-mono text-2xs text-muted-foreground">
            <span>
              <T>线程</T> <code dir="ltr">{card.activeAttempt.threadId}</code>
            </span>
            <span>
              <T>消息</T> <code dir="ltr">{card.activeAttempt.messageId}</code>
            </span>
            <span>
              <T>命令</T> <code dir="ltr">{card.activeAttempt.commandId}</code>
            </span>
          </div>

          {projectionLoading ? (
            <p className="flex items-center gap-1.5 text-2xs text-muted-foreground">
              <Spinner size="xs" />
              <T>正在读取原线程…</T>
            </p>
          ) : null}
          {projectionError !== null ? (
            <p className="text-2xs text-muted-foreground">{projectionError}</p>
          ) : null}

          {status.group === "working" ? (
            <div className="flex flex-col gap-2 rounded-lg bg-muted/25 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-primary">
                <Spinner size="sm" />
                <span className="font-medium">{runLabel}</span>
                {shell?.runningSubagentCount ? (
                  <span className="text-muted-foreground">
                    <T>
                      子任务 <Var>{shell.runningSubagentCount}</Var>
                    </T>
                  </span>
                ) : null}
                {shell?.blockedOnThreadWait ? (
                  <span className="text-muted-foreground">
                    <T>等待子任务</T>
                  </span>
                ) : null}
              </div>
              {deliveryText ? (
                <p
                  className="line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground"
                  dir={textDirection(deliveryText) ?? "auto"}
                >
                  {deliveryText}
                </p>
              ) : null}
              {shell?.pendingBackgroundTasks.length ? (
                <p className="text-muted-foreground">
                  <T>
                    后台任务 <Var>{shell.pendingBackgroundTasks.length}</Var> 个待收束
                  </T>
                </p>
              ) : null}
              <p className="text-2xs text-muted-foreground">
                <T>如需取消，请先在 T3 线程中停止本轮，再决定保留待办或取消。</T>
              </p>
              {threadEnvironmentId !== null && threadId !== null ? (
                <div>
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    onClick={() => onOpenThread(threadEnvironmentId, threadId)}
                  >
                    <ExternalLinkIcon aria-hidden />
                    <T>在 T3 查看进度</T>
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {status.group === "action" ? (
            <Alert variant="warning" size="compact">
              <AlertTitle>
                <T>需要你处理</T>
              </AlertTitle>
              <AlertDescription>
                <span
                  className="block whitespace-pre-wrap break-words"
                  dir={
                    textDirection(shell?.source.latestVisibleMessage?.text?.trim() ?? "") ?? "auto"
                  }
                >
                  {shell?.source.latestVisibleMessage?.text?.trim() || deliveryText || (
                    <T>原线程等待你的决定或审批。</T>
                  )}
                </span>
                {pendingRequests.length > 0 ? (
                  <span className="mt-1 block text-2xs">
                    <T>
                      待决请求：<Var>{pendingRequests.length}</Var>
                    </T>
                  </span>
                ) : null}
                {threadEnvironmentId !== null && threadId !== null ? (
                  <span className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="compact"
                      onClick={() => onOpenThread(threadEnvironmentId, threadId)}
                    >
                      <ExternalLinkIcon aria-hidden />
                      <T>去 T3 线程处理</T>
                    </Button>
                  </span>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {status.group === "review" ? (
            <div className="flex flex-col gap-3">
              {coilActive ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-card px-2.5 py-2">
                  <CoilAnimatedSticker
                    stickerId={coilSettings.roleId === "lumei" ? "bouquet-grin" : "lumei-cheer"}
                    size={48}
                    burstKey={1}
                    playOnHover
                    rounded="xl"
                  />
                  <span className="min-w-0 text-xs font-medium text-foreground">
                    {coilSettings.roleId === "lumei" ? (
                      <T>作业交上来啦，快来看看合不合心意～</T>
                    ) : (
                      <T>快验收一下，夸夸有奖励哦～</T>
                    )}
                  </span>
                </div>
              ) : null}
              {status.hasLaterConversation ? (
                <p className="rounded-lg bg-warning-surface px-2.5 py-2 text-2xs text-warning-foreground">
                  <T>原线程在本轮之后有新对话，验收或退回前需要再次确认。</T>
                </p>
              ) : null}
              <div className="rounded-lg bg-muted/30 p-3 text-xs">
                <div className="mb-1 font-medium">
                  <T>本轮目标</T>
                </div>
                <p className="whitespace-pre-wrap break-words text-muted-foreground">
                  {card.acceptance || card.title}
                </p>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 text-xs">
                <div className="mb-1 font-medium">
                  <T>本轮交付</T>
                </div>
                <p
                  className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-muted-foreground"
                  dir={textDirection(deliveryText) ?? "auto"}
                >
                  {deliveryText}
                </p>
                {boundRun ? (
                  <p className="mt-1 text-2xs text-muted-foreground">
                    <T>
                      运行 <Var>{boundRun.id}</Var>，状态 <Var>{boundRun.status}</Var>
                    </T>
                  </p>
                ) : null}
              </div>
              {threadEnvironmentId !== null && threadId !== null ? (
                <div>
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    onClick={() => onOpenThread(threadEnvironmentId, threadId)}
                  >
                    <ExternalLinkIcon aria-hidden />
                    <T>打开本轮原始输出</T>
                  </Button>
                </div>
              ) : null}

              {card.intent === "plan" ? (
                <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
                  <label className="grid gap-1.5 text-xs font-medium">
                    <T>方案摘要</T>
                    <Textarea
                      size="sm"
                      rows={4}
                      value={adoptSummary}
                      placeholder={gt`可编辑后采纳`}
                      aria-label={gt`方案摘要`}
                      onChange={(event) => setAdoptSummaryOverride(event.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="compact"
                      disabled={busy || adoptSummary.trim().length === 0}
                      onClick={adopt}
                    >
                      <CheckCircle2Icon aria-hidden />
                      <T>采纳方案</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="outline"
                      disabled={busy}
                      onClick={completeManually}
                    >
                      <CheckCircle2Icon aria-hidden />
                      <T>以此完成</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={switchManual}
                    >
                      <T>改为自己做</T>
                    </Button>
                  </div>
                </div>
              ) : null}

              {card.intent === "research" ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="compact" disabled={busy} onClick={completeManually}>
                    <CheckCircle2Icon aria-hidden />
                    <T>以此完成</T>
                  </Button>
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    onClick={switchManual}
                  >
                    <T>改为自己做</T>
                  </Button>
                </div>
              ) : null}

              {card.intent === "implement" || card.intent === null ? (
                <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <Checkbox
                      checked={checkedAcceptance}
                      onCheckedChange={(checked) => setCheckedAcceptance(checked)}
                    />
                    <T>我确认本轮目标已满足</T>
                  </label>
                  <label className="grid gap-1.5 text-xs font-medium">
                    <T>验收范围</T>
                    <Textarea
                      size="sm"
                      rows={2}
                      value={acceptanceScope}
                      placeholder={gt`写清本次验收包含哪些内容`}
                      aria-label={gt`验收范围`}
                      onChange={(event) => {
                        setAcceptanceScopeDraft(cardId, event.target.value);
                      }}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="compact"
                      disabled={!checkedAcceptance || busy}
                      onClick={() => runAccept(false)}
                    >
                      {busy ? <Spinner size="xs" /> : <CheckCircle2Icon aria-hidden />}
                      <T>验收完成</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="outline"
                      disabled={busy}
                      onClick={switchManual}
                    >
                      <T>改为自己收尾</T>
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {status.group === "abnormal" ? (
            <Alert variant="error" size="compact">
              <AlertTitle>
                <T>本轮异常或需要核对</T>
              </AlertTitle>
              <AlertDescription>
                <span className="block">
                  {status.hint === "later_conversation" ? (
                    <T>原线程在本轮之后有新对话，请先核对本轮状态。</T>
                  ) : status.hint === "missing_thread" ? (
                    <T>原线程可能已删除或关联失效，请核对。</T>
                  ) : status.hint === "reconcile_round" ? (
                    <T>未找到本轮运行记录，请核对轮次。</T>
                  ) : boundRun?.status === "failed" ? (
                    <T>本轮失败，请查看原线程获取错误信息。</T>
                  ) : (
                    <T>本轮未正常完成，请查看原线程或退回补充。</T>
                  )}
                </span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="compact" disabled={busy} onClick={verifyThread}>
                    <RefreshCwIcon aria-hidden />
                    <T>核对原线程</T>
                  </Button>
                  {threadEnvironmentId !== null && threadId !== null ? (
                    <Button
                      type="button"
                      size="compact"
                      variant="outline"
                      onClick={() => onOpenThread(threadEnvironmentId, threadId)}
                    >
                      <ExternalLinkIcon aria-hidden />
                      <T>打开原线程</T>
                    </Button>
                  ) : null}
                  {canSwitchManualFromAbnormal ? (
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={switchManual}
                    >
                      <T>改为自己处理</T>
                    </Button>
                  ) : null}
                </span>
              </AlertDescription>
            </Alert>
          ) : null}

          {status.group === "review" || status.canReturn ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
              <label className="grid gap-1.5 text-xs font-medium">
                <T>退回补充</T>
                <Textarea
                  size="sm"
                  rows={2}
                  value={returnNote}
                  placeholder={gt`例如：请用旧版数据重跑并附输出`}
                  aria-label={gt`退回补充说明`}
                  onChange={(event) => setReturnNoteDraft(cardId, event.target.value)}
                />
              </label>
              <div>
                <Button
                  type="button"
                  size="compact"
                  variant="outline"
                  disabled={busy || returnNote.trim().length === 0}
                  onClick={() => runReturn(false)}
                >
                  <Undo2Icon aria-hidden />
                  <T>退回补充</T>
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {pendingConfirmation !== null ? (
        <Alert variant="warning" size="compact">
          <AlertTitle>
            <T>原线程有后续对话</T>
          </AlertTitle>
          <AlertDescription>
            {pendingConfirmation.action === "accept" ? (
              <T>
                原线程在本轮之后有 <Var>{pendingConfirmation.laterRuns}</Var>{" "}
                轮新对话；验收只会记录本轮交付。
              </T>
            ) : (
              <T>
                原线程在本轮之后有 <Var>{pendingConfirmation.laterRuns}</Var>{" "}
                轮新对话；退回会基于当前线程状态继续。
              </T>
            )}
            <span className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                size="compact"
                disabled={busy}
                onClick={() => {
                  if (pendingConfirmation.action === "accept") runAccept(true);
                  else runReturn(true);
                }}
              >
                {pendingConfirmation.action === "accept" ? (
                  <T>仍要验收本轮</T>
                ) : (
                  <T>仍要退回补充</T>
                )}
              </Button>
              <Button
                type="button"
                size="compact"
                variant="outline"
                onClick={() => setPendingConfirmation(null)}
              >
                <T>取消</T>
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {hasHistory ? (
        <details className="group rounded-xl border border-border/60 bg-card p-3 text-xs">
          <summary className="flex cursor-pointer items-center gap-2 font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <HistoryIcon aria-hidden className="size-3.5" />
            <T>决定与执行记录</T>
            <span className="text-2xs tabular-nums">{timelineItems.length}</span>
            <ChevronDownIcon
              aria-hidden
              className="ms-auto size-3.5 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {attemptsState?.status === "loading" ? (
              <p className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                <Spinner size="xs" />
                <T>正在读取历史…</T>
              </p>
            ) : null}
            {attemptsState?.issues.map((issue) => (
              <Alert key={`${issue.path}:${issue.reason}`} variant="warning" size="compact">
                <AlertDescription>{issue.message}</AlertDescription>
              </Alert>
            ))}
            {timelineItems.length > 0 ? (
              <ol className="relative ml-1 flex flex-col gap-3 border-l border-border/60 pl-4">
                {timelineItems.map((item) => (
                  <li key={item.id} className="relative">
                    <span
                      aria-hidden
                      className={cn(
                        "absolute -left-[1.25rem] top-1 size-2 -translate-x-1/2 rounded-full",
                        item.kind === "attempt" ? "bg-primary" : "bg-success",
                      )}
                    />
                    {item.kind === "attempt" ? (
                      <div className="rounded-md bg-muted/30 p-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            <T>
                              第 <Var>{item.attempt.round}</Var> 轮
                            </T>
                          </span>
                          <span className="text-muted-foreground">
                            {intentText(item.attempt.intent)}
                          </span>
                          <span className="text-muted-foreground">
                            {attemptStatusText(item.attempt.dispatchStatus)}
                          </span>
                          <span className="text-2xs tabular-nums text-muted-foreground">
                            {formatShortTimestamp(item.attempt.createdAt, timestampFormat)}
                          </span>
                        </div>
                        <p
                          className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-muted-foreground"
                          dir={textDirection(item.attempt.prompt) ?? "auto"}
                        >
                          {item.attempt.prompt}
                        </p>
                        {item.attempt.error ? (
                          <p className="mt-1 break-words text-warning-foreground">
                            {item.attempt.error}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="rounded-md bg-muted/30 p-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{decisionKindText(item.decision)}</span>
                          <span className="text-2xs tabular-nums text-muted-foreground">
                            {formatShortTimestamp(item.decision.at, timestampFormat)}
                          </span>
                        </div>
                        {decisionDetail(item.decision) !== null ? (
                          <p
                            className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground"
                            dir={textDirection(decisionDetail(item.decision) ?? "") ?? "auto"}
                          >
                            {decisionDetail(item.decision)}
                          </p>
                        ) : null}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        </details>
      ) : null}
    </section>
  );
}
