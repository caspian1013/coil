import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  FatiaoCard,
  FatiaoCardRecord,
  FatiaoLane,
  FatiaoTarget,
} from "@t3tools/shared/fatiaoStorage";
import { useNavigate } from "@tanstack/react-router";
import { useGT, T, Var } from "gt-react";
import {
  CircleCheckIcon,
  Columns3Icon,
  CornerDownLeftIcon,
  InboxIcon,
  LayersIcon,
  LayoutGridIcon,
  ListIcon,
  OrbitIcon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../../../components/ui/input-group";
import { Kbd } from "../../../components/ui/kbd";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { SidebarInset } from "../../../components/ui/sidebar";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { toastManager } from "../../../components/ui/toast";
import { stackedThreadToast } from "../../../components/ui/toastHelpers";
import { WorkspacePageContainer } from "../../../components/WorkspacePageContainer";
import { WorkspacePageHeader } from "../../../components/WorkspacePageHeader";
import { isElectron } from "../../../env";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { workspaceAreaProps } from "../../../lib/workspaceFocus";
import { useProjects } from "../../../state/entities";
import { FatiaoBoard } from "./FatiaoBoard";
import { FatiaoDataSetup } from "./FatiaoDataSetup";
import { FatiaoDetailSheet } from "./FatiaoDetailSheet";
import { FatiaoDispatchDialog } from "./FatiaoDispatchDialog";
import { FatiaoList, type FatiaoListGroup } from "./FatiaoList";
import { rankBetween, sortByRank } from "../ranks";
import type { FatiaoBoardLane, FatiaoCardStatus } from "../status";
import { isFatiaoMineGroup } from "../status";
import { useFatiaoCardStatuses } from "../useFatiao";
import { useFatiaoStore } from "../store";
import type { FatiaoDispatchResult } from "../store";
import type { SpringView } from "../springSearch";

function targetKey(environmentId: string, projectId: string): string {
  return JSON.stringify([environmentId, projectId]);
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

function cardTarget(card: FatiaoCard): FatiaoTarget | null {
  return card.pendingDispatch?.target ?? card.target;
}

function cardProjectKey(card: FatiaoCard): string {
  const target = cardTarget(card);
  return target === null ? "unassigned" : targetKey(target.environmentId, target.projectId);
}

function sortByActivity(records: ReadonlyArray<FatiaoCardRecord>): ReadonlyArray<FatiaoCardRecord> {
  return [...records].sort(
    (left, right) =>
      right.card.updatedAt.localeCompare(left.card.updatedAt) ||
      left.card.id.localeCompare(right.card.id),
  );
}

function NavTabs(props: {
  readonly view: SpringView;
  readonly mineCount: number;
  readonly onViewChange: (view: SpringView) => void;
  readonly narrow?: boolean;
}) {
  const gt = useGT();
  const items: ReadonlyArray<{
    readonly key: SpringView;
    readonly label: React.ReactNode;
    readonly icon: React.ReactNode;
  }> = [
    {
      key: "board",
      label: <T>看板</T>,
      icon: <Columns3Icon aria-hidden className="size-3.5" />,
    },
    {
      key: "mine",
      label: <T>等我</T>,
      icon: <InboxIcon aria-hidden className="size-3.5" />,
    },
    {
      key: "done",
      label: <T>已完成</T>,
      icon: <CircleCheckIcon aria-hidden className="size-3.5" />,
    },
  ];
  return (
    <nav
      aria-label={gt`视图`}
      className={
        props.narrow ? "grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" : "flex items-center gap-1"
      }
    >
      {items.map((item) => (
        <Button
          key={item.key}
          type="button"
          size="sm"
          variant={props.view === item.key ? "secondary" : "ghost"}
          aria-current={props.view === item.key ? "page" : undefined}
          onClick={() => props.onViewChange(item.key)}
        >
          {item.icon}
          {item.label}
          {item.key === "mine" && props.mineCount > 0 ? (
            <span className="min-w-4 rounded bg-primary/15 px-1 text-2xs font-semibold tabular-nums text-primary">
              {props.mineCount}
            </span>
          ) : null}
        </Button>
      ))}
    </nav>
  );
}

export function SpringPage(props: {
  readonly view: SpringView;
  readonly onViewChange: (view: SpringView) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects();
  const config = useFatiaoStore((state) => state.config);
  const cards = useFatiaoStore((state) => state.cards);
  const layout = useFatiaoStore((state) => state.layout);
  const setLayout = useFatiaoStore((state) => state.setLayout);
  const pendingQuickInput = useFatiaoStore((state) => state.pendingQuickInput);
  const setPendingQuickInput = useFatiaoStore((state) => state.setPendingQuickInput);
  const captureQuickIdea = useFatiaoStore((state) => state.captureQuickIdea);
  const moveCard = useFatiaoStore((state) => state.moveCard);
  const arrangeLane = useFatiaoStore((state) => state.arrangeLane);
  const deleteCard = useFatiaoStore((state) => state.deleteCard);
  const restoreDeletedCard = useFatiaoStore((state) => state.restoreDeletedCard);
  const { statuses, shellsByCardId } = useFatiaoCardStatuses();
  const isNarrow = useMediaQuery("(width <= 660px)");
  const [projectFilter, setProjectFilter] = useState("all");
  const [selectedMobileLane, setSelectedMobileLane] = useState<FatiaoBoardLane>("idea");
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [detailInitialEditing, setDetailInitialEditing] = useState(false);
  const [dispatchCardId, setDispatchCardId] = useState<string | null>(null);
  const [quickText, setQuickText] = useState(pendingQuickInput);
  const [splitCandidates, setSplitCandidates] = useState<{
    readonly lines: ReadonlyArray<string>;
  } | null>(null);
  const [doneQuery, setDoneQuery] = useState("");
  const quickInputRef = useRef<HTMLInputElement>(null);

  const projectOptions = (() => {
    const byKey = new Map<string, { readonly key: string; readonly title: string }>();
    for (const project of projects) {
      if (project.archivedAt !== null || project.isScratch === true) continue;
      if (
        config !== null &&
        project.environmentId === config.environmentId &&
        project.id === config.projectId
      ) {
        continue;
      }
      byKey.set(targetKey(project.environmentId, project.id), {
        key: targetKey(project.environmentId, project.id),
        title: project.title,
      });
    }
    for (const record of Object.values(cards)) {
      if (record.card.deletedAt !== null) continue;
      const target = cardTarget(record.card);
      if (target === null) continue;
      const key = targetKey(target.environmentId, target.projectId);
      if (byKey.has(key)) continue;
      byKey.set(key, {
        key,
        title:
          projects.find(
            (project) =>
              project.environmentId === target.environmentId && project.id === target.projectId,
          )?.title ??
          target.projectTitle ??
          String(target.projectId),
      });
    }
    return [...byKey.values()].sort((left, right) => left.title.localeCompare(right.title));
  })();
  const activeFilter =
    projectFilter === "all" ||
    projectFilter === "unassigned" ||
    projectOptions.some((option) => option.key === projectFilter)
      ? projectFilter
      : "all";

  const activeCards = Object.values(cards).filter((record) => record.card.deletedAt === null);
  const filteredCards = activeCards.filter((record) =>
    activeFilter === "all"
      ? true
      : activeFilter === "unassigned"
        ? cardProjectKey(record.card) === "unassigned"
        : cardProjectKey(record.card) === activeFilter,
  );
  const filteredMineCount = filteredCards.filter((record) => {
    const status = statuses.get(record.card.id);
    return status !== undefined && isFatiaoMineGroup(status.group);
  }).length;

  const lanes = (() => {
    const groups: {
      idea: FatiaoCardRecord[];
      ready: FatiaoCardRecord[];
      working: FatiaoCardRecord[];
      mine: FatiaoCardRecord[];
    } = { idea: [], ready: [], working: [], mine: [] };
    for (const record of filteredCards) {
      const status = statuses.get(record.card.id);
      if (status === undefined) continue;
      if (status.group === "idea") groups.idea.push(record);
      else if (status.group === "ready") groups.ready.push(record);
      else if (status.group === "working") groups.working.push(record);
      else if (isFatiaoMineGroup(status.group)) groups.mine.push(record);
    }
    return {
      idea: sortByRank(groups.idea.map((record) => record.card))
        .map((card) => cards[card.id]!)
        .filter((record) => record !== undefined),
      ready: sortByRank(groups.ready.map((record) => record.card))
        .map((card) => cards[card.id]!)
        .filter((record) => record !== undefined),
      working: sortByActivity(groups.working),
      mine: sortByActivity(groups.mine),
    };
  })();

  const mineGroups = (() => {
    const byGroup: Record<"action" | "review" | "abnormal", FatiaoCardRecord[]> = {
      action: [],
      review: [],
      abnormal: [],
    };
    for (const record of filteredCards) {
      const status = statuses.get(record.card.id);
      if (
        status?.group === "action" ||
        status?.group === "review" ||
        status?.group === "abnormal"
      ) {
        byGroup[status.group].push(record);
      }
    }
    return byGroup;
  })();

  const doneCards = (() => {
    const query = doneQuery.trim().toLocaleLowerCase();
    return sortByRank(
      filteredCards
        .filter((record) => statuses.get(record.card.id)?.group === "done")
        .map((record) => record.card),
    )
      .filter((card) => {
        if (query.length === 0) return true;
        const decision = card.decision;
        return [card.title, card.body, card.acceptance, decision?.scope, decision?.delivery]
          .filter((value): value is string => typeof value === "string")
          .some((value) => value.toLocaleLowerCase().includes(query));
      })
      .map((card) => cards[card.id]!)
      .filter((record) => record !== undefined);
  })();

  const showToast = (
    type: "info" | "success" | "warning" | "error",
    title: string,
    description?: string,
  ) => {
    toastManager.add(
      stackedThreadToast({
        type,
        title,
        ...(description === undefined ? {} : { description }),
      }),
    );
  };

  const openThread = (environmentId: EnvironmentId, threadId: ThreadId) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId },
    });
  };

  const openCard = (cardId: string, editing = false) => {
    setDetailInitialEditing(editing);
    setDetailCardId(cardId);
  };

  const handlePrimaryAction = (card: FatiaoCard, status: FatiaoCardStatus) => {
    if (status.group === "idea") {
      openCard(card.id, true);
      return;
    }
    if (status.group === "ready") {
      if (card.pendingDraft !== null) {
        void navigate({
          to: "/draft/$draftId",
          params: { draftId: card.pendingDraft.draftId },
        });
        return;
      }
      setDispatchCardId(card.id);
      return;
    }
    if (status.group === "action") {
      const environmentId = card.activeAttempt?.environmentId ?? card.threadBinding?.environmentId;
      const threadId = card.activeAttempt?.threadId ?? card.threadBinding?.threadId;
      if (environmentId !== undefined && threadId !== undefined) {
        openThread(environmentId, threadId);
        return;
      }
    }
    openCard(card.id);
  };

  const handleOpenThread = (card: FatiaoCard) => {
    const environmentId =
      card.activeAttempt?.environmentId ??
      card.threadBinding?.environmentId ??
      card.pendingDispatch?.target.environmentId;
    const threadId =
      card.activeAttempt?.threadId ??
      card.threadBinding?.threadId ??
      card.pendingDispatch?.threadId;
    if (environmentId !== undefined && threadId !== undefined) {
      openThread(environmentId, threadId);
    }
  };

  const handleDelete = (cardId: string) => {
    const card = useFatiaoStore.getState().cards[cardId]?.card;
    if (card === undefined) return;
    void deleteCard(cardId).then((result) => {
      if (!result.ok) {
        showToast("error", gt`删除失败`, result.message);
        return;
      }
      if (detailCardId === cardId) setDetailCardId(null);
      let toastId: ReturnType<typeof toastManager.add> | undefined;
      toastId = toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`已移到回收站`,
          description: card.title,
          timeout: 10_000,
          actionProps: {
            children: gt`撤销`,
            onClick: () => {
              void restoreDeletedCard(cardId).then((restored) => {
                if (!restored.ok) {
                  showToast("error", gt`恢复失败`, restored.message);
                  return;
                }
                if (toastId !== undefined) toastManager.close(toastId);
              });
            },
          },
        }),
      );
    });
  };

  const commitLaneOrder = (cardId: string, lane: FatiaoLane, newOrder: ReadonlyArray<string>) => {
    const index = newOrder.indexOf(cardId);
    if (index === -1) return;
    const previous = index > 0 ? cards[newOrder[index - 1]!] : undefined;
    const next = index < newOrder.length - 1 ? cards[newOrder[index + 1]!] : undefined;
    const rank = rankBetween(previous?.card.rank ?? null, next?.card.rank ?? null);
    if (rank === null) {
      void arrangeLane(lane, newOrder).then((result) => {
        if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
      });
      return;
    }
    void moveCard(cardId, lane, rank).then((result) => {
      if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
    });
  };

  const moveByMenu = (cardId: string, direction: -1 | 1) => {
    const card = cards[cardId]?.card;
    if (card === undefined) return;
    if (card.lane !== "idea" && card.lane !== "ready") return;
    const lane = card.lane;
    const current = (lane === "idea" ? lanes.idea : lanes.ready).map((record) => record.card.id);
    const index = current.indexOf(cardId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(targetIndex, 0, moved);
    commitLaneOrder(cardId, lane, next);
  };

  const moveToLaneByMenu = (cardId: string, targetLane: FatiaoLane) => {
    const card = cards[cardId]?.card;
    if (card === undefined || card.lane === targetLane) return;
    const targetRecords = targetLane === "idea" ? lanes.idea : lanes.ready;
    const next = [...targetRecords.map((record) => record.card.id), cardId];
    commitLaneOrder(cardId, targetLane, next);
  };

  const handleDispatchFinished = (cardId: string, result: FatiaoDispatchResult) => {
    const card = useFatiaoStore.getState().cards[cardId]?.card;
    if (result.ok) {
      const environmentId =
        card?.activeAttempt?.environmentId ?? card?.threadBinding?.environmentId;
      const threadId = result.threadId ?? card?.activeAttempt?.threadId;
      let toastId: ReturnType<typeof toastManager.add> | undefined;
      toastId = toastManager.add(
        stackedThreadToast({
          type: "success",
          title: gt`已发出`,
          description: card?.title,
          timeout: 10_000,
          actionProps: {
            children: gt`打开线程`,
            onClick: () => {
              if (environmentId !== undefined && threadId !== undefined) {
                openThread(environmentId, threadId);
              }
              if (toastId !== undefined) toastManager.close(toastId);
            },
          },
        }),
      );
      return;
    }
    if (result.outcomeUnknown === true) {
      showToast(
        "warning",
        gt`派发结果未知`,
        gt`已进入核对派发，不会自动重发。请打开卡片核对原线程。`,
      );
      return;
    }
    if (result.stage === "card_update" || result.stage === "attempt_update") {
      showToast("warning", gt`已发出，但卡片保存失败`, gt`请打开卡片核对派发。`);
      return;
    }
    showToast("error", gt`派发失败`, result.message);
  };

  const submitQuick = (split: boolean) => {
    const lines = split && splitCandidates !== null ? splitCandidates.lines : undefined;
    const value = quickText.trim();
    if ((lines === undefined || lines.length === 0) && value.length === 0) return;
    let target: FatiaoTarget | null = null;
    if (activeFilter !== "all" && activeFilter !== "unassigned") {
      const parsed = parseTargetKey(activeFilter);
      if (parsed !== null) {
        const project = projects.find(
          (candidate) =>
            candidate.environmentId === parsed.environmentId && candidate.id === parsed.projectId,
        );
        target = {
          environmentId: parsed.environmentId,
          projectId: parsed.projectId,
          ...(project ? { projectTitle: project.title } : {}),
        };
      }
    }
    void captureQuickIdea({
      text: value,
      target,
      ...(lines === undefined ? {} : { lines }),
    }).then((result) => {
      if (!result.ok) {
        const remaining = result.remainingText ?? value;
        setQuickText(remaining);
        setPendingQuickInput(remaining);
        setSplitCandidates(
          remaining.includes("\n") ? { lines: remaining.split(/\r?\n/).filter(Boolean) } : null,
        );
        showToast("warning", gt`还没有记下`, result.message);
        quickInputRef.current?.focus();
        return;
      }
      setQuickText("");
      setSplitCandidates(null);
      setPendingQuickInput("");
      quickInputRef.current?.focus();
      if (props.view !== "board") {
        let toastId: ReturnType<typeof toastManager.add> | undefined;
        toastId = toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`已记下`,
            description: gt`新卡片在「想法」里。`,
            timeout: 6_000,
            actionProps: {
              children: gt`去查看看板`,
              onClick: () => {
                props.onViewChange("board");
                if (toastId !== undefined) toastManager.close(toastId);
              },
            },
          }),
        );
      }
    });
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- binds the page-level slash shortcut to the quick capture input while no input or overlay owns focus
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (
        detailCardId !== null ||
        dispatchCardId !== null ||
        document.querySelector(
          '[data-slot="dialog-popup"], [data-slot="sheet-popup"], [data-slot="menu-popup"], [data-slot="select-popup"]',
        ) !== null
      ) {
        return;
      }
      event.preventDefault();
      quickInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailCardId, dispatchCardId]);

  const boardListGroups: ReadonlyArray<FatiaoListGroup> = [
    {
      key: "idea",
      title: <T>想法</T>,
      cards: lanes.idea,
    },
    {
      key: "ready",
      title: <T>待开工</T>,
      cards: lanes.ready,
    },
    {
      key: "working",
      title: <T>进行中</T>,
      cards: lanes.working,
    },
    {
      key: "mine",
      title: <T>等我</T>,
      cards: lanes.mine,
    },
  ];
  const mineListGroups: ReadonlyArray<FatiaoListGroup> = [
    {
      key: "action",
      title: (
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlertIcon aria-hidden className="size-3.5 text-warning-foreground" />
          <T>需要操作</T>
        </span>
      ),
      cards: sortByActivity(mineGroups.action),
    },
    {
      key: "review",
      title: (
        <span className="inline-flex items-center gap-1.5">
          <CircleCheckIcon aria-hidden className="size-3.5 text-success-foreground" />
          <T>待验收</T>
        </span>
      ),
      cards: sortByActivity(mineGroups.review),
    },
    {
      key: "abnormal",
      title: (
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlertIcon aria-hidden className="size-3.5 text-warning-foreground" />
          <T>异常</T>
        </span>
      ),
      cards: sortByActivity(mineGroups.abnormal),
    },
  ];
  const doneListGroups: ReadonlyArray<FatiaoListGroup> = [
    {
      key: "done",
      title: <T>已完成</T>,
      cards: doneCards,
    },
  ];

  const detailStatus = detailCardId === null ? undefined : statuses.get(detailCardId);
  const filteredEmpty =
    filteredCards.length === 0 && activeFilter !== "all" && activeCards.length > 0;

  const listActions = {
    statuses,
    shellsByCardId,
    projects,
    onOpen: (cardId: string) => openCard(cardId),
    onPrimaryAction: handlePrimaryAction,
    onMoveRelative: moveByMenu,
    onMoveToLane: moveToLaneByMenu,
    onDispatch: (cardId: string) => setDispatchCardId(cardId),
    onOpenThread: handleOpenThread,
    onDelete: handleDelete,
  };

  return (
    <SidebarInset
      {...workspaceAreaProps("spring", 1, gt`发条`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b bg-background">
          <div className="flex min-w-0 items-center gap-2">
            <OrbitIcon aria-hidden className="size-5 shrink-0 text-primary" />
            <h1 className="text-base font-semibold tracking-tight">
              <T>发条</T>
            </h1>
          </div>
          <div className="mx-1 hidden h-4 w-px bg-border sm:block" />
          <div className="hidden sm:flex">
            <NavTabs
              view={props.view}
              mineCount={filteredMineCount}
              onViewChange={props.onViewChange}
            />
          </div>
          <div className="min-w-0 flex-1" />
          <div className="flex min-w-0 items-center gap-1.5">
            <LayersIcon aria-hidden className="hidden size-4 text-muted-foreground sm:block" />
            <Select
              value={activeFilter}
              onValueChange={(value) => {
                if (value !== null) setProjectFilter(value);
              }}
            >
              <SelectTrigger size="sm" className="w-auto max-w-44" aria-label={gt`筛选项目`}>
                <SelectValue>
                  {activeFilter === "all"
                    ? gt`全部项目`
                    : activeFilter === "unassigned"
                      ? gt`未分配`
                      : (projectOptions.find((option) => option.key === activeFilter)?.title ??
                        gt`全部项目`)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end">
                <SelectItem value="all">
                  <T>全部项目</T>
                </SelectItem>
                <SelectItem value="unassigned">
                  <T>未分配</T>
                </SelectItem>
                {projectOptions.map((option) => (
                  <SelectItem key={option.key} value={option.key}>
                    {option.title}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        </WorkspacePageHeader>

        <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <WorkspacePageContainer width="expanded" className="min-h-full max-w-[1520px] gap-4">
            <div className="@container flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-3 sm:hidden">
                  <NavTabs
                    view={props.view}
                    mineCount={filteredMineCount}
                    onViewChange={props.onViewChange}
                    narrow
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form
                    className="flex min-w-0 flex-1 basis-64 items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitQuick(false);
                    }}
                  >
                    <InputGroup size="lg" className="min-w-0 flex-1">
                      <InputGroupAddon>
                        <PlusIcon aria-hidden className="size-4 text-primary" />
                      </InputGroupAddon>
                      <InputGroupInput
                        ref={quickInputRef}
                        value={quickText}
                        maxLength={180}
                        placeholder={gt`随手记个想法…`}
                        aria-label={gt`想法`}
                        autoComplete="off"
                        onChange={(event) => {
                          setQuickText(event.target.value);
                          setPendingQuickInput(event.target.value);
                          setSplitCandidates(null);
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            (event.nativeEvent.isComposing || event.keyCode === 229)
                          ) {
                            event.preventDefault();
                          }
                        }}
                        onPaste={(event) => {
                          const text = event.clipboardData.getData("text/plain");
                          const lines = text
                            .split(/\r?\n/)
                            .map((line) => line.trim())
                            .filter(Boolean);
                          if (lines.length > 1) {
                            event.preventDefault();
                            const joined = lines.join("  ");
                            setQuickText(joined);
                            setPendingQuickInput(joined);
                            setSplitCandidates({ lines });
                          } else {
                            setSplitCandidates(null);
                          }
                        }}
                      />
                      <InputGroupAddon align="inline-end" className="pointer-fine:flex hidden">
                        <Kbd>/</Kbd>
                      </InputGroupAddon>
                    </InputGroup>
                    {splitCandidates !== null ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => submitQuick(true)}
                      >
                        <Var>{splitCandidates.lines.length}</Var>
                        <T>条拆分</T>
                      </Button>
                    ) : null}
                    <Button type="submit" size="sm" disabled={quickText.trim().length === 0}>
                      <T>记下</T>
                      <CornerDownLeftIcon aria-hidden />
                    </Button>
                  </form>
                  {props.view === "board" ? (
                    <ToggleGroup
                      aria-label={gt`布局`}
                      size="sm"
                      value={[layout]}
                      onValueChange={(next) => {
                        const value = next[0];
                        if (value === "grid" || value === "list") setLayout(value);
                      }}
                    >
                      <Toggle value="grid" aria-label={gt`看板布局`}>
                        <LayoutGridIcon aria-hidden />
                      </Toggle>
                      <Toggle value="list" aria-label={gt`列表布局`}>
                        <ListIcon aria-hidden />
                      </Toggle>
                    </ToggleGroup>
                  ) : null}
                </div>
                {props.view === "done" ? (
                  <InputGroup className="max-w-sm">
                    <InputGroupAddon>
                      <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                      value={doneQuery}
                      onChange={(event) => setDoneQuery(event.target.value)}
                      placeholder={gt`搜索已验收卡片`}
                      aria-label={gt`搜索已验收卡片`}
                    />
                  </InputGroup>
                ) : null}
              </div>

              <FatiaoDataSetup />

              {filteredEmpty ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-8 text-sm text-muted-foreground">
                  <span>
                    <T>当前项目筛选下没有卡片。</T>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setProjectFilter("all")}
                  >
                    <T>查看全部项目</T>
                  </Button>
                </div>
              ) : props.view === "board" ? (
                layout === "grid" ? (
                  <FatiaoBoard
                    lanes={lanes}
                    statuses={statuses}
                    shellsByCardId={shellsByCardId}
                    projects={projects}
                    isNarrow={isNarrow}
                    selectedLane={selectedMobileLane}
                    onSelectLane={setSelectedMobileLane}
                    onOpen={(cardId) => openCard(cardId)}
                    onPrimaryAction={handlePrimaryAction}
                    onPreviewDispatch={(cardId) => setDispatchCardId(cardId)}
                    onMoveCard={(cardId, lane, rank) => {
                      void moveCard(cardId, lane, rank).then((result) => {
                        if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
                      });
                    }}
                    onRebalanceLane={(lane, orderedIds) => {
                      void arrangeLane(lane, orderedIds).then((result) => {
                        if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
                      });
                    }}
                    onDelete={handleDelete}
                    onOpenThread={handleOpenThread}
                    onDispatch={(cardId) => setDispatchCardId(cardId)}
                  />
                ) : boardListGroups.some((group) => group.cards.length > 0) ? (
                  <FatiaoList groups={boardListGroups} {...listActions} />
                ) : (
                  <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                    <T>还没有卡片，从上方记一条。</T>
                  </div>
                )
              ) : props.view === "mine" ? (
                mineListGroups.some((group) => group.cards.length > 0) ? (
                  <FatiaoList groups={mineListGroups} {...listActions} />
                ) : (
                  <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                    <T>都处理完了。</T>
                  </div>
                )
              ) : doneCards.length > 0 ? (
                <FatiaoList groups={doneListGroups} {...listActions} />
              ) : (
                <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                  {doneQuery.trim().length > 0 ? (
                    <T>没有匹配的已验收卡片。</T>
                  ) : (
                    <T>还没有验收记录。</T>
                  )}
                </div>
              )}
            </div>
          </WorkspacePageContainer>
        </div>
      </div>

      {detailCardId !== null && detailStatus !== undefined ? (
        <FatiaoDetailSheet
          key={detailCardId}
          cardId={detailCardId}
          status={detailStatus}
          shell={shellsByCardId.get(detailCardId) ?? null}
          initialEditing={detailInitialEditing}
          onClose={() => setDetailCardId(null)}
          onOpenDispatch={(cardId) => {
            setDetailCardId(null);
            setDispatchCardId(cardId);
          }}
          onOpenThread={(environmentId, threadId) =>
            openThread(environmentId, threadId as ThreadId)
          }
          onOpenDraft={(draftId) => {
            setDetailCardId(null);
            void navigate({ to: "/draft/$draftId", params: { draftId } });
          }}
          onDelete={handleDelete}
        />
      ) : null}

      {dispatchCardId !== null ? (
        <FatiaoDispatchDialog
          key={dispatchCardId}
          cardId={dispatchCardId}
          onClose={() => setDispatchCardId(null)}
          onFinished={(result) => handleDispatchFinished(dispatchCardId, result)}
        />
      ) : null}
    </SidebarInset>
  );
}
