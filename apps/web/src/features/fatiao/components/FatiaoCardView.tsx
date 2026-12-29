import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type { FatiaoCard, FatiaoProgress, FatiaoProjectRef } from "@t3tools/shared/fatiaoStorage";
import { useGT, useMessages, T } from "gt-react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  BanIcon,
  BotIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronRightIcon,
  CircleIcon,
  ExternalLinkIcon,
  FileCheck2Icon,
  FileTextIcon,
  GripVerticalIcon,
  Link2Icon,
  LockIcon,
  MessageSquareTextIcon,
  MoreHorizontalIcon,
  PlayIcon,
  RotateCcwIcon,
  SunIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XCircleIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import { Checkbox, CheckboxMark } from "../../../components/ui/checkbox";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { SharedTooltipTrigger } from "../../../components/ui/shared-tooltip";
import { useClientSettings } from "../../../hooks/useSettings";
import { cn } from "../../../lib/utils";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import type { FatiaoGraceEntry } from "../grace";
import {
  FATIAO_UNASSIGNED_PROJECT_KEY,
  fatiaoCardOwnership,
  fatiaoProjectColorClass,
  fatiaoTargetKey,
  type FatiaoProjectOption,
} from "../projectOptions";
import { isFatiaoEndedGroup, type FatiaoCardStatus } from "../status";
import {
  coilAgentAssistCta,
  coilGraceUndoLabel,
  coilWaitingLine,
  coilWorkingHint,
  resolveCoilCompanion,
} from "../themes/copy";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import {
  CoilCardStampBadge,
  CoilCardStampMenuSub,
  CoilCardStampPickerButton,
} from "./CoilCardStamp";
import { useCoilThemeStore } from "../themes/themeStore";

export interface FatiaoProjectInfo {
  readonly label: string;
  readonly colorClassName: string;
  readonly project: EnvironmentProject | null;
}

export function fatiaoProjectInfo(
  card: Pick<FatiaoCard, "project" | "target" | "pendingDispatch">,
  projects: ReadonlyArray<EnvironmentProject>,
): FatiaoProjectInfo {
  const ownership = fatiaoCardOwnership(card);
  if (ownership === null) {
    return {
      label: "",
      colorClassName: "text-muted-foreground",
      project: null,
    };
  }
  const project =
    projects.find(
      (candidate) =>
        candidate.environmentId === ownership.environmentId && candidate.id === ownership.projectId,
    ) ?? null;
  const title = project?.title ?? ownership.projectTitle ?? String(ownership.projectId);
  return {
    label: title,
    colorClassName: fatiaoProjectColorClass(title, project),
    project,
  };
}

function statusToneClass(status: FatiaoCardStatus): string {
  switch (status.group) {
    case "working":
      return "text-primary";
    case "in_progress":
    case "review":
    case "completed":
      return "text-success-foreground";
    case "action":
    case "abnormal":
      return "text-warning-foreground";
    default:
      return "text-muted-foreground";
  }
}

function StatusIcon({
  status,
  shell,
}: {
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
}) {
  const className = "size-3.5 shrink-0";
  switch (status.group) {
    case "todo":
      return <CircleIcon aria-hidden className={className} />;
    case "in_progress":
      return <PlayIcon aria-hidden className={className} />;
    case "working":
      return <BotIcon aria-hidden className={className} />;
    case "action":
      return shell?.hasPendingApprovals ? (
        <TriangleAlertIcon aria-hidden className={className} />
      ) : (
        <MessageSquareTextIcon aria-hidden className={className} />
      );
    case "review":
      return <FileCheck2Icon aria-hidden className={className} />;
    case "abnormal":
      return <TriangleAlertIcon aria-hidden className={className} />;
    case "completed":
      return <CheckCircle2Icon aria-hidden className={className} />;
    case "cancelled":
      return <XCircleIcon aria-hidden className={className} />;
  }
}

