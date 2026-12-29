import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  FatiaoAdoptedPlan,
  FatiaoCard,
  FatiaoCardRecord,
  FatiaoIntent,
  FatiaoProgress,
  FatiaoProjectRef,
} from "@t3tools/shared/fatiaoStorage";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages, T, Var } from "gt-react";
import {
  ChevronRightIcon,
  CircleDotIcon,
  CircleIcon,
  FileCheck2Icon,
  InboxIcon,
  LayoutGridIcon,
  ListIcon,
  MessageSquareTextIcon,
  SearchIcon,
  Settings2Icon,
  SunIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../../../components/ui/input-group";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { SidebarInset } from "../../../components/ui/sidebar";
import { Spinner } from "../../../components/ui/spinner";
import { toastManager } from "../../../components/ui/toast";
import { stackedThreadToast } from "../../../components/ui/toastHelpers";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { WorkspacePageHeader } from "../../../components/WorkspacePageHeader";
import { isElectron } from "../../../env";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { cn } from "../../../lib/utils";
import { workspaceAreaProps } from "../../../lib/workspaceFocus";
import { useProjects } from "../../../state/entities";
import { textDirection } from "../../../textDirection";
import type { FatiaoGraceEntry } from "../grace";
import {
  FATIAO_UNASSIGNED_PROJECT_KEY,
  buildFatiaoProjectOptions,
  fatiaoCardOwnership,
  fatiaoTargetKey,
  type FatiaoProjectOption,
} from "../projectOptions";
import { rankBetween, sortByRank } from "../ranks";
import type { SpringView } from "../springSearch";
import {
  boardColumnOfGroup,
  isFatiaoEndedGroup,
  isFatiaoMineGroup,
  isPlannedForTodayOrOverdue,
  localTodayIsoDate,
  type FatiaoBoardColumn,
  type FatiaoCardStatus,
} from "../status";
import { useFatiaoStore, type FatiaoDispatchResult, type FatiaoUndoSnapshot } from "../store";
import {
  coilDispatchBubble,
  coilEmptyStateTitle,
  coilTimeOfDayGreeting,
  resolveCoilCompanion,
} from "../themes/copy";
import { CoilCoupleIllustration } from "../themes/luluLumeiArt";
import { readCoilLastGreetingDate, writeCoilLastGreetingDate } from "../themes/themePersistence";
import { useCoilThemeStore } from "../themes/themeStore";
import { useFatiaoCardStatuses } from "../useFatiao";
import { useLocalTodayIso } from "../useLocalToday";
import { CoilCompanionPill } from "./CoilCompanionPill";
import { CoilCompanionStage } from "./CoilCompanionStage";
import { CoilIcon } from "./CoilIcon";
import { CoilOrangeNestDialog } from "./CoilOrangeNestDialog";
import { CoilSpeechBubble } from "./CoilSpeechBubble";
import { FatiaoBoard } from "./FatiaoBoard";
import { FatiaoDetailSheet } from "./FatiaoDetailSheet";
import { FatiaoDispatchDialog } from "./FatiaoDispatchDialog";
import { FatiaoList, type FatiaoListGroup } from "./FatiaoList";
import { FatiaoQuickComposer } from "./FatiaoQuickComposer";
import { FatiaoSettingsDialog } from "./FatiaoSettingsDialog";

const OPEN_OVERLAY_SELECTOR =
  '[data-slot="dialog-popup"], [data-slot="sheet-popup"], [data-slot="menu-popup"], [data-slot="select-popup"]';

function hasOpenOverlay(): boolean {
  return document.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

function sortByActivity(records: ReadonlyArray<FatiaoCardRecord>): ReadonlyArray<FatiaoCardRecord> {
  return [...records].sort(
    (left, right) =>
      right.card.updatedAt.localeCompare(left.card.updatedAt) ||
      left.card.id.localeCompare(right.card.id),
  );
}

function isManualMoveableStatus(status: FatiaoCardStatus): boolean {
  return status.group === "todo" || status.group === "in_progress";
}

function NavTabs(props: {
  readonly view: SpringView;
  readonly openCount: number;
  readonly mineCount: number;
  readonly onViewChange: (view: SpringView) => void;
}) {
  const gt = useGT();
  const tabs: ReadonlyArray<{
    readonly key: SpringView;
    readonly label: ReactNode;
    readonly count?: number;
    readonly primaryBadge?: boolean;
  }> = [
    { key: "tasks", label: <T>我的事项</T>, count: props.openCount },
    { key: "mine", label: <T>等我</T>, count: props.mineCount, primaryBadge: true },
    { key: "ended", label: <T>已结束</T> },
  ];
  return (
    <nav aria-label={gt`视图`} className="flex min-w-0 items-center gap-0.5">
      {tabs.map((tab) => {
        const active = props.view === tab.key;
        const showCount = tab.count !== undefined && tab.count > 0;
        return (
          <button
            key={tab.key}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => props.onViewChange(tab.key)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active
                ? "bg-accent/70 text-foreground"
                : "text-muted-foreground hover:bg-accent/40 hover:text-foreground",
            )}
          >
            <span>{tab.label}</span>
            {showCount ? (
              tab.primaryBadge === true ? (
                <span className="min-w-4 rounded bg-primary/15 px-1 text-center text-2xs font-semibold tabular-nums text-primary">
                  {tab.count}
                </span>
              ) : (
                <span className="text-2xs tabular-nums text-muted-foreground">{tab.count}</span>
              )
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

function FilterPill(props: {
  readonly active: boolean;
  readonly count: number;
  readonly label: ReactNode;
  readonly icon?: ReactNode;
  readonly tone?: "default" | "warning";
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      onClick={props.onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.active
          ? props.tone === "warning"
            ? "border-warning/30 bg-warning/15 text-warning-foreground"
            : "border-border/70 bg-accent/70 text-foreground"
          : "border-transparent text-muted-foreground hover:bg-accent/40 hover:text-foreground",
      )}
    >
      {props.icon}
      <span>{props.label}</span>
      <span className="text-2xs tabular-nums opacity-70">{props.count}</span>
    </button>
  );
}

function ProjectSelectValue({ option }: { readonly option: FatiaoProjectOption | null }) {
  if (option === null || option.isUnassigned) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          aria-hidden
          className={cn(
            "inline-block size-1.5 shrink-0 rounded-full bg-current",
            option?.colorClassName ?? "text-muted-foreground/60",
          )}
        />
        <span className="truncate">
          <T>未分配</T>
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span
        aria-hidden
        className={cn(
          "inline-block size-1.5 shrink-0 rounded-full bg-current",
          option.colorClassName,
        )}
      />
      <span className="truncate" dir={textDirection(option.label) ?? "auto"}>
        {option.label}
      </span>
    </span>
  );
}

export interface SpringPageProps {
  readonly view: SpringView;
  readonly onViewChange: (view: SpringView) => void;
}

export function SpringPage(props: SpringPageProps) {
  return <FatiaoPageContent key={props.view} {...props} />;
}

function FatiaoPageContent(props: SpringPageProps) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const projects = useProjects();
  const todayIso = useLocalTodayIso();
  const isNarrow = useMediaQuery("(width <= 660px)");

  const config = useFatiaoStore((state) => state.config);
  const storageMode = useFatiaoStore((state) => state.storageMode);
  const configStatus = useFatiaoStore((state) => state.configStatus);
  const configError = useFatiaoStore((state) => state.configError);
  const scanError = useFatiaoStore((state) => state.scanError);
  const issues = useFatiaoStore((state) => state.issues);
  const metaIssue = useFatiaoStore((state) => state.metaIssue);
  const pendingCaptures = useFatiaoStore((state) => state.pendingCaptures);
  const cards = useFatiaoStore((state) => state.cards);
  const layout = useFatiaoStore((state) => state.layout);
  const pendingQuickInput = useFatiaoStore((state) => state.pendingQuickInput);
  const setLayout = useFatiaoStore((state) => state.setLayout);
  const setPendingQuickInput = useFatiaoStore((state) => state.setPendingQuickInput);
  const captureQuickIdea = useFatiaoStore((state) => state.captureQuickIdea);
  const completeCardManually = useFatiaoStore((state) => state.completeCardManually);
  const cancelCard = useFatiaoStore((state) => state.cancelCard);
  const undoCardDecision = useFatiaoStore((state) => state.undoCardDecision);
  const setCardProgress = useFatiaoStore((state) => state.setCardProgress);
  const arrangeProgressGroup = useFatiaoStore((state) => state.arrangeProgressGroup);
  const setCardProject = useFatiaoStore((state) => state.setCardProject);
  const setCardPlannedDate = useFatiaoStore((state) => state.setCardPlannedDate);
  const setCardManualOnly = useFatiaoStore((state) => state.setCardManualOnly);
  const deleteCard = useFatiaoStore((state) => state.deleteCard);
  const restoreDeletedCard = useFatiaoStore((state) => state.restoreDeletedCard);
  const reopenCard = useFatiaoStore((state) => state.reopenCard);
  const savePendingCapture = useFatiaoStore((state) => state.savePendingCapture);
  const { statuses, shellsByCardId } = useFatiaoCardStatuses();

  const coilSettings = useCoilThemeStore((state) => state.settings);
  const coilDailyOranges = useCoilThemeStore((state) => state.dailyOranges);
  const coilWallet = useCoilThemeStore((state) => state.wallet);
  const syncCoilDailyOranges = useCoilThemeStore((state) => state.syncDailyOranges);
  const seedTodayOrangesIfFresh = useCoilThemeStore((state) => state.seedTodayOrangesIfFresh);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;
  const coilOrangesToday = coilDailyOranges.date === todayIso ? coilDailyOranges.count : 0;

  const [projectFilter, setProjectFilter] = useState("all");
  const [quickFilter, setQuickFilter] = useState<"all" | "today" | "unassigned">("all");
  const [composerToday, setComposerToday] = useState(false);
  const [composerProjectOverride, setComposerProjectOverride] = useState<string | null>(null);
  const [quickText, setQuickText] = useState(pendingQuickInput);
  const [splitCandidates, setSplitCandidates] = useState<ReadonlyArray<string> | null>(null);
  const [selectedMobileLane, setSelectedMobileLane] = useState<FatiaoBoardColumn>("todo");
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [detailInitialEditing, setDetailInitialEditing] = useState(false);
  const [dispatchRequest, setDispatchRequest] = useState<{
    readonly cardId: string;
    readonly initialIntent?: FatiaoIntent;
    readonly adoptedPlan?: FatiaoAdoptedPlan | null;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [orangeNestOpen, setOrangeNestOpen] = useState(false);
  const [endedFilter, setEndedFilter] = useState<"completed" | "cancelled" | "all">("completed");
  const [doneQuery, setDoneQuery] = useState("");
  const [graceEntries, setGraceEntries] = useState<Readonly<Record<string, FatiaoGraceEntry>>>({});
  const [pendingBusy, setPendingBusy] = useState(false);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const graceTimersRef = useRef<Map<string, number>>(new Map());
  const graceSeqRef = useRef(0);

  const dispatchOpen = dispatchRequest !== null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears pending in-place undo timers when the Fatiao page unmounts
  useEffect(() => {
    const timers = graceTimersRef.current;
    return () => {
      for (const timeoutId of timers.values()) window.clearTimeout(timeoutId);
      timers.clear();
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- resets the daily orange counter when the local date rolls over
  useEffect(() => {
    syncCoilDailyOranges(todayIso);
  }, [syncCoilDailyOranges, todayIso]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fires the once-per-day local greeting bubble synced to localStorage
  useEffect(() => {
    if (!coilActive || coilSettings.quietMode) return;
    if (readCoilLastGreetingDate() === todayIso) return;
    writeCoilLastGreetingDate(todayIso);
    const greeting = coilTimeOfDayGreeting(coilSettings, new Date().getHours(), m);
    if (greeting === null) return;
    useCoilThemeStore.getState().triggerReactionBubble({
      text: greeting.text,
      stickerId: greeting.stickerId,
    });
  }, [coilActive, coilSettings, m, todayIso]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the transient companion bubble when the Coil page unmounts
  useEffect(() => {
    return () => {
      useCoilThemeStore.getState().dismissBubble();
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- binds the inline slash shortcut while the tasks view and no overlay owns focus
  useEffect(() => {
    if (props.view !== "tasks") return;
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
        dispatchOpen ||
        settingsOpen ||
        orangeNestOpen ||
        hasOpenOverlay()
      ) {
        return;
      }
      event.preventDefault();
      quickInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [props.view, detailCardId, dispatchOpen, settingsOpen, orangeNestOpen]);

  const storageConfigIssue =
    (storageMode === "file_dir" && config === null) ||
    configStatus === "error" ||
    configStatus === "need_reselect" ||
    configStatus === "no_permission" ||
    configStatus === "offline";
  const hasConfigAlert =
    storageConfigIssue || metaIssue !== null || issues.length > 0 || scanError !== null;
  const hasStorageIssue = hasConfigAlert || pendingCaptures.length > 0;

  const allCards = Object.values(cards);
  const filterProjectOptions = buildFatiaoProjectOptions({
    projects,
    cards: allCards.map((record) => record.card),
    config,
    includeReferenced: true,
    includeUnassigned: true,
  });
  const activeProjectOptions = buildFatiaoProjectOptions({
    projects,
    config,
    includeUnassigned: true,
  });
  const activeFilter =
    projectFilter === "all" ||
    projectFilter === "unassigned" ||
    filterProjectOptions.some((option) => option.key === projectFilter)
      ? projectFilter
      : "all";
  const selectedProjectOption =
    activeFilter === "all"
      ? null
      : (filterProjectOptions.find((option) => option.key === activeFilter) ?? null);

  const projectFilteredCards = allCards.filter((record) => {
    const card = record.card;
    if (card.deletedAt !== null) return false;
    if (activeFilter === "all") return true;
    const owner = fatiaoCardOwnership(card);
    if (activeFilter === "unassigned") return owner === null;
    return owner !== null && fatiaoTargetKey(owner) === activeFilter;
  });
  const projectOpenCards = projectFilteredCards.filter((record) => {
    const status = statuses.get(record.card.id);
    return status !== undefined && !isFatiaoEndedGroup(status.group);
  });
  const projectMineCount = projectFilteredCards.filter((record) => {
    const status = statuses.get(record.card.id);
    return status !== undefined && isFatiaoMineGroup(status.group);
  }).length;
  const openCount = projectOpenCards.length;
  const todayCount = projectOpenCards.filter((record) =>
    isPlannedForTodayOrOverdue(record.card, todayIso),
  ).length;
  const unassignedCount = projectOpenCards.filter(
    (record) => fatiaoCardOwnership(record.card) === null,
  ).length;
  const coilWorkingCount = projectOpenCards.filter((record) => {
    const group = statuses.get(record.card.id)?.group;
    return group === "in_progress" || group === "working";
  }).length;
  const coilOverdueCount = projectOpenCards.filter((record) => {
    const planned = record.card.plannedDate ?? null;
    return planned !== null && planned < todayIso;
  }).length;
  const coilCompletedToday = allCards.filter((record) => {
    const card = record.card;
    if (card.deletedAt !== null) return false;
    const decision = card.decision;
    if (decision === null || decision.kind === "cancelled") return false;
    const at = new Date(decision.at);
    return !Number.isNaN(at.getTime()) && localTodayIsoDate(at) === todayIso;
  }).length;
  const coilAcceptedToday = allCards.filter((record) => {
    const card = record.card;
    if (card.deletedAt !== null) return false;
    const decision = card.decision;
    if (decision === null || decision.kind !== "accepted") return false;
    const at = new Date(decision.at);
    return !Number.isNaN(at.getTime()) && localTodayIsoDate(at) === todayIso;
  }).length;
  const canFilterUnassigned = activeFilter === "all" || activeFilter === "unassigned";
  const effectiveQuickFilter =
    quickFilter === "unassigned" && !canFilterUnassigned ? "all" : quickFilter;
  const quickFilteredOpenCards =
    effectiveQuickFilter === "all"
      ? projectOpenCards
      : effectiveQuickFilter === "today"
        ? projectOpenCards.filter((record) => isPlannedForTodayOrOverdue(record.card, todayIso))
        : projectOpenCards.filter((record) => fatiaoCardOwnership(record.card) === null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- credits starter oranges once when lulu-lumei is first activated after today's completions
  useEffect(() => {
    if (!coilActive || coilCompletedToday <= 0) return;
    seedTodayOrangesIfFresh(todayIso, coilCompletedToday);
  }, [coilActive, coilCompletedToday, seedTodayOrangesIfFresh, todayIso]);

  const endedRecords = projectFilteredCards.filter((record) => {
    const status = statuses.get(record.card.id);
    return status !== undefined && isFatiaoEndedGroup(status.group);
  });
  const endedCompleted = endedRecords.filter(
    (record) => statuses.get(record.card.id)?.group === "completed",
  );
  const endedCancelled = endedRecords.filter(
    (record) => statuses.get(record.card.id)?.group === "cancelled",
  );
  const doneLane = endedCompleted
    .filter((record) => {
      if (effectiveQuickFilter === "all") return true;
      if (effectiveQuickFilter === "today") {
        const card = record.card;
        if (isPlannedForTodayOrOverdue(card, todayIso)) return true;
        const decisionAt = card.decision?.at;
        if (decisionAt === undefined) return false;
        const at = new Date(decisionAt);
        return !Number.isNaN(at.getTime()) && localTodayIsoDate(at) === todayIso;
      }
      return fatiaoCardOwnership(record.card) === null;
    })
    .sort((left, right) => {
      const leftDecision = left.card.decision?.at ?? left.card.updatedAt;
      const rightDecision = right.card.decision?.at ?? right.card.updatedAt;
      return (
        rightDecision.localeCompare(leftDecision) ||
        right.card.updatedAt.localeCompare(left.card.updatedAt) ||
        right.card.id.localeCompare(left.card.id)
      );
    });

  const lanes = (() => {
    const columns: Record<FatiaoBoardColumn, FatiaoCardRecord[]> = {
      todo: [],
      in_progress: [],
      mine: [],
      done: [],
    };
    for (const record of quickFilteredOpenCards) {
      const status = statuses.get(record.card.id);
      if (status === undefined) continue;
      const column = boardColumnOfGroup(status.group);
      if (column === null) continue;
      columns[column].push(record);
    }
    const manualInProgress = columns.in_progress.filter(
      (record) => record.card.activeAttempt === null && record.card.pendingDispatch === null,
    );
    const activeInProgress = columns.in_progress.filter(
      (record) => !(record.card.activeAttempt === null && record.card.pendingDispatch === null),
    );
    const minePriority: Record<string, number> = { action: 0, abnormal: 1, review: 2 };
    return {
      todo: sortByRank(columns.todo.map((record) => record.card))
        .map((card) => cards[card.id])
        .filter((record): record is FatiaoCardRecord => record !== undefined),
      in_progress: [
        ...sortByRank(manualInProgress.map((record) => record.card))
          .map((card) => cards[card.id])
          .filter((record): record is FatiaoCardRecord => record !== undefined),
        ...sortByActivity(activeInProgress),
      ],
      mine: [...columns.mine].sort((left, right) => {
        const leftGroup = statuses.get(left.card.id)?.group ?? "review";
        const rightGroup = statuses.get(right.card.id)?.group ?? "review";
        return (
          (minePriority[leftGroup] ?? 2) - (minePriority[rightGroup] ?? 2) ||
          right.card.updatedAt.localeCompare(left.card.updatedAt) ||
          left.card.id.localeCompare(right.card.id)
        );
      }),
      done: doneLane,
    };
  })();

  const mineGroups = (() => {
    const byGroup: Record<"action" | "review" | "abnormal", FatiaoCardRecord[]> = {
      action: [],
      review: [],
      abnormal: [],
    };
    for (const record of projectFilteredCards) {
      const status = statuses.get(record.card.id);
      if (
        status?.group === "action" ||
        status?.group === "review" ||
        status?.group === "abnormal"
      ) {
        byGroup[status.group].push(record);
      }
    }
    return {
      action: sortByActivity(byGroup.action),
      abnormal: sortByActivity(byGroup.abnormal),
      review: sortByActivity(byGroup.review),
    };
  })();

  const doneQueryNormalized = doneQuery.trim().toLocaleLowerCase();
  const doneCards = (
    endedFilter === "completed"
      ? endedCompleted
      : endedFilter === "cancelled"
        ? endedCancelled
        : [...endedCompleted, ...endedCancelled]
  )
    .filter((record) => {
      if (doneQueryNormalized.length === 0) return true;
      const card = record.card;
      const decision = card.decision;
      const decisionText =
        decision === null
          ? []
          : decision.kind === "accepted"
            ? [decision.scope, decision.delivery]
            : decision.kind === "completed"
              ? [decision.note ?? ""]
              : [decision.reason ?? ""];
      return [card.title, card.body, card.acceptance, ...decisionText]
        .filter((value): value is string => typeof value === "string")
        .some((value) => value.toLocaleLowerCase().includes(doneQueryNormalized));
    })
    .sort((left, right) => {
      const leftAt = left.card.decision?.at ?? left.card.updatedAt;
      const rightAt = right.card.decision?.at ?? right.card.updatedAt;
      return rightAt.localeCompare(leftAt) || right.card.id.localeCompare(left.card.id);
    });

  const graceList = Object.values(graceEntries);
  const composerProjectValue =
    composerProjectOverride ??
    (activeFilter === "all" || activeFilter === "unassigned"
      ? FATIAO_UNASSIGNED_PROJECT_KEY
      : activeFilter);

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

  const clearGraceTimer = (cardId: string) => {
    const timeoutId = graceTimersRef.current.get(cardId);
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
      graceTimersRef.current.delete(cardId);
    }
  };

  const removeGraceEntry = (cardId: string) => {
    clearGraceTimer(cardId);
    setGraceEntries((current) => {
      if (current[cardId] === undefined) return current;
      const next = { ...current };
      delete next[cardId];
      return next;
    });
  };

  const addGraceEntry = (input: {
    readonly card: FatiaoCard;
    readonly status: FatiaoCardStatus;
    readonly kind: "completed" | "cancelled";
    readonly undoSnapshot: FatiaoUndoSnapshot;
  }) => {
    const cardId = input.card.id;
    clearGraceTimer(cardId);
    graceSeqRef.current += 1;
    const entryId = graceSeqRef.current;
    const entry: FatiaoGraceEntry = {
      entryId,
      cardId,
      card: input.card,
      status: input.status,
      kind: input.kind,
      undoSnapshot: input.undoSnapshot,
    };
    setGraceEntries((current) => ({ ...current, [cardId]: entry }));
    const timeoutId = window.setTimeout(() => {
      graceTimersRef.current.delete(cardId);
      setGraceEntries((current) => {
        if (current[cardId]?.entryId !== entryId) return current;
        const next = { ...current };
        delete next[cardId];
        return next;
      });
    }, 3_500);
    graceTimersRef.current.set(cardId, timeoutId);
  };

  const handleCompleteCard = (cardId: string) => {
    const record = useFatiaoStore.getState().cards[cardId];
    const snapshotStatus = statuses.get(cardId);
    if (record === undefined || snapshotStatus === undefined) return;
    const snapshotCard = record.card;
    void completeCardManually(cardId).then((result) => {
      if (!result.ok) {
        showToast("error", gt`还不能完成`, result.message);
        return;
      }
      useCoilThemeStore.getState().recordOrangeEarned(todayIso);
      useCoilThemeStore.getState().triggerBubble("completed");
      if (props.view === "tasks" && layout === "grid") {
        let toastId: ReturnType<typeof toastManager.add> | undefined;
        toastId = toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`已完成`,
            description: snapshotCard.title,
            timeout: 6_000,
            actionProps: {
              children: gt`撤销`,
              onClick: () => {
                void undoCardDecision(cardId, result.undoSnapshot).then((undone) => {
                  if (!undone.ok) {
                    showToast("error", gt`撤销失败`, undone.message);
                    return;
                  }
                  useCoilThemeStore.getState().undoOrangeEarned(todayIso);
                  if (toastId !== undefined) toastManager.close(toastId);
                });
              },
            },
          }),
        );
        return;
      }
      if (props.view === "tasks" || props.view === "mine") {
        addGraceEntry({
          card: snapshotCard,
          status: snapshotStatus,
          kind: "completed",
          undoSnapshot: result.undoSnapshot,
        });
      } else {
        showToast("success", gt`已完成`, snapshotCard.title);
      }
    });
  };

  const handleCancelCard = (cardId: string) => {
    const record = useFatiaoStore.getState().cards[cardId];
    const snapshotStatus = statuses.get(cardId);
    if (record === undefined || snapshotStatus === undefined) return;
    const snapshotCard = record.card;
    void cancelCard(cardId).then((result) => {
      if (!result.ok) {
        showToast("error", gt`还不能取消`, result.message);
        return;
      }
      if (props.view === "tasks" || props.view === "mine") {
        addGraceEntry({
          card: snapshotCard,
          status: snapshotStatus,
          kind: "cancelled",
          undoSnapshot: result.undoSnapshot,
        });
      } else {
        showToast("success", gt`已取消`, snapshotCard.title);
      }
    });
  };

  const handleUndoGrace = (cardId: string) => {
    const entry = graceEntries[cardId];
    if (entry === undefined) return;
    void undoCardDecision(cardId, entry.undoSnapshot).then((result) => {
      removeGraceEntry(cardId);
      if (!result.ok) {
        showToast("error", gt`撤销失败`, result.message);
        return;
      }
      if (entry.kind === "completed") {
        useCoilThemeStore.getState().undoOrangeEarned(todayIso);
      }
    });
  };

  const handleSetProgress = (cardId: string, progress: FatiaoProgress, rank?: number) => {
    void setCardProgress(cardId, progress, rank).then((result) => {
      if (!result.ok) showToast("error", gt`保存进度失败`, result.message);
    });
  };

  const handleSetPlannedDate = (cardId: string, plannedDate: string | null) => {
    void setCardPlannedDate(cardId, plannedDate).then((result) => {
      if (!result.ok) showToast("error", gt`保存计划失败`, result.message);
    });
  };

  const handleSetProject = (cardId: string, project: FatiaoProjectRef | null) => {
    void setCardProject(cardId, project).then((result) => {
      if (!result.ok) showToast("error", gt`更改项目失败`, result.message);
    });
  };

  const handleSetManualOnly = (cardId: string, manualOnly: boolean) => {
    void setCardManualOnly(cardId, manualOnly).then((result) => {
      if (!result.ok) showToast("error", gt`保存设置失败`, result.message);
    });
  };

  const handleReopen = (cardId: string, progress?: FatiaoProgress, rank?: number) => {
    const card = useFatiaoStore.getState().cards[cardId]?.card;
    void reopenCard(cardId, progress, rank).then((result) => {
      if (!result.ok) {
        showToast("error", gt`重开失败`, result.message);
        return;
      }
      if (card?.decision?.kind === "completed" || card?.decision?.kind === "accepted") {
        useCoilThemeStore.getState().undoOrangeEarned(todayIso);
      }
      showToast("success", gt`已重开`, card?.title);
    });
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

  const handlePrimaryAction = (card: FatiaoCard, status: FatiaoCardStatus) => {
    if (status.group === "todo") {
      if (card.pendingDraft !== null) {
        void navigate({
          to: "/draft/$draftId",
          params: { draftId: card.pendingDraft.draftId },
        });
        return;
      }
      openCard(card.id);
      return;
    }
    if (status.group === "in_progress" || status.group === "working") {
      openCard(card.id);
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

  const handleDispatch = (
    cardId: string,
    options?: {
      readonly initialIntent?: FatiaoIntent;
      readonly adoptedPlan?: FatiaoAdoptedPlan | null;
    },
  ) => {
    setDispatchRequest({
      cardId,
      ...(options?.initialIntent === undefined ? {} : { initialIntent: options.initialIntent }),
      ...(options?.adoptedPlan === undefined ? {} : { adoptedPlan: options.adoptedPlan }),
    });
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
      if (coilActive) {
        const intent = card?.intent ?? null;
        const text = coilDispatchBubble(coilSettings, intent, m);
        if (text !== null) {
          useCoilThemeStore.getState().triggerReactionBubble({
            text,
            stickerId:
              intent === "research"
                ? "study-glasses"
                : intent === "plan"
                  ? "fire-write"
                  : "scooter-rush",
          });
        }
      }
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

  const commitProgressOrder = (
    cardId: string,
    progress: FatiaoProgress,
    newOrder: ReadonlyArray<string>,
  ) => {
    const index = newOrder.indexOf(cardId);
    if (index === -1) return;
    const previous = index > 0 ? cards[newOrder[index - 1]!] : undefined;
    const next = index < newOrder.length - 1 ? cards[newOrder[index + 1]!] : undefined;
    const rank = rankBetween(previous?.card.rank ?? null, next?.card.rank ?? null);
    if (rank === null) {
      void arrangeProgressGroup(progress, newOrder).then((result) => {
        if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
      });
      return;
    }
    void setCardProgress(cardId, progress, rank).then((result) => {
      if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
    });
  };

  const handleMoveRelative = (cardId: string, direction: -1 | 1) => {
    const status = statuses.get(cardId);
    const card = cards[cardId]?.card;
    if (status === undefined || card === undefined || !isManualMoveableStatus(status)) return;
    const progress: FatiaoProgress = status.group === "in_progress" ? "in_progress" : "todo";
    const groupRecords =
      progress === "todo"
        ? lanes.todo
        : lanes.in_progress.filter(
            (record) => record.card.activeAttempt === null && record.card.pendingDispatch === null,
          );
    const current = groupRecords.map((record) => record.card.id);
    const index = current.indexOf(cardId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(targetIndex, 0, moved);
    commitProgressOrder(cardId, progress, next);
  };

  const submitQuick = (input: {
    readonly text: string;
    readonly lines?: ReadonlyArray<string>;
  }) => {
    const lines = input.lines !== undefined && input.lines.length > 0 ? input.lines : undefined;
    const value = input.text.trim();
    if (lines === undefined && value.length === 0) return;
    const composerProject =
      activeProjectOptions.find((option) => option.key === composerProjectValue) ??
      activeProjectOptions.find((option) => option.isUnassigned);
    void captureQuickIdea({
      text: value,
      project: composerProject?.ref ?? null,
      plannedDate: composerToday ? todayIso : null,
      ...(lines === undefined ? {} : { lines }),
    }).then((result) => {
      if (!result.ok) {
        const remaining = result.remainingText ?? value;
        setQuickText(remaining);
        setPendingQuickInput(remaining);
        const remainingLines = remaining
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        setSplitCandidates(remainingLines.length > 1 ? remainingLines : null);
        showToast("warning", gt`还没有记下`, result.message);
        quickInputRef.current?.focus();
        return;
      }
      setQuickText("");
      setSplitCandidates(null);
      setPendingQuickInput("");
      setComposerProjectOverride(null);
      quickInputRef.current?.focus();
      useCoilThemeStore.getState().triggerBubble("noted");
    });
  };

  const handleSaveAllPendingCaptures = () => {
    if (pendingBusy) return;
    setPendingBusy(true);
    const queue = [...pendingCaptures];
    let saved = 0;
    const failures: string[] = [];
    const runNext = (index: number): Promise<void> => {
      const ref = queue[index];
      if (ref === undefined) {
        setPendingBusy(false);
        if (saved > 0) {
          showToast("success", gt`已保存摘录`, gt`已保存 ${{ count: saved }} 条摘录`);
        }
        if (failures.length > 0) {
          showToast("warning", gt`部分摘录未保存`, failures[0]);
        }
        return Promise.resolve();
      }
      return savePendingCapture(ref).then((result) => {
        if (result.ok) saved += 1;
        else failures.push(result.message ?? gt`保存摘录失败`);
        return runNext(index + 1);
      });
    };
    void runNext(0);
  };

  const resetFilters = () => {
    setProjectFilter("all");
    setQuickFilter("all");
    setComposerProjectOverride(null);
  };

  const changeView = (view: SpringView) => {
    props.onViewChange(view);
  };

  const openSettings = () => setSettingsOpen(true);
  const openOrangeNest = () => setOrangeNestOpen(true);

  const listActions = {
    onOpen: openCard,
    onPrimaryAction: handlePrimaryAction,
    onComplete: handleCompleteCard,
    onMoveRelative: handleMoveRelative,
    onSetProgress: handleSetProgress,
    onSetPlannedDate: handleSetPlannedDate,
    onSetProject: handleSetProject,
    onSetManualOnly: handleSetManualOnly,
    onCancel: handleCancelCard,
    onReopen: handleReopen,
    onDispatch: handleDispatch,
    onOpenThread: handleOpenThread,
    onDelete: handleDelete,
    onUndoGrace: handleUndoGrace,
  };

  const taskListGroups: ReadonlyArray<FatiaoListGroup> = (() => {
    const groups: FatiaoListGroup[] = [];
    const mineGrace = graceList.filter((entry) => isFatiaoMineGroup(entry.status.group));
    const inProgressGrace = graceList.filter(
      (entry) => entry.status.group === "in_progress" || entry.status.group === "working",
    );
    const todoGrace = graceList.filter((entry) => entry.status.group === "todo");
    const visibleMine = lanes.mine.slice(0, 3);
    if (visibleMine.length > 0 || mineGrace.length > 0) {
      groups.push({
        key: "tasks-mine",
        title: <T>等我处理</T>,
        count: lanes.mine.length,
        icon: <MessageSquareTextIcon aria-hidden className="size-3.5 text-warning-foreground" />,
        headerAction:
          lanes.mine.length > 0 ? (
            <button
              type="button"
              onClick={() => changeView("mine")}
              className="inline-flex items-center gap-0.5 rounded-sm text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <T>查看全部</T>
              <ChevronRightIcon aria-hidden className="size-3" />
            </button>
          ) : undefined,
        cards: visibleMine,
        graceEntries: mineGrace,
        callout: true,
        sort: "activity",
      });
    }
    if (lanes.in_progress.length > 0 || inProgressGrace.length > 0) {
      groups.push({
        key: "tasks-in-progress",
        title: <T>进行中</T>,
        count: lanes.in_progress.length,
        icon: <CircleDotIcon aria-hidden className="size-3.5 text-success-foreground" />,
        cards: lanes.in_progress,
        graceEntries: inProgressGrace,
        sort: "in-progress",
      });
    }
    if (lanes.todo.length > 0 || todoGrace.length > 0) {
      const showTodoHeader =
        lanes.mine.length > 0 ||
        lanes.in_progress.length > 0 ||
        mineGrace.length > 0 ||
        inProgressGrace.length > 0;
      groups.push({
        key: "tasks-todo",
        title: showTodoHeader ? <T>待办</T> : undefined,
        count: lanes.todo.length,
        icon: <CircleIcon aria-hidden className="size-3.5 text-muted-foreground" />,
        cards: lanes.todo,
        graceEntries: todoGrace,
        sort: "rank",
      });
    }
    return groups;
  })();

  const mineListGroups: ReadonlyArray<FatiaoListGroup> = (() => {
    const groups: FatiaoListGroup[] = [];
    const actionEntries = mineGroups.action;
    const abnormalEntries = mineGroups.abnormal;
    const reviewEntries = mineGroups.review;
    const actionGrace = graceList.filter((entry) => entry.status.group === "action");
    const abnormalGrace = graceList.filter((entry) => entry.status.group === "abnormal");
    const reviewGrace = graceList.filter((entry) => entry.status.group === "review");
    if (actionEntries.length > 0 || actionGrace.length > 0) {
      groups.push({
        key: "mine-action",
        title: <T>需要操作</T>,
        count: actionEntries.length,
        icon: <MessageSquareTextIcon aria-hidden className="size-3.5 text-warning-foreground" />,
        cards: actionEntries,
        graceEntries: actionGrace,
        sort: "activity",
      });
    }
    if (abnormalEntries.length > 0 || abnormalGrace.length > 0) {
      groups.push({
        key: "mine-abnormal",
        title: <T>异常与待核对</T>,
        count: abnormalEntries.length,
        icon: <TriangleAlertIcon aria-hidden className="size-3.5 text-warning-foreground" />,
        cards: abnormalEntries,
        graceEntries: abnormalGrace,
        sort: "activity",
      });
    }
    if (reviewEntries.length > 0 || reviewGrace.length > 0) {
      groups.push({
        key: "mine-review",
        title: <T>待决定与验收</T>,
        count: reviewEntries.length,
        icon: <FileCheck2Icon aria-hidden className="size-3.5 text-success-foreground" />,
        cards: reviewEntries,
        graceEntries: reviewGrace,
        sort: "activity",
      });
    }
    return groups;
  })();

  const endedListGroups: ReadonlyArray<FatiaoListGroup> = [
    {
      key: "ended",
      cards: doneCards,
      sort: "none",
    },
  ];

  const detailStatus = detailCardId === null ? undefined : statuses.get(detailCardId);
  const isBoardView = props.view === "tasks" && layout === "grid";
  const hasOpenItems = projectOpenCards.length > 0;

  return (
    <SidebarInset
      {...workspaceAreaProps("spring", 1, gt`Coil`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col bg-background",
          coilActive && "relative",
        )}
        data-coil-theme={coilSettings.themeId}
        data-coil-skin={coilActive ? (coilSettings.stageSkin ?? "tangerine") : undefined}
      >
        <WorkspacePageHeader electron={isElectron} className="border-b bg-background">
          <div className="flex min-w-0 items-center gap-2">
            <CoilIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <h1 className="text-sm font-semibold tracking-tight">
              <T>Coil</T>
            </h1>
          </div>
          <div className="mx-1 hidden h-4 w-px shrink-0 bg-border/70 sm:block" />
          <div className="hidden min-w-0 sm:flex">
            <NavTabs
              view={props.view}
              openCount={openCount}
              mineCount={projectMineCount}
              onViewChange={changeView}
            />
          </div>
          <div className="min-w-0 flex-1" />
          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            {coilActive ? (
              <CoilCompanionPill onOpenSettings={openSettings} onOpenOrangeNest={openOrangeNest} />
            ) : null}
            <Select
              value={activeFilter}
              onValueChange={(value) => {
                if (value === null) return;
                setProjectFilter(value);
                setComposerProjectOverride(null);
                if (value !== "all" && value !== "unassigned" && quickFilter === "unassigned") {
                  setQuickFilter("all");
                }
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-auto max-w-36 sm:max-w-44"
                aria-label={gt`筛选项目`}
              >
                <SelectValue>
                  {activeFilter === "all" ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden
                        className="inline-block size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
                      />
                      <span className="truncate">
                        <T>全部项目</T>
                      </span>
                    </span>
                  ) : (
                    <ProjectSelectValue option={selectedProjectOption} />
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end">
                <SelectItem value="all">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden
                      className="inline-block size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
                    />
                    <T>全部项目</T>
                  </span>
                </SelectItem>
                {filterProjectOptions.map((option) => (
                  <SelectItem key={option.key} value={option.key}>
                    {option.isUnassigned ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden
                          className="inline-block size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                        />
                        <T>未分配</T>
                      </span>
                    ) : (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden
                          className={cn(
                            "inline-block size-1.5 shrink-0 rounded-full bg-current",
                            option.colorClassName,
                          )}
                        />
                        <span className="truncate" dir={textDirection(option.label) ?? "auto"}>
                          {option.label}
                        </span>
                      </span>
                    )}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            {props.view === "tasks" ? (
              <ToggleGroup
                aria-label={gt`布局`}
                size="sm"
                value={[layout]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "grid" || value === "list") setLayout(value);
                }}
              >
                <Toggle value="list" aria-label={gt`列表`}>
                  <ListIcon aria-hidden />
                  <span className="hidden sm:inline">
                    <T>列表</T>
                  </span>
                </Toggle>
                <Toggle value="grid" aria-label={gt`看板`}>
                  <LayoutGridIcon aria-hidden />
                  <span className="hidden sm:inline">
                    <T>看板</T>
                  </span>
                </Toggle>
              </ToggleGroup>
            ) : null}
            <div className="relative shrink-0">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`存储与备份设置`}
                onClick={openSettings}
              >
                <Settings2Icon aria-hidden />
              </Button>
              {hasStorageIssue ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute right-1 top-1 size-1.5 rounded-full bg-warning"
                />
              ) : null}
            </div>
          </div>
        </WorkspacePageHeader>

        {coilActive ? <CoilSpeechBubble /> : null}

        <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <div
            className={cn(
              "mx-auto flex w-full flex-col gap-4 px-4 pb-12 pt-5 sm:px-6",
              isBoardView ? "max-w-[1440px]" : "max-w-3xl",
            )}
          >
            <div className="sm:hidden">
              <NavTabs
                view={props.view}
                openCount={openCount}
                mineCount={projectMineCount}
                onViewChange={changeView}
              />
            </div>

            {pendingCaptures.length > 0 ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      <T>
                        有 <Var>{pendingCaptures.length}</Var> 条摘录等待保存。
                      </T>
                    </span>
                    <Button
                      type="button"
                      size="compact"
                      variant="outline"
                      disabled={pendingBusy || configStatus !== "ready"}
                      onClick={() => void handleSaveAllPendingCaptures()}
                    >
                      {pendingBusy ? <Spinner size="xs" /> : null}
                      <T>保存为卡片</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      onClick={openSettings}
                    >
                      <T>打开存储设置</T>
                    </Button>
                  </span>
                </AlertDescription>
              </Alert>
            ) : null}

            {hasConfigAlert ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      {configError !== null ? (
                        configError
                      ) : metaIssue !== null ? (
                        <T>数据目录标记损坏，请检查存储设置。</T>
                      ) : issues.length > 0 ? (
                        <T>
                          发现 <Var>{issues.length}</Var>{" "}
                          条已隔离的数据问题，可在存储设置中恢复备份。
                        </T>
                      ) : scanError !== null ? (
                        scanError
                      ) : (
                        <T>存储配置需要处理，部分内容可能尚未保存。</T>
                      )}
                    </span>
                    <Button type="button" size="compact" variant="outline" onClick={openSettings}>
                      <T>打开存储设置</T>
                    </Button>
                  </span>
                </AlertDescription>
              </Alert>
            ) : null}

            {props.view === "tasks" ? (
              <>
                {coilActive ? (
                  <CoilCompanionStage
                    openCount={openCount}
                    workingCount={coilWorkingCount}
                    mineCount={projectMineCount}
                    todayRemaining={todayCount}
                    completedToday={coilCompletedToday}
                    overdueCount={coilOverdueCount}
                    onJumpMine={() => changeView("mine")}
                    onOpenSettings={openSettings}
                    onOpenOrangeNest={openOrangeNest}
                  />
                ) : null}
                <FatiaoQuickComposer
                  text={quickText}
                  onTextChange={(next) => {
                    setQuickText(next);
                    setPendingQuickInput(next);
                  }}
                  splitLines={splitCandidates}
                  onSplitLinesChange={setSplitCandidates}
                  onSubmit={submitQuick}
                  projectValue={composerProjectValue}
                  projectOptions={activeProjectOptions}
                  onProjectChange={(value) => setComposerProjectOverride(value)}
                  today={composerToday}
                  onTodayChange={setComposerToday}
                  inputRef={quickInputRef}
                />
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label={gt`快捷筛选`}
                >
                  <FilterPill
                    active={effectiveQuickFilter === "all"}
                    count={openCount}
                    label={<T>全部</T>}
                    onClick={() => setQuickFilter("all")}
                  />
                  <FilterPill
                    active={effectiveQuickFilter === "today"}
                    count={todayCount}
                    icon={<SunIcon aria-hidden className="size-3.5" />}
                    label={<T>今天</T>}
                    tone="warning"
                    onClick={() => {
                      if (effectiveQuickFilter === "today") {
                        setQuickFilter("all");
                      } else {
                        setQuickFilter("today");
                        setComposerToday(true);
                      }
                    }}
                  />
                  {coilActive ? (
                    <button
                      type="button"
                      aria-label={gt`打开橘子小窝与表情图鉴`}
                      onClick={openOrangeNest}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium tabular-nums transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        coilWallet.balance > 0
                          ? "border-warning/30 bg-warning/15 text-warning-foreground"
                          : "border-border/70 bg-card/70 text-foreground",
                      )}
                    >
                      <span aria-hidden>🍊</span>
                      <span>{coilWallet.balance}</span>
                    </button>
                  ) : null}
                  {canFilterUnassigned ? (
                    <FilterPill
                      active={effectiveQuickFilter === "unassigned"}
                      count={unassignedCount}
                      icon={<InboxIcon aria-hidden className="size-3.5" />}
                      label={<T>未分配</T>}
                      onClick={() => setQuickFilter("unassigned")}
                    />
                  ) : null}
                </div>
              </>
            ) : null}

            {props.view === "tasks" ? (
              isBoardView ? (
                <FatiaoBoard
                  lanes={{ ...lanes, done: lanes.done.slice(0, 12) }}
                  doneTotalCount={lanes.done.length}
                  statuses={statuses}
                  shellsByCardId={shellsByCardId}
                  projects={projects}
                  projectOptions={filterProjectOptions}
                  todayIso={todayIso}
                  graceEntries={graceList}
                  isNarrow={isNarrow}
                  selectedLane={selectedMobileLane}
                  onSelectLane={setSelectedMobileLane}
                  {...listActions}
                  onViewEnded={() => changeView("ended")}
                  onSetProgress={handleSetProgress}
                  onArrangeProgress={(progress, orderedIds) => {
                    void arrangeProgressGroup(progress, orderedIds).then((result) => {
                      if (!result.ok) showToast("error", gt`保存顺序失败`, result.message);
                    });
                  }}
                />
              ) : taskListGroups.length > 0 ? (
                <FatiaoList
                  groups={taskListGroups}
                  statuses={statuses}
                  shellsByCardId={shellsByCardId}
                  projects={projects}
                  projectOptions={filterProjectOptions}
                  todayIso={todayIso}
                  {...listActions}
                />
              ) : (
                <Empty size="compact" className="mx-auto max-w-md">
                  {coilActive ? (
                    <CoilCoupleIllustration
                      className="mb-1 w-48 max-w-full"
                      label={gt`戳一下搭档`}
                      onClick={() => useCoilThemeStore.getState().triggerBubble("poke")}
                    />
                  ) : (
                    <EmptyMedia variant="icon">
                      <CoilIcon aria-hidden />
                    </EmptyMedia>
                  )}
                  <EmptyHeader>
                    <EmptyTitle>
                      {coilActive &&
                      (effectiveQuickFilter === "today" ||
                        (effectiveQuickFilter === "all" && activeFilter === "all")) ? (
                        coilEmptyStateTitle(
                          coilSettings,
                          effectiveQuickFilter === "today" ? "today" : "all",
                          m,
                        )
                      ) : effectiveQuickFilter === "today" ? (
                        <T>今天没有安排的事项</T>
                      ) : effectiveQuickFilter === "unassigned" ? (
                        <T>未分配里没有事项</T>
                      ) : activeFilter !== "all" && hasOpenItems === false ? (
                        <T>这个项目还没有事项</T>
                      ) : (
                        <T>随手记一件事</T>
                      )}
                    </EmptyTitle>
                    <EmptyDescription>
                      {effectiveQuickFilter !== "all" || activeFilter !== "all" ? (
                        <T>记下一条，或切换筛选找找其他事项。</T>
                      ) : (
                        <T>先记下来，再决定今天做、交给 Agent，还是直接完成。</T>
                      )}
                    </EmptyDescription>
                  </EmptyHeader>
                  {effectiveQuickFilter !== "all" || activeFilter !== "all" ? (
                    <EmptyContent>
                      <Button type="button" size="sm" variant="outline" onClick={resetFilters}>
                        <T>查看全部事项</T>
                      </Button>
                    </EmptyContent>
                  ) : null}
                </Empty>
              )
            ) : props.view === "mine" ? (
              mineListGroups.length > 0 ? (
                <FatiaoList
                  groups={mineListGroups}
                  statuses={statuses}
                  shellsByCardId={shellsByCardId}
                  projects={projects}
                  projectOptions={filterProjectOptions}
                  todayIso={todayIso}
                  {...listActions}
                />
              ) : (
                <Empty size="compact" className="mx-auto max-w-md">
                  {coilActive ? (
                    <CoilCoupleIllustration
                      className="mb-1 w-48 max-w-full"
                      label={gt`戳一下搭档`}
                      onClick={() => useCoilThemeStore.getState().triggerBubble("poke")}
                    />
                  ) : (
                    <EmptyMedia variant="icon">
                      <FileCheck2Icon aria-hidden />
                    </EmptyMedia>
                  )}
                  <EmptyHeader>
                    <EmptyTitle>
                      {coilActive ? (
                        coilEmptyStateTitle(coilSettings, "mine", m)
                      ) : (
                        <T>暂无需要你处理的事项</T>
                      )}
                    </EmptyTitle>
                    <EmptyDescription>
                      <T>Agent 有需要你决定、核对或验收的事项时，会出现在这里。</T>
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label={gt`已结束筛选`}
                  >
                    <FilterPill
                      active={endedFilter === "completed"}
                      count={endedCompleted.length}
                      label={<T>已完成</T>}
                      onClick={() => setEndedFilter("completed")}
                    />
                    <FilterPill
                      active={endedFilter === "cancelled"}
                      count={endedCancelled.length}
                      label={<T>已取消</T>}
                      onClick={() => setEndedFilter("cancelled")}
                    />
                    <FilterPill
                      active={endedFilter === "all"}
                      count={endedRecords.length}
                      label={<T>全部</T>}
                      onClick={() => setEndedFilter("all")}
                    />
                  </div>
                  <span className="flex-1" />
                  <InputGroup className="w-full sm:max-w-xs">
                    <InputGroupAddon>
                      <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                      value={doneQuery}
                      onChange={(event) => setDoneQuery(event.target.value)}
                      placeholder={gt`搜索已结束事项…`}
                      aria-label={gt`搜索已结束事项`}
                    />
                  </InputGroup>
                </div>
                {doneCards.length > 0 ? (
                  <FatiaoList
                    groups={endedListGroups}
                    statuses={statuses}
                    shellsByCardId={shellsByCardId}
                    projects={projects}
                    projectOptions={filterProjectOptions}
                    todayIso={todayIso}
                    {...listActions}
                  />
                ) : (
                  <Empty size="compact" className="mx-auto max-w-md">
                    <EmptyMedia variant="icon">
                      <FileCheck2Icon aria-hidden />
                    </EmptyMedia>
                    <EmptyHeader>
                      <EmptyTitle>
                        {doneQuery.trim().length > 0 ? (
                          <T>没有匹配的已结束事项</T>
                        ) : (
                          <T>还没有已结束的事项</T>
                        )}
                      </EmptyTitle>
                      <EmptyDescription>
                        {doneQuery.trim().length > 0 ? (
                          <T>换个关键词试试，或清空搜索查看全部。</T>
                        ) : (
                          <T>完成、验收或取消后的事项会留在这里，随时可以重开。</T>
                        )}
                      </EmptyDescription>
                    </EmptyHeader>
                    {doneQuery.trim().length > 0 ? (
                      <EmptyContent>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDoneQuery("")}
                        >
                          <T>清空搜索</T>
                        </Button>
                      </EmptyContent>
                    ) : null}
                  </Empty>
                )}
              </>
            )}
          </div>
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
          onOpenDispatch={(cardId, options) => {
            setDetailCardId(null);
            handleDispatch(cardId, options);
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

      {dispatchRequest !== null ? (
        <FatiaoDispatchDialog
          key={`${dispatchRequest.cardId}:${dispatchRequest.initialIntent ?? ""}`}
          cardId={dispatchRequest.cardId}
          initialIntent={dispatchRequest.initialIntent}
          adoptedPlan={dispatchRequest.adoptedPlan}
          onClose={() => setDispatchRequest(null)}
          onFinished={(result) => handleDispatchFinished(dispatchRequest.cardId, result)}
        />
      ) : null}

      {coilActive && orangeNestOpen ? (
        <CoilOrangeNestDialog
          open={orangeNestOpen}
          onClose={() => setOrangeNestOpen(false)}
          completedToday={coilCompletedToday}
          acceptedToday={coilAcceptedToday}
          openCount={openCount}
          overdueCount={coilOverdueCount}
          todayOranges={coilOrangesToday}
        />
      ) : null}

      <FatiaoSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </SidebarInset>
  );
}
