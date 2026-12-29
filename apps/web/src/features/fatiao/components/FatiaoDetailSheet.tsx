import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type {
  FatiaoCard,
  FatiaoCardRecord,
  FatiaoIntent,
  FatiaoTarget,
} from "@t3tools/shared/fatiaoStorage";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CopyIcon,
  ExternalLinkIcon,
  HistoryIcon,
  PencilIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useGT, T, Var } from "gt-react";

import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPopup,
  SheetTitle,
} from "../../../components/ui/sheet";
import { Spinner } from "../../../components/ui/spinner";
import { Textarea } from "../../../components/ui/textarea";
import { useClientSettings } from "../../../hooks/useSettings";
import { openAssistantCitation } from "../../../lib/assistantCitationNavigation";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import { readEnvironment } from "../../../state/environments";
import { useProjects } from "../../../state/entities";
import { findBoundAssistantText, findRunForAttempt } from "../dispatch";
import { readFatiaoThreadProjection } from "../rpc";
import type { FatiaoCardStatus } from "../status";
import { useFatiaoStore, type FatiaoConflictState } from "../store";
import { FatiaoStatusBadge, fatiaoProjectInfo } from "./FatiaoCardView";

function targetKey(target: { readonly environmentId: string; readonly projectId: string }): string {
  return JSON.stringify([target.environmentId, target.projectId]);
}

function parseTargetKey(
  key: string,
): { environmentId: EnvironmentId; projectId: ProjectId } | null {
  try {
    const parsed: unknown = JSON.parse(key);
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") {
      return null;
    }
    return {
      environmentId: parsed[0] as EnvironmentId,
      projectId: parsed[1] as ProjectId,
    };
  } catch {
    return null;
  }
}

function projectName(
  target: FatiaoTarget | null,
  projects: ReadonlyArray<{
    readonly environmentId: string;
    readonly id: string;
    readonly title: string;
  }>,
): string {
  if (target === null) return "";
  return (
    projects.find(
      (project) =>
        project.environmentId === target.environmentId && project.id === target.projectId,
    )?.title ??
    target.projectTitle ??
    String(target.projectId)
  );
}

const PROJECTION_ENV_OFFLINE = "原线程所在机器未连接";

interface ProjectionLoadState {
  readonly loading: boolean;
  readonly projection: OrchestrationV2ThreadProjection | null;
  readonly error: string | null;
}

async function loadProjectionForCard(card: FatiaoCard): Promise<ProjectionLoadState> {
  const binding =
    card.threadBinding ??
    (card.activeAttempt !== null
      ? {
          environmentId: card.activeAttempt.environmentId,
          threadId: card.activeAttempt.threadId,
        }
      : card.pendingDispatch !== null
        ? {
            environmentId: card.pendingDispatch.target.environmentId,
            threadId: card.pendingDispatch.threadId,
          }
        : card.pendingDraft !== null
          ? {
              environmentId: card.pendingDraft.environmentId,
              threadId: card.pendingDraft.threadId,
            }
          : null);
  if (binding === null) return { loading: false, projection: null, error: null };
  const environment = readEnvironment(binding.environmentId);
  if (environment === null || environment.connection.phase !== "connected") {
    return { loading: false, projection: null, error: PROJECTION_ENV_OFFLINE };
  }
  const result = await readFatiaoThreadProjection(binding.environmentId, binding.threadId);
  if (result.status === "ok") {
    return { loading: false, projection: result.value, error: null };
  }
  return { loading: false, projection: null, error: result.message };
}

function IntentText({ intent }: { intent: FatiaoIntent }) {
  switch (intent) {
    case "research":
      return <T>先调研</T>;
    case "plan":
      return <T>做方案</T>;
    case "implement":
      return <T>直接实现</T>;
  }
}

function RuntimeModeText({ card }: { card: FatiaoCard }) {
  const mode = card.target?.runtimeMode;
  if (mode === "approval-required") return <T>每步需审批</T>;
  if (mode === "auto-accept-edits") return <T>自动接受编辑</T>;
  if (mode === "auto") return <T>自动</T>;
  if (mode === "full-access") return <T>完全访问</T>;
  return <T>继承项目配置</T>;
}