export function fatiaoStatusText(
  card: Pick<FatiaoCard, "intent" | "decision">,
  status: FatiaoCardStatus,
  shell: EnvironmentThreadShell | null,
): ReactNode {
  switch (status.group) {
    case "todo":
      return status.hint === "pending_draft" ? <T>待发送</T> : <T>待办</T>;
    case "in_progress":
      return <T>进行中</T>;
    case "working":
      return <T>Agent 执行中</T>;
    case "action":
      if (shell?.hasPendingApprovals) return <T>等你审批</T>;
      if (shell?.hasPendingUserInput) return <T>等你回复</T>;
      if (shell?.pendingSubagentRequest != null) return <T>等子任务确认</T>;
      if ((shell?.pendingGuestMessageCount ?? 0) > 0) return <T>等你处理来宾消息</T>;
      if (shell?.hasActionableProposedPlan) return <T>待决定方案</T>;
      return <T>需要操作</T>;
    case "review":
      if (card.intent === "plan") return <T>待决定方案</T>;
      if (card.intent === "research") return <T>待决定</T>;
      return <T>待验收</T>;
    case "abnormal":
      if (status.hint === "reconcile") return <T>核对派发</T>;
      if (status.hint === "reconcile_round") return <T>核对轮次</T>;
      if (status.hint === "missing_thread") return <T>线程待核对</T>;
      if (status.hint === "later_conversation") return <T>有后续对话</T>;
      if (shell?.latestRun?.status === "failed") return <T>本轮失败</T>;
      if (shell?.latestRun?.status === "interrupted") return <T>已中断</T>;
      if (shell?.latestRun?.status === "cancelled") return <T>已取消</T>;
      if (shell?.latestRun?.status === "rolled_back") return <T>已回滚</T>;
      return <T>异常</T>;
    case "completed":
      return card.decision?.kind === "accepted" ? <T>已验收</T> : <T>已完成</T>;
    case "cancelled":
      return <T>已取消</T>;
  }
}

export function FatiaoStatusBadge({
  card,
  status,
  shell,
}: {
  readonly card: Pick<FatiaoCard, "intent" | "decision">;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
}) {
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const showWorkingAvatar =
    coilCompanion.isActive && (status.group === "in_progress" || status.group === "working");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium",
        statusToneClass(status),
      )}
    >
      {showWorkingAvatar ? (
        <CoilCompanionAvatar
          character={coilCompanion.companionCharacter}
          slot="working"
          size={16}
        />
      ) : (
        <StatusIcon status={status} shell={shell} />
      )}
      <span>{fatiaoStatusText(card, status, shell)}</span>
    </span>
  );
}

function StatusHint({ status }: { readonly status: FatiaoCardStatus }) {
  switch (status.hint) {
    case "offline":
      return <T>离线，显示上次状态</T>;
    case "syncing":
      return <T>同步中，显示上次状态</T>;
    case "missing_thread":
      return <T>原线程未在快照中，需核对</T>;
    case "later_conversation":
      return <T>原线程有新对话，需人工确认</T>;
    case "reconcile":
      return <T>结果未知，核对原线程后再处理</T>;
    case "reconcile_round":
      return <T>未找到本轮运行，请核对轮次</T>;
    case "pending_draft":
      return <T>已预填 T3 草稿，待发送</T>;
    default:
      return null;
  }
}

function cardSummary(
  card: FatiaoCard,
  status: FatiaoCardStatus,
  shell: EnvironmentThreadShell | null,
): string | null {
  if (status.group === "review") {
    if (!status.hasLaterConversation) {
      const latest = shell?.source.latestVisibleMessage;
      const message = latest?.text?.trim();
      if (message && latest?.role !== "user") return message;
    }
    return card.body.trim() || card.acceptance.trim() || null;
  }
  if (status.group === "action") {
    const message = shell?.source.latestVisibleMessage?.text?.trim();
    if (message) return message;
    return card.body.trim() || card.acceptance.trim() || null;
  }
  if (status.group === "abnormal") {
    const message = shell?.source.latestVisibleMessage?.text?.trim();
    if (message) return message;
    return card.body.trim() || card.acceptance.trim() || null;
  }
  if (status.group === "working") {
    return card.body.trim() || card.acceptance.trim() || null;
  }
  return card.body.trim() || card.acceptance.trim() || null;
}

