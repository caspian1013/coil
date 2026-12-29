import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import { useGT, T } from "gt-react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BotIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CircleIcon,
  ExternalLinkIcon,
  FileCheck2Icon,
  FolderIcon,
  GripVerticalIcon,
  MessageSquareTextIcon,
  MoreHorizontalIcon,
  PencilLineIcon,
  PlayIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { FatiaoCard, FatiaoLane } from "@t3tools/shared/fatiaoStorage";
import type { ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { useClientSettings } from "../../../hooks/useSettings";
import { PROJECT_ICON_COLORS } from "../../../projectIconColors";
import { deriveProjectIdentity } from "../../../projectIdentity";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import type { FatiaoCardStatus } from "../status";

export interface FatiaoProjectInfo {
  readonly label: string;
  readonly colorClassName: string;
  readonly project: EnvironmentProject | null;
}

export function fatiaoProjectInfo(
  card: Pick<FatiaoCard, "target" | "pendingDispatch">,
  projects: ReadonlyArray<EnvironmentProject>,
): FatiaoProjectInfo {
  const target = card.pendingDispatch?.target ?? card.target;
  if (target === null) {
    return {
      label: "",
      colorClassName: "text-muted-foreground",
      project: null,
    };
  }
  const project =
    projects.find(
      (candidate) =>
        candidate.environmentId === target.environmentId && candidate.id === target.projectId,
    ) ?? null;
  const title = project?.title ?? target.projectTitle ?? String(target.projectId);
  const identity = deriveProjectIdentity(title);
  const iconColor =
    project?.projectIcon !== null &&
    project?.projectIcon !== undefined &&
    project.projectIcon.kind !== "emoji"
      ? project.projectIcon.color
      : identity.color;
  const color = PROJECT_ICON_COLORS.find((entry) => entry.value === iconColor);
  return {
    label: title,
    colorClassName: color?.className ?? "text-muted-foreground",
    project,
  };
}

function statusToneClass(status: FatiaoCardStatus): string {
  switch (status.group) {
    case "working":
    case "review":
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
  status: FatiaoCardStatus;
  shell: EnvironmentThreadShell | null;
}) {
  const className = "size-3.5 shrink-0";
  switch (status.group) {
    case "idea":
      return <PencilLineIcon aria-hidden className={className} />;
    case "ready":
      return <CircleIcon aria-hidden className={className} />;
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
    case "done":
      return <CheckCircle2Icon aria-hidden className={className} />;
  }
}

function StatusText({
  status,
  shell,
}: {
  status: FatiaoCardStatus;
  shell: EnvironmentThreadShell | null;
}) {
  switch (status.group) {
    case "idea":
      return <T>草稿</T>;
    case "ready":
      return status.hint === "pending_draft" ? <T>待发送</T> : <T>可派发</T>;
    case "working":
      return <T>进行中</T>;
    case "action":
      if (shell?.hasPendingApprovals) return <T>等你审批</T>;
      if (shell?.hasPendingUserInput) return <T>等你回复</T>;
      if (shell?.pendingSubagentRequest != null) return <T>等子任务确认</T>;
      if ((shell?.pendingGuestMessageCount ?? 0) > 0) return <T>等你处理来宾消息</T>;
      if (shell?.hasActionableProposedPlan) return <T>待决定方案</T>;
      return <T>需要操作</T>;
    case "review":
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
    case "done":
      return <T>已验收</T>;
  }
}

export function FatiaoStatusBadge({
  status,
  shell,
}: {
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium ${statusToneClass(status)}`}
    >
      <StatusIcon status={status} shell={shell} />
      <StatusText status={status} shell={shell} />
    </span>
  );
}

function StatusHint({ status }: { status: FatiaoCardStatus }) {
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
): string {
  if (status.group === "review") {
    if (!status.hasLaterConversation) {
      const latest = shell?.source.latestVisibleMessage;
      const message = latest?.text?.trim();
      if (message && latest?.role !== "user") return message;
    }
    return card.body || card.acceptance;
  }
  if (status.group === "action") {
    const message = shell?.source.latestVisibleMessage?.text?.trim();
    if (message) return message;
    return card.body || card.acceptance;
  }
  return card.body || card.acceptance;
}

export function fatiaoPrimaryActionLabel(
  status: FatiaoCardStatus,
): "edit" | "dispatch" | "view" | "handle" | "review" | "reconcile" | "detail" {
  switch (status.group) {
    case "idea":
      return "edit";
    case "ready":
      return "dispatch";
    case "working":
      return "view";
    case "action":
      return "handle";
    case "review":
      return "review";
    case "abnormal":
      return "reconcile";
    case "done":
      return "detail";
  }
}

export interface FatiaoCardPresentationProps {
  readonly card: FatiaoCard;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly variant: "board" | "list" | "overlay";
  readonly dragHandle?: ReactNode;
  readonly canMoveUp?: boolean;
  readonly canMoveDown?: boolean;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onMoveRelative?: (cardId: string, direction: -1 | 1) => void;
  readonly onMoveToLane?: (cardId: string, lane: FatiaoLane) => void;
  readonly onDispatch?: (cardId: string) => void;
  readonly onOpenThread?: (card: FatiaoCard) => void;
  readonly onDelete?: (cardId: string) => void;
  readonly overlay?: boolean;
}

export function FatiaoCardPresentation(props: FatiaoCardPresentationProps) {
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { card, status, shell, projects, variant } = props;
  const project = fatiaoProjectInfo(card, projects);
  const summary = cardSummary(card, status, shell);
  const actionKind = fatiaoPrimaryActionLabel(status);
  const tone = statusToneClass(status);
  const canReorder =
    card.deletedAt === null &&
    card.decision === null &&
    card.activeAttempt === null &&
    card.pendingDispatch === null &&
    (card.lane === "idea" || card.lane === "ready");
  const showTimestamp = status.group === "idea" || status.group === "ready" || status.hint !== null;

  const actionLabel =
    actionKind === "edit" ? (
      <T>安排</T>
    ) : actionKind === "dispatch" ? (
      status.hint === "pending_draft" ? (
        <T>打开草稿</T>
      ) : (
        <T>派发</T>
      )
    ) : actionKind === "view" ? (
      <T>查看</T>
    ) : actionKind === "handle" ? (
      <T>去处理</T>
    ) : actionKind === "review" ? (
      <T>验收</T>
    ) : actionKind === "reconcile" ? (
      status.hint === "reconcile" ? (
        <T>核对派发</T>
      ) : (
        <T>核对</T>
      )
    ) : (
      <T>详情</T>
    );
  const ActionIcon =
    actionKind === "edit"
      ? ArrowRightIcon
      : actionKind === "dispatch"
        ? PlayIcon
        : actionKind === "handle"
          ? ChevronRightIcon
          : actionKind === "review"
            ? CheckCircle2Icon
            : actionKind === "detail"
              ? ChevronRightIcon
              : ArrowUpRightIcon;

  const menu =
    variant !== "overlay" &&
    (canReorder || status.group !== "done" || card.activeAttempt !== null) ? (
      <Menu>
        <MenuTrigger
          render={
            <Button
              type="button"
              size="icon-micro"
              variant="ghost-muted"
              aria-label={gt`更多操作`}
            />
          }
        >
          <MoreHorizontalIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end">
          {canReorder && props.onMoveRelative ? (
            <>
              <MenuItem
                disabled={props.canMoveUp === false}
                onClick={() => props.onMoveRelative?.(card.id, -1)}
              >
                <MenuItemLabel>
                  <T>上移</T>
                </MenuItemLabel>
              </MenuItem>
              <MenuItem
                disabled={props.canMoveDown === false}
                onClick={() => props.onMoveRelative?.(card.id, 1)}
              >
                <MenuItemLabel>
                  <T>下移</T>
                </MenuItemLabel>
              </MenuItem>
              <MenuSeparator />
              {card.lane === "idea" ? (
                <MenuItem onClick={() => props.onMoveToLane?.(card.id, "ready")}>
                  <MenuItemLabel>
                    <T>移到待开工</T>
                  </MenuItemLabel>
                </MenuItem>
              ) : (
                <MenuItem onClick={() => props.onMoveToLane?.(card.id, "idea")}>
                  <MenuItemLabel>
                    <T>移回想法</T>
                  </MenuItemLabel>
                </MenuItem>
              )}
            </>
          ) : null}
          {status.group === "ready" && props.onDispatch ? (
            <MenuItem onClick={() => props.onDispatch?.(card.id)}>
              <MenuItemLabel>
                <T>派发</T>
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {props.onOpenThread && (card.activeAttempt !== null || card.threadBinding !== null) ? (
            <MenuItem onClick={() => props.onOpenThread?.(card)}>
              <ExternalLinkIcon aria-hidden />
              <MenuItemLabel>
                <T>打开原线程</T>
              </MenuItemLabel>
            </MenuItem>
          ) : null}
          {props.onDelete ? (
            <>
              <MenuSeparator />
              <MenuItem onClick={() => props.onDelete?.(card.id)}>
                <Trash2Icon aria-hidden />
                <MenuItemLabel>
                  <T>移入回收站</T>
                </MenuItemLabel>
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    ) : null;

  const meta = (
    <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <FolderIcon aria-hidden className={`size-3.5 shrink-0 ${project.colorClassName}`} />
      <span
        className="min-w-0 truncate"
        dir={project.label ? textDirection(project.label) : undefined}
      >
        {project.label || <T>未分配</T>}
      </span>
      {variant !== "list" ? <span className="flex-1" /> : null}
      {card.round > 0 ? (
        <span className="shrink-0 text-2xs font-normal tabular-nums text-muted-foreground">
          {gt`第 ${{ round: card.round }} 轮`}
        </span>
      ) : null}
      {variant !== "list" ? props.dragHandle : null}
      {variant !== "list" ? menu : null}
    </div>
  );

  const title = (
    <button
      type="button"
      data-fatiao-card-open={card.id}
      onClick={() => props.onOpen(card.id)}
      dir={textDirection(card.title) ?? "auto"}
      className="block w-full rounded-sm text-left text-base font-semibold leading-relaxed break-words hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {card.title}
    </button>
  );

  const summaryNode =
    summary.length > 0 ? (
      <p
        dir={textDirection(summary) ?? "auto"}
        className={
          status.group === "review" || status.group === "action"
            ? "line-clamp-3 rounded-md bg-muted/60 px-2 py-1.5 text-sm leading-relaxed text-foreground break-words"
            : "line-clamp-2 text-sm leading-relaxed text-muted-foreground break-words"
        }
      >
        {summary}
      </p>
    ) : null;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-medium ${tone}`}>
        <StatusIcon status={status} shell={shell} />
        <span className="truncate">
          <StatusText status={status} shell={shell} />
        </span>
        {showTimestamp ? (
          <span className="shrink-0 font-normal tabular-nums text-muted-foreground">
            {formatShortTimestamp(card.updatedAt, timestampFormat)}
          </span>
        ) : null}
      </span>
      <Button
        type="button"
        size="compact"
        variant="ghost"
        onClick={() => props.onPrimaryAction(card, status)}
      >
        {actionLabel}
        <ActionIcon aria-hidden />
      </Button>
    </div>
  );

  const hintNode =
    status.hint !== null ? (
      <p className="text-2xs leading-4 text-warning-foreground">
        <StatusHint status={status} />
      </p>
    ) : null;

  if (variant === "list") {
    return (
      <article
        className="grid min-w-0 grid-cols-[116px_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border px-2 py-3 transition-colors hover:bg-muted/40 max-[660px]:grid-cols-1 max-[660px]:gap-y-2"
        data-fatiao-card={card.id}
      >
        <div className="min-w-0 max-[660px]:flex max-[660px]:items-center max-[660px]:justify-between">
          {meta}
        </div>
        <div className="min-w-0">
          {title}
          {summaryNode ? <div className="mt-1">{summaryNode}</div> : null}
          {hintNode}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-3 max-[660px]:justify-between">
          {footer}
          {menu}
        </div>
      </article>
    );
  }

  return (
    <article
      className={
        variant === "overlay"
          ? "flex w-[18rem] max-w-[80vw] flex-col gap-2 rounded-xl border border-primary/40 bg-card p-3.5 text-card-foreground shadow-lg"
          : "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3.5 text-card-foreground shadow-xs transition-[border-color,box-shadow] hover:border-primary/35 hover:shadow-sm"
      }
      data-fatiao-card={card.id}
      data-level={status.group}
    >
      {meta}
      <div className="mt-0.5">
        {title}
        {summaryNode ? <div className="mt-1">{summaryNode}</div> : null}
        {hintNode}
      </div>
      <div className="mt-1">{footer}</div>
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
      size="icon-micro"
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
