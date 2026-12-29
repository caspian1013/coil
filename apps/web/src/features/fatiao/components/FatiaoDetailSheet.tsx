import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { FatiaoCardRecord, FatiaoProgress } from "@t3tools/shared/fatiaoStorage";
import { useGT, T, Var } from "gt-react";
import {
  AlertTriangleIcon,
  BanIcon,
  ExternalLinkIcon,
  LockIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
  SunIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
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
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { useClientSettings } from "../../../hooks/useSettings";
import { openAssistantCitation } from "../../../lib/assistantCitationNavigation";
import { cn } from "../../../lib/utils";
import { useProjects } from "../../../state/entities";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import { isFatiaoEndedGroup, type FatiaoCardStatus } from "../status";
import { useFatiaoStore, type FatiaoConflictState } from "../store";
import { useCoilThemeStore } from "../themes/themeStore";
import {
  FATIAO_UNASSIGNED_PROJECT_KEY,
  buildFatiaoProjectOptions,
  fatiaoCardOwnership,
  fatiaoTargetKey,
} from "../projectOptions";
import { useLocalTodayIso } from "../useLocalToday";
import { CoilCardStampPickerButton } from "./CoilCardStamp";
import { FatiaoAgentPanel, type FatiaoDispatchOptions } from "./FatiaoAgentPanel";
import { FatiaoStatusBadge, fatiaoProjectInfo } from "./FatiaoCardView";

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
  readonly onOpenDispatch: (cardId: string, options?: FatiaoDispatchOptions) => void;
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
  const projects = useProjects();
  const todayIso = useLocalTodayIso();
  const coilThemeId = useCoilThemeStore((state) => state.settings.themeId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const config = useFatiaoStore((state) => state.config);
  const draft = useFatiaoStore((state) => state.drafts[cardId]);
  const conflict = useFatiaoStore((state) => state.conflicts[cardId]);
  const cardError = useFatiaoStore((state) => state.errors[cardId] ?? null);
  const setEditDraft = useFatiaoStore((state) => state.setEditDraft);
  const clearEditDraft = useFatiaoStore((state) => state.clearEditDraft);
  const saveCardEdits = useFatiaoStore((state) => state.saveCardEdits);
  const resolveConflictWithDisk = useFatiaoStore((state) => state.resolveConflictWithDisk);
  const overrideConflictWithLocal = useFatiaoStore((state) => state.overrideConflictWithLocal);
  const retryCardSave = useFatiaoStore((state) => state.retryCardSave);
  const restoreBackup = useFatiaoStore((state) => state.restoreBackup);
  const clearCardConflict = useFatiaoStore((state) => state.clearCardConflict);
  const clearCardError = useFatiaoStore((state) => state.clearCardError);
  const setCardProject = useFatiaoStore((state) => state.setCardProject);
  const setCardPlannedDate = useFatiaoStore((state) => state.setCardPlannedDate);
  const setCardProgress = useFatiaoStore((state) => state.setCardProgress);
  const setCardManualOnly = useFatiaoStore((state) => state.setCardManualOnly);
  const completeCardManually = useFatiaoStore((state) => state.completeCardManually);
  const cancelCard = useFatiaoStore((state) => state.cancelCard);
  const reopenCard = useFatiaoStore((state) => state.reopenCard);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const savingRef = useRef(false);

  const isEnded = isFatiaoEndedGroup(status.group);
  const edit = draft?.edit;
  const titleValue = edit?.title ?? card.title;
  const bodyValue = edit?.body ?? card.body;
  const acceptanceValue = edit?.acceptance ?? card.acceptance;
  const isTextDirty =
    (edit?.title !== undefined && edit.title !== card.title) ||
    (edit?.body !== undefined && edit.body !== card.body) ||
    (edit?.acceptance !== undefined && edit.acceptance !== card.acceptance);
  const canToggleProgress =
    !isEnded &&
    card.activeAttempt === null &&
    card.pendingDispatch === null &&
    (status.group === "todo" || status.group === "in_progress");
  const threadEnvironmentId =
    card.activeAttempt?.environmentId ??
    card.threadBinding?.environmentId ??
    card.pendingDispatch?.target.environmentId ??
    null;
  const threadId =
    card.activeAttempt?.threadId ??
    card.threadBinding?.threadId ??
    card.pendingDispatch?.threadId ??
    null;
  const ownershipOptions = buildFatiaoProjectOptions({
    projects,
    cards: [card],
    config,
    includeReferenced: true,
    includeUnassigned: true,
  });
  const ownership = fatiaoCardOwnership(card);
  const ownershipKey =
    ownership === null ? FATIAO_UNASSIGNED_PROJECT_KEY : fatiaoTargetKey(ownership);
  const ownershipOption =
    ownershipOptions.find((option) => option.key === ownershipKey) ??
    ownershipOptions.find((option) => option.isUnassigned) ??
    null;
  const projectInfo = fatiaoProjectInfo(card, projects);
  const hasAgentMeta = card.round > 0 || card.activeAttempt !== null || card.decision !== null;
  const headerRound = card.round > 0 ? card.round : (card.activeAttempt?.round ?? 0);
  const hasAgentHistory =
    card.round > 0 ||
    card.activeAttempt !== null ||
    (card.adoptedPlan !== null && card.adoptedPlan !== undefined) ||
    card.pendingDispatch !== null;
  const showAcceptance =
    hasAgentHistory || card.acceptance.trim().length > 0 || acceptanceValue.trim().length > 0;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses the editable title when the sheet opens from an edit action
  useEffect(() => {
    if (props.initialEditing === true) titleRef.current?.focus();
  }, [props.initialEditing]);

  const saveTextEdits = (): Promise<boolean> => {
    if (savingRef.current) return Promise.resolve(false);
    if (!isTextDirty) return Promise.resolve(true);
    if (titleValue.trim().length === 0) {
      setFeedback(gt`写一句标题再保存。`);
      return Promise.resolve(false);
    }
    savingRef.current = true;
    setBusy(true);
    setFeedback(null);
    return saveCardEdits(
      cardId,
      {
        title: titleValue.trim(),
        body: bodyValue,
        acceptance: acceptanceValue,
      },
      { clearEditDraft: true },
    ).then((result) => {
      savingRef.current = false;
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message ?? gt`保存失败`);
        return false;
      }
      return true;
    });
  };

  const discardTextEdits = () => {
    clearEditDraft(cardId);
    setFeedback(null);
  };

  const handleComplete = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void completeCardManually(cardId).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message);
        return;
      }
      useCoilThemeStore.getState().recordOrangeEarned(todayIso);
      useCoilThemeStore.getState().triggerBubble("completed");
      setFeedback(gt`已完成`);
    });
  };

  const handleCancel = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void cancelCard(cardId, cancelReason).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message);
        return;
      }
      setCancelOpen(false);
      setCancelReason("");
      setFeedback(gt`已取消`);
    });
  };

  const handleReopen = () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    void reopenCard(cardId).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFeedback(result.message ?? gt`重开失败`);
        return;
      }
      if (card.decision?.kind === "completed" || card.decision?.kind === "accepted") {
        useCoilThemeStore.getState().undoOrangeEarned(todayIso);
      }
      setFeedback(gt`已重开`);
    });
  };

  const handleOwnershipChange = (value: string | null) => {
    if (value === null) return;
    const option = ownershipOptions.find((candidate) => candidate.key === value);
    if (option === undefined) return;
    setBusy(true);
    setFeedback(null);
    void setCardProject(cardId, option.ref).then((result) => {
      setBusy(false);
      if (!result.ok) setFeedback(result.message ?? gt`更改项目失败`);
    });
  };

  const handleToggleToday = () => {
    void setCardPlannedDate(cardId, card.plannedDate === todayIso ? null : todayIso).then(
      (result) => {
        if (!result.ok) setFeedback(result.message ?? gt`保存计划失败`);
      },
    );
  };

  const handleProgress = (progress: FatiaoProgress) => {
    void setCardProgress(cardId, progress).then((result) => {
      if (!result.ok) setFeedback(result.message ?? gt`保存进度失败`);
    });
  };

  const handleToggleManualOnly = () => {
    void setCardManualOnly(cardId, card.manualOnly !== true).then((result) => {
      if (!result.ok) setFeedback(result.message ?? gt`保存设置失败`);
    });
  };

  const handleRemoveSourceRef = (refId: string) => {
    setBusy(true);
    setFeedback(null);
    void saveCardEdits(
      cardId,
      { sourceRefs: card.sourceRefs.filter((ref) => ref.id !== refId) },
      { clearEditDraft: false },
    ).then((result) => {
      setBusy(false);
      if (!result.ok) setFeedback(result.message ?? gt`移除来源失败`);
    });
  };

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
        data-coil-theme={coilThemeId}
        className="w-[min(46vw,38rem)] max-w-[38rem] max-[660px]:h-dvh max-[660px]:w-full max-[660px]:max-w-none"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <SheetHeader className="shrink-0">
            <SheetTitle className="sr-only">{card.title}</SheetTitle>
            <SheetDescription className="sr-only">
              <T>Coil 卡片详情</T>
            </SheetDescription>
            <div className="flex items-center gap-2">
              {status.canCompleteManually && !isEnded ? (
                <Checkbox
                  checked={false}
                  aria-label={gt`完成事项`}
                  disabled={busy}
                  onCheckedChange={(checked) => {
                    if (checked) handleComplete();
                  }}
                />
              ) : (
                <FatiaoStatusBadge card={card} status={status} shell={shell} />
              )}
              <span className="flex-1" />
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost-muted"
                      aria-label={gt`更多操作`}
                    />
                  }
                >
                  <MoreHorizontalIcon aria-hidden />
                </MenuTrigger>
                <MenuPopup align="end" side="bottom">
                  {!isEnded ? (
                    <MenuItem
                      disabled={busy || !status.canCancel}
                      onClick={() => {
                        setCancelOpen(true);
                        setCancelReason("");
                      }}
                    >
                      <BanIcon aria-hidden />
                      <MenuItemLabel>
                        <T>取消事项</T>
                      </MenuItemLabel>
                    </MenuItem>
                  ) : (
                    <MenuItem disabled={busy || !status.canReopen} onClick={handleReopen}>
                      <RotateCcwIcon aria-hidden />
                      <MenuItemLabel>
                        <T>重开</T>
                      </MenuItemLabel>
                    </MenuItem>
                  )}
                  {threadEnvironmentId !== null && threadId !== null ? (
                    <MenuItem onClick={() => onOpenThread(threadEnvironmentId, threadId)}>
                      <ExternalLinkIcon aria-hidden />
                      <MenuItemLabel>
                        <T>打开原线程</T>
                      </MenuItemLabel>
                    </MenuItem>
                  ) : null}
                  <MenuSeparator />
                  <MenuItem variant="destructive" disabled={busy} onClick={() => onDelete(cardId)}>
                    <Trash2Icon aria-hidden />
                    <MenuItemLabel>
                      <T>移入回收站</T>
                    </MenuItemLabel>
                  </MenuItem>
                </MenuPopup>
              </Menu>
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
            <div className="flex items-start gap-2">
              <textarea
                ref={titleRef}
                rows={1}
                maxLength={180}
                value={titleValue}
                dir={textDirection(titleValue) ?? "auto"}
                aria-label={gt`事项标题`}
                placeholder={gt`写下这件事…`}
                className="field-sizing-content max-h-32 min-h-7 w-full resize-none bg-transparent text-lg font-semibold leading-snug text-foreground outline-none placeholder:text-muted-foreground"
                onChange={(event) => {
                  setEditDraft(cardId, { title: event.target.value });
                }}
                onBlur={() => {
                  if (isTextDirty) void saveTextEdits();
                }}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
              />
            </div>
            {hasAgentMeta || isTextDirty ? (
              <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                {hasAgentMeta ? (
                  <>
                    <span className={projectInfo.colorClassName}>
                      {projectInfo.label || <T>未分配</T>}
                    </span>
                    {headerRound > 0 ? (
                      <span>
                        <T>
                          第 <Var>{headerRound}</Var> 轮
                        </T>
                      </span>
                    ) : null}
                    {card.decision !== null ? (
                      <span className="tabular-nums">
                        {formatShortTimestamp(card.decision.at, timestampFormat)}
                      </span>
                    ) : null}
                  </>
                ) : null}
                {isTextDirty ? (
                  <span className="text-warning-foreground">
                    <T>有未保存修改</T>
                  </span>
                ) : null}
                <span className="flex-1" />
                {isTextDirty ? (
                  <>
                    {busy ? <Spinner size="xs" /> : null}
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={discardTextEdits}
                    >
                      <T>放弃修改</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      disabled={busy}
                      onClick={() => void saveTextEdits()}
                    >
                      <T>保存</T>
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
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
                      setFeedback(result.ok ? gt`已从备份恢复` : (result.message ?? gt`恢复失败`));
                    });
                  }}
                  onDismiss={() => clearCardConflict(cardId)}
                />
              ) : null}

              {status.hint !== null ? (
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

              {cancelOpen && status.canCancel && !isEnded ? (
                <section className="flex flex-col gap-2 rounded-xl border border-warning/25 bg-warning-surface/40 p-3 text-xs">
                  <label className="grid gap-1.5 font-medium">
                    <T>取消原因（可选）</T>
                    <Textarea
                      size="sm"
                      rows={2}
                      value={cancelReason}
                      placeholder={gt`例如：暂时不做了，之后再看`}
                      aria-label={gt`取消原因`}
                      onChange={(event) => setCancelReason(event.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="compact"
                      variant="outline"
                      disabled={busy}
                      onClick={handleCancel}
                    >
                      <T>确认取消</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={() => {
                        setCancelOpen(false);
                        setCancelReason("");
                      }}
                    >
                      <T>先不取消</T>
                    </Button>
                  </div>
                </section>
              ) : null}

              {isEnded && card.decision !== null ? (
                <section className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/20 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <FatiaoStatusBadge card={card} status={status} shell={shell} />
                    <span className="text-muted-foreground">
                      {formatShortTimestamp(card.decision.at, timestampFormat)}
                    </span>
                    <span className="flex-1" />
                    {status.canReopen ? (
                      <Button
                        type="button"
                        size="compact"
                        variant="outline"
                        disabled={busy}
                        onClick={handleReopen}
                      >
                        <RotateCcwIcon aria-hidden />
                        <T>重开</T>
                      </Button>
                    ) : null}
                  </div>
                  {card.decision.kind === "accepted" ? (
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
                    </div>
                  ) : card.decision.kind === "cancelled" && card.decision.reason ? (
                    <div>
                      <div className="text-muted-foreground">
                        <T>取消原因</T>
                      </div>
                      <p className="whitespace-pre-wrap break-words">{card.decision.reason}</p>
                    </div>
                  ) : card.decision.kind === "completed" && card.decision.note ? (
                    <div>
                      <div className="text-muted-foreground">
                        <T>备注</T>
                      </div>
                      <p className="whitespace-pre-wrap break-words">{card.decision.note}</p>
                    </div>
                  ) : null}
                </section>
              ) : null}

              <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border/60 bg-muted/20 p-1.5 text-xs">
                <Select value={ownershipKey} onValueChange={handleOwnershipChange}>
                  <SelectTrigger
                    size="sm"
                    variant="ghost"
                    className="max-w-48"
                    aria-label={gt`归属项目`}
                  >
                    <SelectValue>
                      {ownershipOption === null || ownershipOption.isUnassigned ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden
                            className="inline-block size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                          />
                          <span>
                            <T>未分配</T>
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden
                            className={cn(
                              "inline-block size-1.5 shrink-0 rounded-full bg-current",
                              ownershipOption.colorClassName,
                            )}
                          />
                          <span
                            className="truncate"
                            dir={textDirection(ownershipOption.label) ?? "auto"}
                          >
                            {ownershipOption.label}
                          </span>
                        </span>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="start" alignItemWithTrigger={false}>
                    {ownershipOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.isUnassigned ? (
                          <T>未分配</T>
                        ) : (
                          <span dir={textDirection(option.label) ?? "auto"}>{option.label}</span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {!isEnded ? (
                  <>
                    <button
                      type="button"
                      aria-pressed={card.plannedDate === todayIso}
                      onClick={handleToggleToday}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        card.plannedDate === todayIso
                          ? "border-warning/30 bg-warning/15 text-warning-foreground"
                          : "border-border/60 text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                      )}
                    >
                      <SunIcon aria-hidden className="size-3.5" />
                      <T>今天做</T>
                    </button>
                    {canToggleProgress ? (
                      <ToggleGroup
                        aria-label={gt`进度`}
                        size="sm"
                        value={[card.progress ?? "todo"]}
                        onValueChange={(next) => {
                          const value = next[0];
                          if (value === "todo" || value === "in_progress") {
                            handleProgress(value);
                          }
                        }}
                      >
                        <Toggle value="todo">
                          <T>待办</T>
                        </Toggle>
                        <Toggle value="in_progress">
                          <T>进行中</T>
                        </Toggle>
                      </ToggleGroup>
                    ) : null}
                    <Button
                      type="button"
                      size="compact"
                      variant={card.manualOnly === true ? "secondary" : "ghost-muted"}
                      aria-pressed={card.manualOnly === true}
                      disabled={busy}
                      onClick={handleToggleManualOnly}
                    >
                      <LockIcon aria-hidden />
                      <T>仅自己处理</T>
                    </Button>
                  </>
                ) : null}
                {coilThemeId === "lulu-lumei" ? (
                  <CoilCardStampPickerButton cardId={cardId} />
                ) : null}
              </section>

              <section className="flex flex-col gap-3">
                <label className="grid gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    <T>补充说明</T>
                  </span>
                  <Textarea
                    size="sm"
                    rows={4}
                    value={bodyValue}
                    placeholder={gt`补充背景、思路或验收标准…`}
                    aria-label={gt`补充说明`}
                    onChange={(event) => {
                      setEditDraft(cardId, { body: event.target.value });
                    }}
                    onBlur={() => {
                      if (isTextDirty) void saveTextEdits();
                    }}
                  />
                </label>
                {showAcceptance ? (
                  <label className="grid gap-1.5">
                    <span className="text-xs font-semibold text-muted-foreground">
                      <T>怎样算完成</T>
                    </span>
                    <Textarea
                      size="sm"
                      rows={2}
                      value={acceptanceValue}
                      placeholder={gt`写清怎样算完成（可选）`}
                      aria-label={gt`怎样算完成`}
                      onChange={(event) => {
                        setEditDraft(cardId, { acceptance: event.target.value });
                      }}
                      onBlur={() => {
                        if (isTextDirty) void saveTextEdits();
                      }}
                    />
                  </label>
                ) : null}
              </section>

              {card.sourceRefs.length > 0 ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-muted-foreground">
                    <T>摘录来源</T>
                  </h3>
                  {card.sourceRefs.map((ref) => (
                    <blockquote
                      key={ref.id}
                      className="flex flex-col gap-2 rounded-lg border border-border/60 bg-muted/25 p-3 text-xs"
                    >
                      {ref.citation.comment ? (
                        <p className="font-medium">{ref.citation.comment}</p>
                      ) : null}
                      <p
                        className="line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground"
                        dir={textDirection(ref.citation.text) ?? "auto"}
                      >
                        {ref.citation.text}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="compact"
                          variant="ghost-muted"
                          onClick={() => openAssistantCitation(navigate, ref.citation, null)}
                        >
                          <ExternalLinkIcon aria-hidden />
                          <T>跳回原消息</T>
                        </Button>
                        <Button
                          type="button"
                          size="compact"
                          variant="ghost-muted"
                          disabled={busy}
                          onClick={() => handleRemoveSourceRef(ref.id)}
                        >
                          <XIcon aria-hidden />
                          <T>移除</T>
                        </Button>
                      </div>
                    </blockquote>
                  ))}
                </section>
              ) : null}

              <FatiaoAgentPanel
                cardId={cardId}
                card={card}
                status={status}
                shell={shell}
                onOpenDispatch={onOpenDispatch}
                onOpenThread={onOpenThread}
                onOpenDraft={onOpenDraft}
              />
            </div>
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