export interface FatiaoCardPresentationProps {
  readonly card: FatiaoCard;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly projectOptions: ReadonlyArray<FatiaoProjectOption>;
  readonly todayIso: string;
  readonly variant: "board" | "list" | "overlay";
  readonly dragHandle?: ReactNode;
  readonly canMoveUp?: boolean;
  readonly canMoveDown?: boolean;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction?: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onComplete?: (cardId: string) => void;
  readonly onMoveRelative?: (cardId: string, direction: -1 | 1) => void;
  readonly onSetProgress?: (cardId: string, progress: FatiaoProgress) => void;
  readonly onSetPlannedDate?: (cardId: string, plannedDate: string | null) => void;
  readonly onSetProject?: (cardId: string, projectRef: FatiaoProjectRef | null) => void;
  readonly onSetManualOnly?: (cardId: string, manualOnly: boolean) => void;
  readonly onCancel?: (cardId: string) => void;
  readonly onReopen?: (cardId: string) => void;
  readonly onDispatch?: (cardId: string) => void;
  readonly onOpenThread?: (card: FatiaoCard) => void;
  readonly onDelete?: (cardId: string) => void;
}

export function FatiaoCardPresentation(props: FatiaoCardPresentationProps) {
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { card, status, shell, projects, projectOptions, variant, todayIso } = props;
  const project = fatiaoProjectInfo(card, projects);
  const ownership = fatiaoCardOwnership(card);
  const ownershipKey =
    ownership === null ? FATIAO_UNASSIGNED_PROJECT_KEY : fatiaoTargetKey(ownership);
  const summary = cardSummary(card, status, shell);
  const isEnded = isFatiaoEndedGroup(status.group);
  const plannedDate = card.plannedDate ?? null;
  const isTodayPlanned = plannedDate === todayIso;
  const hasSummary =
    (status.group === "action" ||
      status.group === "review" ||
      status.group === "abnormal" ||
      status.group === "working" ||
      status.hint !== null) &&
    summary !== null &&
    summary.length > 0;
  const canToggleProgress =
    card.deletedAt === null &&
    card.decision === null &&
    card.activeAttempt === null &&
    card.pendingDispatch === null &&
    (status.group === "todo" || status.group === "in_progress");
  const threadBound =
    card.activeAttempt !== null || card.threadBinding !== null || card.pendingDispatch !== null;
  const decision = card.decision;
  const cancelReason =
    decision?.kind === "cancelled" && decision.reason !== undefined ? decision.reason.trim() : "";
  const decisionAt = decision?.at ?? (isEnded ? card.updatedAt : null);
  const m = useMessages();
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const triggerCoilBubble = useCoilThemeStore((state) => state.triggerBubble);
  const cardStamps = useCoilThemeStore((state) => state.cardStamps);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;
  const coilWaiting =
    !isEnded && coilActive && (status.group === "action" || status.group === "review")
      ? coilWaitingLine(coilSettings, status.group, m)
      : null;
  const coilWorking =
    !isEnded && coilActive && status.group === "working"
      ? coilWorkingHint(coilSettings, card.intent, m)
      : null;
  const coilStatusNode =
    coilWaiting !== null || coilWorking !== null ? (
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {coilWaiting ?? coilWorking}
      </p>
    ) : null;
  const coilAssistLabel = coilActive ? coilAgentAssistCta(coilSettings, m) : gt`请 Agent 帮忙`;

  let leftSlot: ReactNode;
  if (
    !isEnded &&
    status.canCompleteManually &&
    (status.group === "todo" || status.group === "in_progress") &&
    props.onComplete !== undefined
  ) {
    leftSlot = (
      <Checkbox
        checked={false}
        aria-label={gt`完成 ${{ title: card.title }}`}
        onCheckedChange={(checked) => {
          if (checked) props.onComplete?.(card.id);
        }}
      />
    );
  } else if (status.group === "working") {
    leftSlot = coilActive ? (
      <CoilCompanionAvatar
        character={coilCompanion.companionCharacter}
        slot="working"
        size={20}
        label={gt`戳一下搭档`}
        onClick={() => triggerCoilBubble("poke")}
      />
    ) : (
      <SharedTooltipTrigger
        side="top"
        label={gt`查看进度`}
        render={
          <button
            type="button"
            aria-label={gt`查看进度`}
            onClick={() => props.onOpen(card.id)}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-primary transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <BotIcon aria-hidden className="size-4" />
      </SharedTooltipTrigger>
    );
  } else if (
    status.group === "action" ||
    status.group === "review" ||
    status.group === "abnormal"
  ) {
    if (coilActive && (status.group === "action" || status.group === "review")) {
      leftSlot = (
        <CoilCompanionAvatar
          character={coilCompanion.companionCharacter}
          slot="waiting"
          size={20}
          label={gt`戳一下搭档`}
          onClick={() => triggerCoilBubble("poke")}
        />
      );
    } else {
      const Icon =
        status.group === "action"
          ? MessageSquareTextIcon
          : status.group === "review"
            ? FileCheck2Icon
            : TriangleAlertIcon;
      leftSlot = (
        <Icon
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            status.group === "review" ? "text-success-foreground" : "text-warning-foreground",
          )}
        />
      );
    }
  } else if (status.group === "completed") {
    leftSlot = <CheckCircle2Icon aria-hidden className="size-4 shrink-0 text-success-foreground" />;
  } else if (status.group === "cancelled") {
    leftSlot = <XCircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  } else {
    leftSlot = <CircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  }

  const titleButton = (
    <button
      type="button"
      data-fatiao-card-open={card.id}
      onClick={() => props.onOpen(card.id)}
      dir={textDirection(card.title) ?? "auto"}
      className={cn(
        "min-w-0 rounded-sm text-left text-sm font-medium leading-snug hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        variant === "board" ? "line-clamp-2 break-words" : "truncate",
        isEnded ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {card.title}
    </button>
  );

  const microBadges = (
    <>
      {card.manualOnly === true ? (
        <SharedTooltipTrigger
          side="top"
          label={gt`仅自己处理`}
          render={
            <span
              aria-label={gt`仅自己处理`}
              role="img"
              className="inline-flex shrink-0 items-center text-muted-foreground/75"
            />
          }
        >
          <LockIcon aria-hidden className="size-3" />
        </SharedTooltipTrigger>
      ) : null}
      {card.adoptedPlan !== null && card.adoptedPlan !== undefined ? (
        <span className="inline-flex shrink-0 items-center rounded-full border border-success/25 bg-success/10 px-1.5 text-2xs font-medium text-success-foreground">
          <T>方案已定</T>
        </span>
      ) : null}
      {card.body.trim().length > 0 ? (
        <SharedTooltipTrigger
          side="top"
          label={gt`有补充说明`}
          render={
            <span
              aria-label={gt`有补充说明`}
              role="img"
              className="inline-flex shrink-0 items-center text-muted-foreground/75"
            />
          }
        >
          <FileTextIcon aria-hidden className="size-3" />
        </SharedTooltipTrigger>
      ) : null}
      {card.sourceRefs.length > 0 ? (
        <SharedTooltipTrigger
          side="top"
          label={gt`有来源摘录`}
          render={
            <span
              aria-label={gt`有来源摘录`}
              role="img"
              className="inline-flex shrink-0 items-center text-muted-foreground/75"
            />
          }
        >
          <Link2Icon aria-hidden className="size-3" />
        </SharedTooltipTrigger>
      ) : null}
    </>
  );

  const todayBadge =
    plannedDate !== null &&
    !isEnded &&
    variant !== "overlay" &&
    props.onSetPlannedDate !== undefined ? (
      <button
        type="button"
        aria-label={isTodayPlanned ? gt`移出今天` : gt`安排到今天`}
        onClick={() => props.onSetPlannedDate?.(card.id, isTodayPlanned ? null : todayIso)}
        className={cn(
          "inline-flex h-5 shrink-0 items-center rounded-full border px-1.5 text-2xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          plannedDate < todayIso
            ? "border-warning/40 bg-warning/20 text-warning-foreground hover:bg-warning/25"
            : isTodayPlanned
              ? "border-warning/30 bg-warning/15 text-warning-foreground hover:bg-warning/20"
              : "border-border/60 bg-muted/40 text-muted-foreground hover:bg-accent/50 hover:text-foreground",
        )}
      >
        {plannedDate < todayIso ? (
          <T>已过期</T>
        ) : isTodayPlanned ? (
          <T>今天</T>
        ) : (
          <span dir="ltr">{plannedDate.slice(5)}</span>
        )}
      </button>
    ) : null;

  const projectPillContent = (
    <>
      <span
        aria-hidden
        className={cn(
          "inline-block size-1.5 shrink-0 rounded-full bg-current",
          project.colorClassName,
        )}
      />
      <span
        className="truncate"
        dir={project.label.length > 0 ? (textDirection(project.label) ?? "auto") : undefined}
      >
        {project.label || <T>未分配</T>}
      </span>
    </>
  );

  const projectPill =
    variant === "overlay" || isEnded || props.onSetProject === undefined ? (
      <span className="inline-flex h-5 max-w-20 shrink-0 items-center gap-1 px-1 text-2xs font-medium text-muted-foreground sm:max-w-28">
        {projectPillContent}
      </span>
    ) : (
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              aria-label={gt`更改归属项目`}
              className="inline-flex h-5 max-w-20 shrink-0 items-center gap-1 rounded-full px-1 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:max-w-28"
            />
          }
        >
          {projectPillContent}
        </MenuTrigger>
        <MenuPopup align="end" side="bottom" width="content">
          <MenuItem onClick={() => props.onSetProject?.(card.id, null)}>
            <span
              aria-hidden
              className="inline-block size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
            />
            <MenuItemLabel>
              <T>未分配</T>
            </MenuItemLabel>
            {ownershipKey === FATIAO_UNASSIGNED_PROJECT_KEY ? (
              <CheckIcon aria-hidden className="ms-auto size-3.5" />
            ) : null}
          </MenuItem>
          {projectOptions.some((option) => !option.isUnassigned) ? <MenuSeparator /> : null}
          {projectOptions.map((option) =>
            option.isUnassigned ? null : (
              <MenuItem key={option.key} onClick={() => props.onSetProject?.(card.id, option.ref)}>
                <span
                  aria-hidden
                  className={cn(
                    "inline-block size-1.5 shrink-0 rounded-full bg-current",
                    option.colorClassName,
                  )}
                />
                <MenuItemLabel dir={textDirection(option.label) ?? "auto"}>
                  {option.label}
                </MenuItemLabel>
                {ownershipKey === option.key ? (
                  <CheckIcon aria-hidden className="ms-auto size-3.5" />
                ) : null}
              </MenuItem>
            ),
          )}
        </MenuPopup>
      </Menu>
    );

  const hoverQuickActions =
    variant === "overlay" ? null : (
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100 max-sm:hidden">
        {!isEnded && props.onSetPlannedDate !== undefined ? (
          <SharedTooltipTrigger
            side="top"
            label={isTodayPlanned ? gt`移出今天` : gt`安排到今天`}
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={isTodayPlanned ? gt`移出今天` : gt`安排到今天`}
                onClick={() => props.onSetPlannedDate?.(card.id, isTodayPlanned ? null : todayIso)}
              />
            }
          >
            <SunIcon aria-hidden />
          </SharedTooltipTrigger>
        ) : null}
        {!isEnded &&
        card.manualOnly !== true &&
        status.canDispatch &&
        props.onDispatch !== undefined ? (
          <SharedTooltipTrigger
            side="top"
            label={coilAssistLabel}
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={coilAssistLabel}
                onClick={() => props.onDispatch?.(card.id)}
              />
            }
          >
            <BotIcon aria-hidden />
          </SharedTooltipTrigger>
        ) : null}
        {coilActive && !isEnded && cardStamps[card.id] === undefined ? (
          <CoilCardStampPickerButton cardId={card.id} variant="ghost-muted" size="icon-xs" />
        ) : null}
      </div>
    );

  let contextualCta: ReactNode = null;
  if (!isEnded && props.onPrimaryAction !== undefined) {
    if (status.group === "todo" && status.hint === "pending_draft") {
      contextualCta = (
        <Button
          type="button"
          size="compact"
          variant="outline"
          onClick={() => props.onPrimaryAction?.(card, status)}
        >
          <T>打开草稿</T>
          <ArrowUpRightIcon aria-hidden />
        </Button>
      );
    } else if (status.group === "working") {
      contextualCta = (
        <Button
          type="button"
          size="compact"
          variant="ghost-muted"
          onClick={() => props.onPrimaryAction?.(card, status)}
        >
          <T>查看进度</T>
          <ChevronRightIcon aria-hidden />
        </Button>
      );
    } else if (status.group === "action") {
      contextualCta = (
        <Button
          type="button"
          size="compact"
          variant="outline"
          onClick={() => props.onPrimaryAction?.(card, status)}
        >
          <T>去 T3 处理</T>
          <ArrowUpRightIcon aria-hidden />
        </Button>
      );
    } else if (status.group === "review") {
      contextualCta = (
        <Button
          type="button"
          size="compact"
          variant="outline"
          onClick={() => props.onPrimaryAction?.(card, status)}
        >
          {card.intent === "plan" ? (
            <T>看方案</T>
          ) : card.intent === "research" ? (
            <T>看调研</T>
          ) : (
            <T>验收</T>
          )}
          <ChevronRightIcon aria-hidden />
        </Button>
      );
    } else if (status.group === "abnormal") {
      contextualCta = (
        <Button
          type="button"
          size="compact"
          variant="outline"
          onClick={() => props.onPrimaryAction?.(card, status)}
        >
          {status.hint === "reconcile" || card.pendingDispatch !== null ? (
            <T>核对派发</T>
          ) : (
            <T>核对</T>
          )}
          <ChevronRightIcon aria-hidden />
        </Button>
      );
    }
  }

  const endedTag =
    isEnded && decision !== null ? (
      <span
        className={cn(
          "inline-flex h-5 shrink-0 items-center rounded-full border px-1.5 text-2xs font-medium",
          decision.kind === "cancelled"
            ? "border-border/60 bg-muted/40 text-muted-foreground"
            : "border-success/25 bg-success/10 text-success-foreground",
        )}
      >
        {decision.kind === "accepted" ? (
          <T>已验收</T>
        ) : decision.kind === "cancelled" ? (
          <T>已取消</T>
        ) : (
          <T>已完成</T>
        )}
      </span>
    ) : null;

  const reopenButton =
    isEnded && status.canReopen && props.onReopen !== undefined ? (
      <span className="opacity-100 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
        <Button
          type="button"
          size="compact"
          variant="ghost-muted"
          onClick={() => props.onReopen?.(card.id)}
        >
          <RotateCcwIcon aria-hidden />
          <T>重开</T>
        </Button>
      </span>
    ) : null;

  const boardReopenButton =
    isEnded && status.canReopen && props.onReopen !== undefined ? (
      <Button
        type="button"
        size="icon-xs"
        variant="ghost-muted"
        aria-label={gt`重开`}
        onClick={() => props.onReopen?.(card.id)}
      >
        <RotateCcwIcon aria-hidden />
      </Button>
    ) : null;

  const boardQuickActionsVisible =
    !isEnded &&
    (props.onSetPlannedDate !== undefined ||
      (card.manualOnly !== true && status.canDispatch && props.onDispatch !== undefined) ||
      (coilActive && cardStamps[card.id] === undefined));

  const boardHoverPill =
    variant === "board" && (boardQuickActionsVisible || boardReopenButton !== null) ? (
      <div className="pointer-events-none absolute right-full top-1/2 me-1 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-card/95 px-1 py-0.5 opacity-0 shadow-xs ring-1 ring-border/60 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
        {boardQuickActionsVisible ? hoverQuickActions : null}
        {boardReopenButton}
      </div>
    ) : null;

  const menu =
    variant === "overlay" ? null : (
      <Menu>
        <MenuTrigger
          render={
            <Button type="button" size="icon-xs" variant="ghost-muted" aria-label={gt`更多操作`} />
          }
        >
          <MoreHorizontalIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end" side="bottom">
          {canToggleProgress && props.onSetProgress !== undefined ? (
            <MenuItem
              onClick={() =>
                props.onSetProgress?.(
                  card.id,
                  (card.progress ?? "todo") === "todo" ? "in_progress" : "todo",
                )
              }
            >
              <PlayIcon aria-hidden />
              <MenuItemLabel>
                {(card.progress ?? "todo") === "todo" ? <T>开始处理</T> : <T>移回待办</T>}
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {!isEnded && props.onSetPlannedDate !== undefined ? (
            <MenuItem
              onClick={() => props.onSetPlannedDate?.(card.id, isTodayPlanned ? null : todayIso)}
            >
              <SunIcon aria-hidden />
              <MenuItemLabel>{isTodayPlanned ? <T>移出今天</T> : <T>安排到今天</T>}</MenuItemLabel>
            </MenuItem>
          ) : null}
          {!isEnded && props.onSetManualOnly !== undefined ? (
            <MenuItem onClick={() => props.onSetManualOnly?.(card.id, card.manualOnly !== true)}>
              <LockIcon aria-hidden />
              <MenuItemLabel>
                {card.manualOnly === true ? <T>解除仅自己处理</T> : <T>标记仅自己处理</T>}
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {coilActive ? <CoilCardStampMenuSub cardId={card.id} /> : null}
          {!isEnded &&
          card.manualOnly !== true &&
          status.canDispatch &&
          props.onDispatch !== undefined ? (
            <MenuItem onClick={() => props.onDispatch?.(card.id)}>
              <BotIcon aria-hidden />
              <MenuItemLabel>{coilActive ? coilAssistLabel : <T>请 Agent 帮忙</T>}</MenuItemLabel>
            </MenuItem>
          ) : null}
          {threadBound && props.onOpenThread !== undefined ? (
            <MenuItem onClick={() => props.onOpenThread?.(card)}>
              <ExternalLinkIcon aria-hidden />
              <MenuItemLabel>
                <T>打开原线程</T>
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {isEnded && status.canReopen && props.onReopen !== undefined ? (
            <MenuItem onClick={() => props.onReopen?.(card.id)}>
              <RotateCcwIcon aria-hidden />
              <MenuItemLabel>
                <T>重开</T>
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {canToggleProgress && props.onMoveRelative !== undefined ? (
            <>
              <MenuSeparator />
              <MenuItem
                disabled={props.canMoveUp === false}
                onClick={() => props.onMoveRelative?.(card.id, -1)}
              >
                <ArrowUpIcon aria-hidden />
                <MenuItemLabel>
                  <T>上移</T>
                </MenuItemLabel>
              </MenuItem>
              <MenuItem
                disabled={props.canMoveDown === false}
                onClick={() => props.onMoveRelative?.(card.id, 1)}
              >
                <ArrowDownIcon aria-hidden />
                <MenuItemLabel>
                  <T>下移</T>
                </MenuItemLabel>
              </MenuItem>
            </>
          ) : null}
          {!isEnded && props.onCancel !== undefined ? (
            <>
              <MenuSeparator />
              <MenuItem
                onClick={() => {
                  if (status.canCancel) props.onCancel?.(card.id);
                  else props.onOpen(card.id);
                }}
              >
                <BanIcon aria-hidden />
                <MenuItemLabel>
                  <T>取消事项</T>
                </MenuItemLabel>
              </MenuItem>
            </>
          ) : null}
          {props.onDelete !== undefined ? (
            <>
              <MenuSeparator />
              <MenuItem variant="destructive" onClick={() => props.onDelete?.(card.id)}>
                <Trash2Icon aria-hidden />
                <MenuItemLabel>
                  <T>移入回收站</T>
                </MenuItemLabel>
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    );

  const summaryNode =
    hasSummary && summary !== null ? (
      <p
        dir={textDirection(summary) ?? "auto"}
        className={cn(
          "line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed",
          status.group === "action" || status.group === "abnormal"
            ? "text-foreground/80"
            : "text-muted-foreground",
        )}
      >
        {summary}
      </p>
    ) : null;

  const hintNode =
    status.hint !== null ? (
      <p className="text-2xs leading-4 text-warning-foreground">
        <StatusHint status={status} />
      </p>
    ) : null;

  const decisionTimeNode =
    isEnded && decisionAt !== null ? (
      <p className="text-2xs tabular-nums text-muted-foreground">
        {formatShortTimestamp(decisionAt, timestampFormat)}
      </p>
    ) : null;

  if (variant === "list") {
    return (
      <article
        className="group flex min-h-11 min-w-0 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/35"
        data-fatiao-card={card.id}
        data-level={status.group}
      >
        <div className="flex shrink-0 items-center">{leftSlot}</div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {titleButton}
            {microBadges}
          </div>
          {coilStatusNode}
          {summaryNode !== null ? <div className="mt-0.5">{summaryNode}</div> : null}
          {hintNode}
          {decisionTimeNode}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {hoverQuickActions}
          {reopenButton}
          {todayBadge}
          {projectPill}
          {contextualCta}
          {coilActive ? (
            <CoilCardStampBadge
              cardId={card.id}
              isOverdue={plannedDate !== null && plannedDate < todayIso}
              isEnded={isEnded}
              size="list"
            />
          ) : null}
          {endedTag}
          {cancelReason.length > 0 ? (
            <span
              className="max-w-28 truncate text-2xs text-muted-foreground"
              dir={textDirection(cancelReason) ?? "auto"}
            >
              {cancelReason}
            </span>
          ) : null}
          {menu}
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group flex min-w-0 flex-col gap-2 text-card-foreground",
        variant === "overlay"
          ? "w-[18rem] max-w-[80vw] rounded-xl border border-primary/40 bg-card p-3.5 shadow-lg"
          : "rounded-lg border border-border/75 bg-card p-3 shadow-2xs transition-[border-color,box-shadow] hover:border-border hover:shadow-xs",
      )}
      data-fatiao-card={card.id}
      data-level={status.group}
    >
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex shrink-0 items-center pt-0.5">{leftSlot}</div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {titleButton}
            {microBadges}
          </div>
          {coilStatusNode}
          {summaryNode !== null ? <div className="mt-1">{summaryNode}</div> : null}
          {hintNode}
          {decisionTimeNode}
        </div>
      </div>
      <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          {projectPill}
          {todayBadge}
          {variant === "board" && isEnded ? null : endedTag}
          {cancelReason.length > 0 ? (
            <span
              className="min-w-0 truncate text-2xs text-muted-foreground"
              dir={textDirection(cancelReason) ?? "auto"}
            >
              {cancelReason}
            </span>
          ) : null}
          {contextualCta}
        </div>
        <div className="relative flex shrink-0 items-center gap-0.5">
          {coilActive ? (
            <CoilCardStampBadge
              cardId={card.id}
              isOverdue={plannedDate !== null && plannedDate < todayIso}
              isEnded={isEnded}
              size="board"
            />
          ) : null}
          {props.dragHandle}
          {menu}
          {boardHoverPill}
        </div>
      </div>
    </article>
  );
}

export function FatiaoGraceRow(props: {
  readonly entry: FatiaoGraceEntry;
  readonly variant: "list" | "board";
  readonly onUndo: (cardId: string) => void;
}) {
  const { entry } = props;
  const m = useMessages();
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilGraceLabel =
    coilCompanion.isActive && entry.kind === "completed"
      ? coilGraceUndoLabel(coilSettings, m)
      : null;
  const coilCelebrate =
    coilGraceLabel !== null ? (
      <CoilCompanionAvatar
        character={coilCompanion.companionCharacter}
        slot="celebrate"
        size={22}
      />
    ) : null;
  const title = (
    <span
      className="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground line-through"
      dir={textDirection(entry.card.title) ?? "auto"}
    >
      {entry.card.title}
    </span>
  );
  const undoButton = (
    <Button
      type="button"
      size="compact"
      variant="ghost-muted"
      onClick={() => props.onUndo(entry.cardId)}
    >
      {coilGraceLabel ?? (entry.kind === "completed" ? <T>已完成 · 撤销</T> : <T>已取消 · 撤销</T>)}
    </Button>
  );
  if (props.variant === "board") {
    return (
      <article
        className="flex min-w-0 flex-col gap-2 rounded-lg border border-border/50 bg-muted/20 p-3"
        data-fatiao-grace={entry.cardId}
      >
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex shrink-0 items-center pt-0.5">
            {entry.kind === "completed" ? (
              <CheckboxMark checked />
            ) : (
              <XCircleIcon aria-hidden className="size-4 text-muted-foreground" />
            )}
          </span>
          {title}
        </div>
        <div className="flex items-center justify-end gap-1.5">
          {coilCelebrate}
          {undoButton}
        </div>
      </article>
    );
  }
  return (
    <article
      className="flex min-h-11 min-w-0 items-center gap-3 bg-muted/15 px-3 py-2.5"
      data-fatiao-grace={entry.cardId}
    >
      <span className="flex shrink-0 items-center">
        {entry.kind === "completed" ? (
          <CheckboxMark checked />
        ) : (
          <XCircleIcon aria-hidden className="size-4 text-muted-foreground" />
        )}
      </span>
      {title}
      {coilCelebrate}
      {undoButton}
    </article>
  );
}

export function FatiaoDragHandle(props: {
  readonly label: string;
  readonly attributes: DraggableAttributes;
  readonly listeners: DraggableSyntheticListeners | undefined;
  readonly setActivatorNodeRef?: (node: HTMLElement | null) => void;
}) {
  const { label, attributes, listeners, setActivatorNodeRef } = props;
  return (
    <Button
      ref={setActivatorNodeRef}
      type="button"
      size="icon-xs"
      variant="ghost-muted"
      className="touch-none"
      aria-label={label}
      {...attributes}
      {...listeners}
    >
      <GripVerticalIcon aria-hidden />
    </Button>
  );
}