function ConflictPanel(props: {
  readonly conflict: FatiaoConflictState;
  readonly busy: boolean;
  readonly onResolve: () => void;
  readonly onOverride: () => void;
  readonly onRetry: () => void;
  readonly onRestoreBackup: () => void;
  readonly onDismiss: () => void;
}) {
  const { conflict } = props;
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning-surface p-3 text-xs">
      <div className="flex items-center gap-2 font-semibold text-warning-foreground">
        <AlertTriangleIcon aria-hidden className="size-4" />
        <T>保存冲突</T>
      </div>
      <p className="text-muted-foreground">{conflict.message}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md bg-card p-2">
          <div className="mb-1 font-medium">
            <T>我的修改</T>
          </div>
          <div className="line-clamp-4 break-words">{conflict.local.title}</div>
          {conflict.local.body ? (
            <p className="mt-1 line-clamp-3 break-words text-muted-foreground">
              {conflict.local.body}
            </p>
          ) : null}
        </div>
        <div className="rounded-md bg-card p-2">
          <div className="mb-1 font-medium">
            <T>磁盘版本</T>
          </div>
          {conflict.disk !== null ? (
            <>
              <div className="line-clamp-4 break-words">{conflict.disk.card.title}</div>
              {conflict.disk.card.body ? (
                <p className="mt-1 line-clamp-3 break-words text-muted-foreground">
                  {conflict.disk.card.body}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground">
              <T>磁盘文件损坏、截断或缺失；可先从备份恢复预览。</T>
            </p>
          )}
        </div>
      </div>
      {conflict.diskPreview ? (
        <pre
          dir="ltr"
          className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-2xs"
        >
          {conflict.diskPreview}
        </pre>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="compact"
          variant="outline"
          disabled={
            props.busy || conflict.reason === "card_missing" || conflict.reason === "truncated"
          }
          onClick={props.onResolve}
        >
          <T>载入磁盘版本</T>
        </Button>
        <Button
          type="button"
          size="compact"
          disabled={props.busy || conflict.reason === "truncated"}
          onClick={props.onOverride}
        >
          <T>保留我的修改并覆盖</T>
        </Button>
        <Button
          type="button"
          size="compact"
          variant="outline"
          disabled={props.busy}
          onClick={props.onRetry}
        >
          <T>重试保存</T>
        </Button>
        <Button
          type="button"
          size="compact"
          variant="outline"
          disabled={props.busy || conflict.reason === "truncated"}
          onClick={props.onRestoreBackup}
        >
          <T>从备份恢复</T>
        </Button>
        <Button
          type="button"
          size="compact"
          variant="ghost-muted"
          disabled={props.busy}
          onClick={props.onDismiss}
        >
          <T>关闭提示</T>
        </Button>
      </div>
    </section>
  );
}

export interface FatiaoDetailSheetProps {
  readonly cardId: string;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly initialEditing?: boolean;
  readonly onClose: () => void;
  readonly onOpenDispatch: (cardId: string) => void;
  readonly onOpenThread: (environmentId: EnvironmentId, threadId: string) => void;
  readonly onOpenDraft: (draftId: string) => void;
  readonly onDelete: (cardId: string) => void;
}

export function FatiaoDetailSheet(props: FatiaoDetailSheetProps) {
  const record = useFatiaoStore((state) => state.cards[props.cardId]);
  if (record === undefined) return null;
  return <FatiaoDetailSheetContent key={props.cardId} {...props} record={record} />;
}

function FatiaoDetailSheetContent(
  props: FatiaoDetailSheetProps & { readonly record: FatiaoCardRecord },
) {
  const gt = useGT();
  const navigate = useNavigate();
  const { cardId, status, shell, onClose, onOpenDispatch, onOpenThread, onOpenDraft, onDelete } =
    props;
  const card = props.record.card;
  const [initialCard] = useState(card);
  const projects = useProjects();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const config = useFatiaoStore((state) => state.config);
  const draft = useFatiaoStore((state) => state.drafts[cardId]);
  const conflict = useFatiaoStore((state) => state.conflicts[cardId]);
  const cardError = useFatiaoStore((state) => state.errors[cardId]);
  const attemptsState = useFatiaoStore((state) => state.attempts[cardId]);
  const setEditDraft = useFatiaoStore((state) => state.setEditDraft);
  const clearEditDraft = useFatiaoStore((state) => state.clearEditDraft);
  const saveCardEdits = useFatiaoStore((state) => state.saveCardEdits);
  const resolveConflictWithDisk = useFatiaoStore((state) => state.resolveConflictWithDisk);
  const overrideConflictWithLocal = useFatiaoStore((state) => state.overrideConflictWithLocal);
  const retryCardSave = useFatiaoStore((state) => state.retryCardSave);
  const restoreBackup = useFatiaoStore((state) => state.restoreBackup);
  const clearCardConflict = useFatiaoStore((state) => state.clearCardConflict);
  const clearCardError = useFatiaoStore((state) => state.clearCardError);
  const loadAttempts = useFatiaoStore((state) => state.loadAttempts);
  const verifyCardThread = useFatiaoStore((state) => state.verifyCardThread);
  const reconcilePendingDispatch = useFatiaoStore((state) => state.reconcilePendingDispatch);
  const reconcilePendingDraft = useFatiaoStore((state) => state.reconcilePendingDraft);
  const reopenCard = useFatiaoStore((state) => state.reopenCard);
  const acceptCard = useFatiaoStore((state) => state.acceptCard);
  const returnCard = useFatiaoStore((state) => state.returnCard);
  const setReturnNoteDraft = useFatiaoStore((state) => state.setReturnNoteDraft);
  const clearReturnNoteDraft = useFatiaoStore((state) => state.clearReturnNoteDraft);
  const setAcceptanceScopeDraft = useFatiaoStore((state) => state.setAcceptanceScopeDraft);
  const clearAcceptanceScopeDraft = useFatiaoStore((state) => state.clearAcceptanceScopeDraft);

  const [editing, setEditing] = useState(props.initialEditing === true);
  const [editTitle, setEditTitle] = useState(draft?.edit?.title ?? card.title);
  const [editBody, setEditBody] = useState(draft?.edit?.body ?? card.body);
  const [editAcceptance, setEditAcceptance] = useState(draft?.edit?.acceptance ?? card.acceptance);
  const [editIntent, setEditIntent] = useState<FatiaoIntent>(draft?.edit?.intent ?? card.intent);
  const [editTarget, setEditTarget] = useState<FatiaoTarget | null>(
    draft?.edit !== undefined && "target" in draft.edit ? (draft.edit.target ?? null) : card.target,
  );
  const [checkedAcceptance, setCheckedAcceptance] = useState(false);
  const [acceptanceScope, setAcceptanceScope] = useState(draft?.acceptanceScope ?? card.acceptance);
  const [returnNote, setReturnNote] = useState(draft?.returnNote ?? "");
  const [projectionState, setProjectionState] = useState<ProjectionLoadState>({
    loading: true,
    projection: null,
    error: null,
  });
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    readonly action: "accept" | "return";
    readonly laterRuns: number;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshProjection = () => {
    setProjectionState((current) => ({ ...current, loading: true, error: null }));
    void loadProjectionForCard(card).then(setProjectionState);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads one-off attempt history and a single-thread projection from the host when the detail sheet opens
  useEffect(() => {
    void loadAttempts(cardId);
    let cancelled = false;
    void loadProjectionForCard(initialCard).then((result) => {
      if (!cancelled) setProjectionState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [cardId, initialCard, loadAttempts]);

  const projectInfo = fatiaoProjectInfo(card, projects);
  const boundRun =
    projectionState.projection !== null && card.activeAttempt !== null
      ? findRunForAttempt(projectionState.projection.runs, card.activeAttempt)
      : undefined;
  const boundAssistantText =
    projectionState.projection !== null && card.activeAttempt !== null
      ? findBoundAssistantText(projectionState.projection.messages, card.activeAttempt)
      : null;
  const deliveryText =
    boundAssistantText ||
    (projectionState.projection === null && shell?.source.latestVisibleMessage?.role === "assistant"
      ? shell.source.latestVisibleMessage.text.trim()
      : "") ||
    card.body ||
    card.acceptance;
  const pendingRequests =
    projectionState.projection?.runtimeRequests.filter((request) => request.status === "pending") ??
    [];
  const runLabel = (() => {
    if (status.group === "working") {
      const runStatus = shell?.latestRun?.status ?? shell?.runtime?.status;
      if (runStatus === "queued") return "排队中";
      if (runStatus === "preparing") return "准备中";
      if (runStatus === "starting") return "启动中";
      if (runStatus === "running") return "运行中";
      if (runStatus === "waiting") return "等待中";
      return "进行中";
    }
    return "";
  })();

  const startEditing = () => {
    const currentDraft = useFatiaoStore.getState().drafts[cardId]?.edit;
    setEditTitle(currentDraft?.title ?? card.title);
    setEditBody(currentDraft?.body ?? card.body);
    setEditAcceptance(currentDraft?.acceptance ?? card.acceptance);
    setEditIntent(currentDraft?.intent ?? card.intent);
    setEditTarget(
      currentDraft !== undefined && "target" in currentDraft
        ? (currentDraft.target ?? null)
        : card.target,
    );
    setEditing(true);
    setFeedback(null);
  };

  const saveEdits = async (lane?: "idea" | "ready"): Promise<boolean> => {
    if (editTitle.trim().length === 0) {
      setFeedback("写一句想法再保存。");
      return false;
    }
    setBusy(true);
    setFeedback(null);
    const result = await saveCardEdits(
      cardId,
      {
        title: editTitle.trim(),
        body: editBody,
        acceptance: editAcceptance,
        intent: editIntent,
        target: editTarget,
        ...(lane === undefined ? {} : { lane }),
      },
      { clearEditDraft: true },
    );
    setBusy(false);
    if (!result.ok) {
      setFeedback(result.message ?? "保存失败");
      return false;
    }
    setEditing(false);
    return true;
  };

  const runAccept = async (allowLater: boolean) => {
    setBusy(true);
    setFeedback(null);
    const result = await acceptCard({
      cardId,
      scope: acceptanceScope.trim() || card.acceptance,
      delivery: deliveryText,
      allowLaterConversation: allowLater,
    });
    setBusy(false);
    if (result.ok) {
      setPendingConfirmation(null);
      setCheckedAcceptance(false);
      clearAcceptanceScopeDraft(cardId);
      setFeedback("已验收完成");
      return;
    }
    if (result.needsConfirmation === true) {
      setPendingConfirmation({ action: "accept", laterRuns: result.laterRuns ?? 0 });
      return;
    }
    setFeedback(result.message);
  };

  const runReturn = async (allowLater: boolean) => {
    setBusy(true);
    setFeedback(null);
    const result = await returnCard({
      cardId,
      note: returnNote,
      allowLaterConversation: allowLater,
    });
    setBusy(false);
    if (result.ok) {
      setPendingConfirmation(null);
      setReturnNote("");
      clearReturnNoteDraft(cardId);
      setFeedback("已发回原线程");
      return;
    }
    if (result.needsConfirmation === true) {
      setPendingConfirmation({ action: "return", laterRuns: result.laterRuns ?? 0 });
      return;
    }
    setFeedback(result.message);
    if (result.outcomeUnknown === true) setPendingConfirmation(null);
  };

  const openThread = (environmentId: EnvironmentId, threadId: string) => {
    onOpenThread(environmentId, threadId);
  };

  const canChangeLane =
    card.activeAttempt === null && card.pendingDispatch === null && card.decision === null;
  const binding = card.threadBinding;
  const pendingTarget = card.pendingDispatch?.target ?? null;
  const threadEnvironmentId =
    card.activeAttempt?.environmentId ??
    binding?.environmentId ??
    pendingTarget?.environmentId ??
    null;
  const threadId =
    card.activeAttempt?.threadId ?? binding?.threadId ?? card.pendingDispatch?.threadId ?? null;
  const isProjectDataDir =
    editTarget !== null &&
    config !== null &&
    editTarget.environmentId === config.environmentId &&
    editTarget.projectId === config.projectId;
  const editProjectOptions = projects.filter(
    (project) =>
      project.archivedAt === null &&
      project.isScratch !== true &&
      !(
        config !== null &&
        project.environmentId === config.environmentId &&
        project.id === config.projectId
      ),
  );
  const editProjectValue = editTarget === null || isProjectDataDir ? "" : targetKey(editTarget);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <SheetPopup
        side="right"
        showCloseButton={false}
        className="w-[min(46vw,38rem)] max-w-[38rem] max-[660px]:h-dvh max-[660px]:w-full max-[660px]:max-w-none"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <SheetHeader className="shrink-0">
            <SheetTitle className="sr-only">{card.title}</SheetTitle>
            <SheetDescription className="sr-only">
              <T>发条卡片详情</T>
            </SheetDescription>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className={projectInfo.colorClassName}>
                {projectInfo.label || <T>未分配</T>}
              </span>
              {card.round > 0 ? <span>{gt`第 ${{ round: card.round }} 轮`}</span> : null}
              <FatiaoStatusBadge status={status} shell={shell} />
              <span className="flex-1" />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`关闭`}
                onClick={onClose}
              >
                <XIcon aria-hidden />
              </Button>
            </div>
            <h2
              className="mt-1 break-words text-lg font-semibold leading-snug"
              dir={textDirection(card.title) ?? "auto"}
            >
              {card.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {!editing ? (
                <Button type="button" size="compact" variant="outline" onClick={startEditing}>
                  <PencilIcon aria-hidden />
                  <T>编辑</T>
                </Button>
              ) : null}
              {!editing && (status.group === "idea" || status.group === "ready") ? (
                <Button type="button" size="compact" onClick={() => onOpenDispatch(cardId)}>
                  <PlayIcon aria-hidden />
                  <T>准备派发</T>
                </Button>
              ) : null}
              {!editing && threadEnvironmentId !== null && threadId !== null ? (
                <Button
                  type="button"
                  size="compact"
                  variant="outline"
                  onClick={() => openThread(threadEnvironmentId, threadId)}
                >
                  <ExternalLinkIcon aria-hidden />
                  <T>打开原线程</T>
                </Button>
              ) : null}
              <Button
                type="button"
                size="compact"
                variant="ghost-muted"
                disabled={busy}
                onClick={() => {
                  void loadAttempts(cardId);
                  refreshProjection();
                }}
              >
                {projectionState.loading ? <Spinner size="xs" /> : <RefreshCwIcon aria-hidden />}
                <T>刷新</T>
              </Button>
            </div>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 max-[660px]:px-4">
            <div className="flex flex-col gap-4">
              {feedback !== null ? (
                <Alert variant="info" size="compact">
                  <AlertDescription>{feedback}</AlertDescription>
                </Alert>
              ) : null}
              {cardError !== null && conflict === undefined ? (
                <Alert variant="error" size="compact">
                  <AlertTitle>
                    <T>未保存</T>
                  </AlertTitle>
                  <AlertDescription>
                    <span className="block">{cardError}</span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="compact"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          void retryCardSave(cardId).then((result) => {
                            if (!result.ok) setFeedback(result.message ?? null);
                          });
                        }}
                      >
                        <T>重试保存</T>
                      </Button>
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost-muted"
                        onClick={() => {
                          const edit = draft?.edit;
                          const text = edit
                            ? [
                                edit.title ?? card.title,
                                edit.body ?? card.body,
                                edit.acceptance ?? card.acceptance,
                              ]
                                .filter(Boolean)
                                .join("\n\n")
                            : [card.title, card.body, card.acceptance].filter(Boolean).join("\n\n");
                          void navigator.clipboard?.writeText(text).catch(() => undefined);
                        }}
                      >
                        <CopyIcon aria-hidden />
                        <T>复制</T>
                      </Button>
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost-muted"
                        onClick={() => clearCardError(cardId)}
                      >
                        <T>忽略</T>
                      </Button>
                    </span>
                  </AlertDescription>
                </Alert>
              ) : null}
              {conflict !== undefined ? (
                <ConflictPanel
                  conflict={conflict}
                  busy={busy}
                  onResolve={() => void resolveConflictWithDisk(cardId)}
                  onOverride={() => {
                    void overrideConflictWithLocal(cardId).then((result) => {
                      if (!result.ok) setFeedback(result.message ?? null);
                    });
                  }}
                  onRetry={() => {
                    void retryCardSave(cardId).then((result) => {
                      if (!result.ok) setFeedback(result.message ?? null);
                    });
                  }}
                  onRestoreBackup={() => {
                    void restoreBackup(cardId).then((result) => {
                      setFeedback(result.ok ? "已从备份恢复" : (result.message ?? "恢复失败"));
                    });
                  }}
                  onDismiss={() => clearCardConflict(cardId)}
                />
              ) : null}
              {status.hint !== null && !editing ? (
                <Alert
                  variant={
                    status.hint === "offline" || status.hint === "syncing" ? "info" : "warning"
                  }
                  size="compact"
                >
                  <AlertDescription>
                    {status.hint === "offline" ? (
                      <T>数据所在机器离线，卡片保留上次状态；恢复连接后会自动刷新。</T>
                    ) : status.hint === "syncing" ? (
                      <T>正在同步线程快照，暂显示上次状态。</T>
                    ) : status.hint === "missing_thread" ? (
                      <T>原线程未出现在快照中；核对前保持原状态，不会自动判定删除。</T>
                    ) : status.hint === "later_conversation" ? (
                      <T>原线程在本轮之后有新对话，处理前请先人工确认。</T>
                    ) : status.hint === "reconcile" ? (
                      <T>派发回执未知；不会自动换 ID 重发，请先核对原线程。</T>
                    ) : status.hint === "reconcile_round" ? (
                      <T>未找到本轮运行记录，请先核对轮次。</T>
                    ) : (
                      <T>已预填 T3 草稿，尚未真实发送。</T>
                    )}
                  </AlertDescription>
                </Alert>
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
                          if (pendingConfirmation.action === "accept") void runAccept(true);
                          else void runReturn(true);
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

              {editing ? (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveEdits();
                  }}
                >
                  <label className="grid gap-1.5 text-xs font-medium">
                    <T>想法</T>
                    <Textarea
                      rows={2}
                      maxLength={180}
                      value={editTitle}
                      onChange={(event) => {
                        setEditTitle(event.target.value);
                        setEditDraft(cardId, { title: event.target.value });
                      }}
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-medium">
                    <T>项目</T>
                    <Select
                      value={editProjectValue}
                      onValueChange={(value) => {
                        if (value === null) return;
                        if (value === "") {
                          setEditTarget(null);
                          setEditDraft(cardId, { target: null });
                          return;
                        }
                        const parsed = parseTargetKey(value);
                        if (parsed === null) return;
                        const project = projects.find(
                          (candidate) =>
                            candidate.environmentId === parsed.environmentId &&
                            candidate.id === parsed.projectId,
                        );
                        const nextTarget: FatiaoTarget = {
                          environmentId: parsed.environmentId,
                          projectId: parsed.projectId,
                          ...(project ? { projectTitle: project.title } : {}),
                        };
                        setEditTarget(nextTarget);
                        setEditDraft(cardId, { target: nextTarget });
                      }}
                    >
                      <SelectTrigger aria-label={gt`项目`}>
                        <SelectValue>
                          {editTarget === null ? (
                            <T>未分配</T>
                          ) : (
                            projectName(editTarget, projects) || gt`项目不可用`
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectPopup alignItemWithTrigger={false}>
                        <SelectItem value="">
                          <T>未分配</T>
                        </SelectItem>
                        {editProjectOptions.map((project) => (
                          <SelectItem
                            key={targetKey({
                              environmentId: project.environmentId,
                              projectId: project.id,
                            })}
                            value={targetKey({
                              environmentId: project.environmentId,
                              projectId: project.id,
                            })}
                          >
                            {project.title}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </label>
                  <label className="grid gap-1.5 text-xs font-medium">
                    <T>补充说明</T>
                    <Textarea
                      rows={4}
                      value={editBody}
                      onChange={(event) => {
                        setEditBody(event.target.value);
                        setEditDraft(cardId, { body: event.target.value });
                      }}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-xs font-medium">
                      <T>任务类型</T>
                      <Select
                        value={editIntent}
                        onValueChange={(value) => {
                          if (value === "research" || value === "plan" || value === "implement") {
                            setEditIntent(value);
                            setEditDraft(cardId, { intent: value });
                          }
                        }}
                      >
                        <SelectTrigger aria-label={gt`任务类型`}>
                          <SelectValue>
                            <IntentText intent={editIntent} />
                          </SelectValue>
                        </SelectTrigger>
                        <SelectPopup alignItemWithTrigger={false}>
                          <SelectItem value="research">
                            <IntentText intent="research" />
                          </SelectItem>
                          <SelectItem value="plan">
                            <IntentText intent="plan" />
                          </SelectItem>
                          <SelectItem value="implement">
                            <IntentText intent="implement" />
                          </SelectItem>
                        </SelectPopup>
                      </Select>
                    </label>
                    <label className="grid gap-1.5 text-xs font-medium">
                      <T>怎样算完成</T>
                      <Textarea
                        rows={2}
                        value={editAcceptance}
                        placeholder={gt`例如，给出可复现步骤和前后对照`}
                        onChange={(event) => {
                          setEditAcceptance(event.target.value);
                          setEditDraft(cardId, { acceptance: event.target.value });
                        }}
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button type="submit" size="sm" disabled={busy}>
                      {busy ? <Spinner size="sm" /> : null}
                      <T>保存</T>
                    </Button>
                    {canChangeLane ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void saveEdits("idea")}
                        >
                          <T>放回想法</T>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void saveEdits("ready")}
                        >
                          <T>排到待开工</T>
                        </Button>
                      </>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        void saveEdits().then((saved) => {
                          if (saved) onOpenDispatch(cardId);
                        });
                      }}
                    >
                      <PlayIcon aria-hidden />
                      <T>保存并准备派发</T>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={() => setEditing(false)}
                    >
                      <T>关闭编辑</T>
                    </Button>
                    {draft?.edit !== undefined ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost-muted"
                        disabled={busy}
                        onClick={() => {
                          clearEditDraft(cardId);
                          setEditTitle(card.title);
                          setEditBody(card.body);
                          setEditAcceptance(card.acceptance);
                          setEditIntent(card.intent);
                          setEditTarget(card.target);
                        }}
                      >
                        <T>放弃草稿</T>
                      </Button>
                    ) : null}
                  </div>
                </form>
              ) : (
                <>
                  {card.body.trim().length > 0 ? (
                    <p
                      className="whitespace-pre-wrap break-words text-sm leading-relaxed"
                      dir={textDirection(card.body) ?? "auto"}
                    >
                      {card.body}
                    </p>
                  ) : null}
                  {card.acceptance.trim().length > 0 ? (
                    <div className="rounded-lg bg-muted/60 p-3 text-sm">
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        <T>怎样算完成</T>
                      </div>
                      <p className="whitespace-pre-wrap break-words">{card.acceptance}</p>
                    </div>
                  ) : null}
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-muted-foreground">
                        <T>项目</T>
                      </dt>
                      <dd className="mt-0.5 font-medium">{projectInfo.label || <T>未分配</T>}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        <T>任务类型</T>
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        <IntentText intent={card.intent} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        <T>模型</T>
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        {card.target?.modelSelection ? (
                          `${card.target.modelSelection.instanceId} / ${card.target.modelSelection.model}`
                        ) : (
                          <T>未选择</T>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        <T>权限</T>
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        <RuntimeModeText card={card} />
                      </dd>
                    </div>
                  </dl>

                  {card.sourceRefs.length > 0 ? (
                    <section className="flex flex-col gap-2">
                      <h3 className="text-xs font-semibold">
                        <T>来源摘录</T>
                      </h3>
                      {card.sourceRefs.map((ref) => (
                        <div
                          key={ref.id}
                          className="rounded-lg border border-border bg-card p-3 text-xs"
                        >
                          {ref.citation.comment ? (
                            <p className="mb-1 font-medium">{ref.citation.comment}</p>
                          ) : null}
                          <p className="line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground">
                            {ref.citation.text}
                          </p>
                          <div className="mt-2">
                            <Button
                              type="button"
                              size="compact"
                              variant="ghost-muted"
                              onClick={() => openAssistantCitation(navigate, ref.citation, null)}
                            >
                              <ExternalLinkIcon aria-hidden />
                              <T>打开引用原消息</T>
                            </Button>
                          </div>
                        </div>
                      ))}
                    </section>
                  ) : null}

                  {card.pendingDraft !== null ? (
                    <Alert variant="info" size="compact">
                      <AlertTitle>
                        <T>已预填 T3 草稿（待发送）</T>
                      </AlertTitle>
                      <AlertDescription>
                        <span className="block whitespace-pre-wrap break-words">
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
                            onClick={() => {
                              setBusy(true);
                              void reconcilePendingDraft(cardId).then((result) => {
                                setBusy(false);
                                setFeedback(
                                  result.message ??
                                    (result.status === "linked" ? "已关联真实发送" : null),
                                );
                                if (result.ok && result.status === "linked") refreshProjection();
                              });
                            }}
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
                          {gt`命令 ${{ commandId: card.pendingDispatch.commandId }} · 线程 ${card.pendingDispatch.threadId}`}
                        </span>
                        <span className="mt-1 block whitespace-pre-wrap break-words">
                          {card.pendingDispatch.prompt}
                        </span>
                        <span className="mt-2 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="compact"
                            disabled={busy}
                            onClick={() => {
                              setBusy(true);
                              void reconcilePendingDispatch(cardId).then((result) => {
                                setBusy(false);
                                setFeedback(
                                  result.message ??
                                    (result.status === "linked" ? "已核对并关联本轮" : null),
                                );
                                if (result.ok && result.status === "linked") refreshProjection();
                              });
                            }}
                          >
                            <T>核对派发</T>
                          </Button>
                          <Button
                            type="button"
                            size="compact"
                            variant="outline"
                            onClick={() =>
                              openThread(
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

                  {card.activeAttempt !== null && card.pendingDispatch === null ? (
                    <section className="flex flex-col gap-3 rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold">
                          {gt`第 ${{ round: card.activeAttempt.round }} 轮`}
                        </span>
                        <span className="text-muted-foreground">
                          {card.activeAttempt.runId
                            ? `run ${card.activeAttempt.runId}`
                            : card.activeAttempt.needsReceiptBackfill
                              ? gt`回执待回填`
                              : gt`run 未回填`}
                        </span>
                        <span className="flex-1" />
                        <Button
                          type="button"
                          size="compact"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setBusy(true);
                            void verifyCardThread(cardId).then((result) => {
                              setBusy(false);
                              setFeedback(result.message ?? null);
                              if (result.ok) refreshProjection();
                            });
                          }}
                        >
                          <T>核对轮次</T>
                        </Button>
                      </div>
                      <div className="grid gap-1 break-all font-mono text-2xs text-muted-foreground">
                        <span dir="ltr">thread {card.activeAttempt.threadId}</span>
                        <span dir="ltr">message {card.activeAttempt.messageId}</span>
                        <span dir="ltr">command {card.activeAttempt.commandId}</span>
                      </div>

                      {status.group === "action" ? (
                        <Alert variant="warning" size="compact">
                          <AlertTitle>
                            <T>需要你处理</T>
                          </AlertTitle>
                          <AlertDescription>
                            <span className="block whitespace-pre-wrap break-words">
                              {shell?.source.latestVisibleMessage?.text?.trim() || deliveryText || (
                                <T>原线程等待你的决定或审批。</T>
                              )}
                            </span>
                            {pendingRequests.length > 0 ? (
                              <span className="mt-1 block text-2xs">
                                {gt`待决请求：${{ count: pendingRequests.length }}`}
                              </span>
                            ) : null}
                            <span className="mt-2 flex flex-wrap gap-2">
                              {threadEnvironmentId !== null && threadId !== null ? (
                                <Button
                                  type="button"
                                  size="compact"
                                  onClick={() => openThread(threadEnvironmentId, threadId)}
                                >
                                  <ExternalLinkIcon aria-hidden />
                                  <T>去 T3 原生界面处理</T>
                                </Button>
                              ) : null}
                            </span>
                          </AlertDescription>
                        </Alert>
                      ) : null}

                      {status.group === "working" ? (
                        <div className="flex flex-col gap-2 text-xs">
                          <div className="flex items-center gap-2 text-success-foreground">
                            <Spinner size="sm" />
                            <span className="font-medium">{runLabel}</span>
                            {shell?.runningSubagentCount ? (
                              <span>{gt`子任务 ${{ count: shell.runningSubagentCount }}`}</span>
                            ) : null}
                            {shell?.blockedOnThreadWait ? (
                              <span>
                                <T>等待子任务</T>
                              </span>
                            ) : null}
                          </div>
                          {deliveryText ? (
                            <p className="line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground">
                              {deliveryText}
                            </p>
                          ) : null}
                          {shell?.pendingBackgroundTasks.length ? (
                            <p className="text-muted-foreground">
                              {gt`后台任务 ${{ count: shell.pendingBackgroundTasks.length }} 个待收束`}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      {status.group === "review" ? (
                        <div className="flex flex-col gap-3">
                          <div className="rounded-lg bg-muted/60 p-3 text-xs">
                            <div className="mb-1 font-medium">
                              <T>本轮目标</T>
                            </div>
                            <p className="whitespace-pre-wrap break-words">
                              {card.acceptance || card.title}
                            </p>
                          </div>
                          <div className="rounded-lg bg-muted/60 p-3 text-xs">
                            <div className="mb-1 font-medium">
                              <T>本轮交付</T>
                            </div>
                            <p className="max-h-60 overflow-auto whitespace-pre-wrap break-words">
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
                                onClick={() => openThread(threadEnvironmentId, threadId)}
                              >
                                <ExternalLinkIcon aria-hidden />
                                <T>打开本轮原始输出</T>
                              </Button>
                            </div>
                          ) : null}
                          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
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
                                rows={2}
                                value={acceptanceScope}
                                onChange={(event) => {
                                  setAcceptanceScope(event.target.value);
                                  setAcceptanceScopeDraft(cardId, event.target.value);
                                }}
                                placeholder={gt`写清本次验收包含哪些内容`}
                              />
                            </label>
                            <div>
                              <Button
                                type="button"
                                size="sm"
                                disabled={!checkedAcceptance || busy}
                                onClick={() => void runAccept(false)}
                              >
                                {busy ? <Spinner size="sm" /> : <CheckCircle2Icon aria-hidden />}
                                <T>验收完成</T>
                              </Button>
                            </div>
                          </div>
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
                              ) : boundRun?.status === "failed" ? (
                                <>
                                  <T>本轮失败</T>：{cardError ?? <T>查看原线程获取错误信息</T>}
                                </>
                              ) : (
                                <T>本轮未正常完成，请查看原线程或退回补充。</T>
                              )}
                            </span>
                          </AlertDescription>
                        </Alert>
                      ) : null}

                      {status.group === "abnormal" &&
                      status.hint !== "reconcile" &&
                      status.hint !== "reconcile_round" &&
                      status.hint !== "later_conversation" ? (
                        <div>
                          <Button
                            type="button"
                            size="compact"
                            variant="outline"
                            onClick={() => onOpenDispatch(cardId)}
                          >
                            <PlayIcon aria-hidden />
                            <T>重新派发</T>
                          </Button>
                        </div>
                      ) : null}

                      {status.group === "review" || status.canReturn ? (
                        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                          <label className="grid gap-1.5 text-xs font-medium">
                            <T>退回补充</T>
                            <Textarea
                              rows={2}
                              value={returnNote}
                              onChange={(event) => {
                                setReturnNote(event.target.value);
                                setReturnNoteDraft(cardId, event.target.value);
                              }}
                              placeholder={gt`例如：请用旧版数据重跑并附输出`}
                            />
                          </label>
                          <div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy || returnNote.trim().length === 0}
                              onClick={() => void runReturn(false)}
                            >
                              <T>退回补充</T>
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  {status.group === "done" && card.decision !== null ? (
                    <section className="flex flex-col gap-3 rounded-lg border border-success/30 bg-success/4 p-3 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-success-foreground">
                        <CheckCircle2Icon aria-hidden className="size-4" />
                        <T>已验收</T>
                        <span>{gt`第 ${{ round: card.decision.round }} 轮`}</span>
                      </div>
                      <div className="grid gap-2">
                        <div>
                          <div className="text-muted-foreground">
                            <T>验收范围</T>
                          </div>
                          <p className="whitespace-pre-wrap break-words">
                            {card.decision.scope || <T>未填写</T>}
                          </p>
                        </div>
                        <div>
                          <div className="text-muted-foreground">
                            <T>本轮交付</T>
                          </div>
                          <p className="whitespace-pre-wrap break-words">
                            {card.decision.delivery || <T>未填写</T>}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                          <span>
                            <T>验收时间</T>：
                            {formatShortTimestamp(card.decision.at, timestampFormat)}
                          </span>
                          {card.decision.runId ? (
                            <span dir="ltr">run {card.decision.runId}</span>
                          ) : null}
                          {card.decision.hadLaterConversation ? (
                            <span className="text-warning-foreground">
                              <T>验收时原线程已有后续对话</T>
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setBusy(true);
                            void reopenCard(cardId).then((result) => {
                              setBusy(false);
                              if (!result.ok) setFeedback(result.message ?? null);
                            });
                          }}
                        >
                          <RotateCcwIcon aria-hidden />
                          <T>重新打开</T>
                        </Button>
                        {threadEnvironmentId !== null && threadId !== null ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openThread(threadEnvironmentId, threadId)}
                          >
                            <ExternalLinkIcon aria-hidden />
                            <T>打开原线程</T>
                          </Button>
                        ) : null}
                      </div>
                    </section>
                  ) : null}

                  {status.group === "abnormal" &&
                  card.pendingDispatch === null &&
                  card.activeAttempt === null ? (
                    <Alert variant="error" size="compact">
                      <AlertTitle>
                        <T>需要核对</T>
                      </AlertTitle>
                      <AlertDescription>
                        {status.hint === "missing_thread" ? (
                          <T>原线程已删除或关联失效，可以编辑后重新派发。</T>
                        ) : (
                          <T>当前卡片状态异常，请核对原线程。</T>
                        )}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {projectionState.projection === null &&
                  projectionState.error !== null &&
                  card.activeAttempt !== null ? (
                    <p className="text-2xs text-muted-foreground">{projectionState.error}</p>
                  ) : null}

                  <details className="rounded-lg border border-border p-3 text-xs">
                    <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
                      <HistoryIcon aria-hidden className="size-3.5" />
                      <T>历史记录</T>
                      <span className="text-muted-foreground">
                        {gt`${{ count: (attemptsState?.records.length ?? 0) + card.decisions.length }} 条`}
                      </span>
                    </summary>
                    <div className="mt-2 flex flex-col gap-2">
                      {(attemptsState?.records ?? []).map((attemptRecord) => (
                        <div key={attemptRecord.attempt.id} className="rounded-md bg-muted/50 p-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {gt`第 ${{ round: attemptRecord.attempt.round }} 轮`}
                            </span>
                            <span className="text-muted-foreground">
                              {attemptRecord.attempt.dispatchStatus}
                            </span>
                            {attemptRecord.attempt.runId ? (
                              <span dir="ltr" className="text-muted-foreground">
                                run {attemptRecord.attempt.runId}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground">
                            {attemptRecord.attempt.prompt}
                          </p>
                          {attemptRecord.attempt.error ? (
                            <p className="mt-1 break-words text-warning-foreground">
                              {attemptRecord.attempt.error}
                            </p>
                          ) : null}
                        </div>
                      ))}
                      {attemptsState?.issues.map((issue) => (
                        <Alert
                          key={`${issue.path}:${issue.reason}`}
                          variant="warning"
                          size="compact"
                        >
                          <AlertDescription>{issue.message}</AlertDescription>
                        </Alert>
                      ))}
                      {card.decisions.map((decision) => (
                        <div key={JSON.stringify(decision)} className="rounded-md bg-muted/50 p-2">
                          <span className="font-medium">
                            {decision.kind === "accepted" ? (
                              <T>验收</T>
                            ) : decision.kind === "returned" ? (
                              <T>退回补充</T>
                            ) : (
                              <T>重新打开</T>
                            )}
                          </span>
                          <span className="ml-2 text-muted-foreground">
                            {formatShortTimestamp(decision.at, timestampFormat)}
                          </span>
                          {decision.kind === "accepted" ? (
                            <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                              {decision.scope || decision.delivery}
                            </p>
                          ) : decision.kind === "returned" ? (
                            <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                              {decision.note}
                            </p>
                          ) : null}
                        </div>
                      ))}
                      {attemptsState?.status === "loading" ? (
                        <p className="text-muted-foreground">
                          <T>正在读取历史…</T>
                        </p>
                      ) : null}
                    </div>
                  </details>

                  {status.group !== "working" && status.group !== "action" ? (
                    <div className="flex items-center justify-between border-t border-border pt-3">
                      <span className="text-2xs text-muted-foreground">
                        <T>移入回收站不会停止原 T3 线程，之后可以撤销。</T>
                      </span>
                      <Button
                        type="button"
                        size="compact"
                        variant="destructive-outline"
                        disabled={busy}
                        onClick={() => onDelete(cardId)}
                      >
                        <Trash2Icon aria-hidden />
                        <T>移入回收站</T>
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
