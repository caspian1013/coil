import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type {
  FatiaoCard,
  FatiaoCardRecord,
  FatiaoProgress,
  FatiaoProjectRef,
} from "@t3tools/shared/fatiaoStorage";
import { useGT, T } from "gt-react";
import { CircleDotIcon, CircleIcon, MessageSquareTextIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../../lib/utils";
import type { FatiaoGraceEntry } from "../grace";
import type { FatiaoProjectOption } from "../projectOptions";
import { moveRankedId, rankBetween } from "../ranks";
import { boardColumnOfGroup, type FatiaoBoardColumn, type FatiaoCardStatus } from "../status";
import { FatiaoCardPresentation, FatiaoDragHandle, FatiaoGraceRow } from "./FatiaoCardView";

const BOARD_COLUMNS: ReadonlyArray<FatiaoBoardColumn> = ["todo", "in_progress", "mine"];
const SORTABLE_COLUMNS: ReadonlySet<FatiaoBoardColumn> = new Set(["todo", "in_progress"]);

function isProgressColumn(column: FatiaoBoardColumn): column is FatiaoProgress {
  return column === "todo" || column === "in_progress";
}

function columnDroppableId(column: FatiaoBoardColumn): string {
  return `column:${column}`;
}

function columnFromOver(
  over: { readonly data: { readonly current?: unknown } } | null,
): FatiaoBoardColumn | null {
  const data = over?.data.current;
  if (typeof data !== "object" || data === null) return null;
  const column = (data as { readonly column?: unknown }).column;
  return column === "todo" || column === "in_progress" || column === "mine" ? column : null;
}

function isCardOver(over: { readonly data: { readonly current?: unknown } } | null): boolean {
  const data = over?.data.current;
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { readonly type?: unknown }).type === "card"
  );
}

const collisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  const cardHit = pointerHits.find((collision) => {
    const data = collision.data?.droppableContainer?.data.current;
    return (
      typeof data === "object" &&
      data !== null &&
      (data as { readonly type?: unknown }).type === "card"
    );
  });
  if (cardHit !== undefined) return [cardHit];
  if (pointerHits.length > 0) return pointerHits;
  return closestCorners(args);
};

interface ColumnsById {
  readonly todo: ReadonlyArray<FatiaoCardRecord>;
  readonly in_progress: ReadonlyArray<FatiaoCardRecord>;
  readonly mine: ReadonlyArray<FatiaoCardRecord>;
}

function isManualRecord(record: FatiaoCardRecord): boolean {
  return (
    record.card.deletedAt === null &&
    record.card.decision === null &&
    record.card.activeAttempt === null &&
    record.card.pendingDispatch === null
  );
}

function recordsById(columns: ColumnsById): Map<string, FatiaoCardRecord> {
  const map = new Map<string, FatiaoCardRecord>();
  for (const column of BOARD_COLUMNS) {
    for (const record of columns[column]) map.set(record.card.id, record);
  }
  return map;
}

function orderedManualIds(columns: ColumnsById, column: FatiaoProgress): ReadonlyArray<string> {
  return columns[column].filter(isManualRecord).map((record) => record.card.id);
}

function commitOrderedIds(input: {
  readonly cardId: string;
  readonly column: FatiaoProgress;
  readonly newOrder: ReadonlyArray<string>;
  readonly byId: ReadonlyMap<string, FatiaoCardRecord>;
  readonly onSetProgress: (cardId: string, progress: FatiaoProgress, rank?: number) => void;
  readonly onArrangeProgress: (progress: FatiaoProgress, orderedIds: ReadonlyArray<string>) => void;
}) {
  const { cardId, column, newOrder, byId } = input;
  const index = newOrder.indexOf(cardId);
  if (index === -1) return;
  const previous = index > 0 ? byId.get(newOrder[index - 1]!) : undefined;
  const next = index < newOrder.length - 1 ? byId.get(newOrder[index + 1]!) : undefined;
  const current = byId.get(cardId);
  if (current === undefined) return;
  if (previous?.card.id === cardId || next?.card.id === cardId) return;
  const rank = rankBetween(previous?.card.rank ?? null, next?.card.rank ?? null);
  if (rank === null) {
    input.onArrangeProgress(column, newOrder);
    return;
  }
  if ((current.card.progress ?? "todo") !== column || current.card.rank !== rank) {
    input.onSetProgress(cardId, column, rank);
  }
}

function columnTitle(column: FatiaoBoardColumn) {
  return column === "todo" ? <T>待办</T> : column === "in_progress" ? <T>进行中</T> : <T>等我</T>;
}

function columnEmptyHint(column: FatiaoBoardColumn) {
  if (column === "todo") return <T>从上方记一条</T>;
  if (column === "in_progress") return <T>开始处理后在这里跟进</T>;
  return <T>都处理完了</T>;
}

function ColumnShell({
  column,
  count,
  isOver,
  children,
}: {
  readonly column: FatiaoBoardColumn;
  readonly count: number;
  readonly isOver: boolean;
  readonly children: React.ReactNode;
}) {
  const gt = useGT();
  const { setNodeRef } = useDroppable({
    id: columnDroppableId(column),
    data: { column, type: "column" },
  });
  const Icon =
    column === "todo"
      ? CircleIcon
      : column === "in_progress"
        ? CircleDotIcon
        : MessageSquareTextIcon;
  const tone =
    column === "in_progress"
      ? "text-success-foreground"
      : column === "mine"
        ? "text-warning-foreground"
        : "text-muted-foreground";
  return (
    <section
      ref={setNodeRef}
      aria-label={gt`看板列：${{ column: column === "todo" ? "待办" : column === "in_progress" ? "进行中" : "等我" }}`}
      className={cn(
        "flex min-w-0 flex-col rounded-xl border border-border/50 bg-muted/25 p-2.5",
        isOver && isProgressColumn(column) && "outline-2 outline-dashed outline-primary/45",
      )}
      data-fatiao-column={column}
    >
      <div className="flex items-center gap-2 px-0.5 pb-2.5">
        <Icon aria-hidden className={cn("size-4 shrink-0", tone)} />
        <h3 className="text-sm font-semibold">{columnTitle(column)}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      </div>
      {children}
    </section>
  );
}

function SortableBoardCard({
  record,
  column,
  status,
  shell,
  projects,
  projectOptions,
  todayIso,
  canMoveUp,
  canMoveDown,
  onOpen,
  onPrimaryAction,
  onComplete,
  onMoveRelative,
  onSetProgress,
  onSetPlannedDate,
  onSetProject,
  onSetManualOnly,
  onCancel,
  onReopen,
  onDispatch,
  onOpenThread,
  onDelete,
}: {
  readonly record: FatiaoCardRecord;
  readonly column: FatiaoBoardColumn;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly projectOptions: ReadonlyArray<FatiaoProjectOption>;
  readonly todayIso: string;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onComplete: (cardId: string) => void;
  readonly onMoveRelative: (cardId: string, direction: -1 | 1) => void;
  readonly onSetProgress: (cardId: string, progress: FatiaoProgress) => void;
  readonly onSetPlannedDate: (cardId: string, plannedDate: string | null) => void;
  readonly onSetProject: (cardId: string, projectRef: FatiaoProjectRef | null) => void;
  readonly onSetManualOnly: (cardId: string, manualOnly: boolean) => void;
  readonly onCancel: (cardId: string) => void;
  readonly onReopen: (cardId: string) => void;
  readonly onDispatch: (cardId: string) => void;
  readonly onOpenThread: (card: FatiaoCard) => void;
  readonly onDelete: (cardId: string) => void;
}) {
  const gt = useGT();
  const sortable = useSortable({
    id: record.card.id,
    data: { column, type: "card" },
  });
  const style = {
    transform: CSS.Translate.toString(sortable.transform),
    transition: sortable.transition,
    opacity: sortable.isDragging ? 0.3 : 1,
  };
  return (
    <div ref={sortable.setNodeRef} style={style} className="min-w-0">
      <FatiaoCardPresentation
        card={record.card}
        status={status}
        shell={shell}
        projects={projects}
        projectOptions={projectOptions}
        todayIso={todayIso}
        variant="board"
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        dragHandle={
          <FatiaoDragHandle
            label={gt`拖动排序`}
            attributes={sortable.attributes}
            listeners={sortable.listeners}
            setActivatorNodeRef={sortable.setActivatorNodeRef}
          />
        }
        onOpen={onOpen}
        onPrimaryAction={onPrimaryAction}
        onComplete={onComplete}
        onMoveRelative={onMoveRelative}
        onSetProgress={onSetProgress}
        onSetPlannedDate={onSetPlannedDate}
        onSetProject={onSetProject}
        onSetManualOnly={onSetManualOnly}
        onCancel={onCancel}
        onReopen={onReopen}
        onDispatch={onDispatch}
        onOpenThread={onOpenThread}
        onDelete={onDelete}
      />
    </div>
  );
}

export interface FatiaoBoardProps {
  readonly lanes: ColumnsById;
  readonly statuses: ReadonlyMap<string, FatiaoCardStatus>;
  readonly shellsByCardId: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly projectOptions: ReadonlyArray<FatiaoProjectOption>;
  readonly todayIso: string;
  readonly graceEntries: ReadonlyArray<FatiaoGraceEntry>;
  readonly isNarrow: boolean;
  readonly selectedLane: FatiaoBoardColumn;
  readonly onSelectLane: (lane: FatiaoBoardColumn) => void;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onComplete: (cardId: string) => void;
  readonly onMoveRelative: (cardId: string, direction: -1 | 1) => void;
  readonly onSetProgress: (cardId: string, progress: FatiaoProgress, rank?: number) => void;
  readonly onArrangeProgress: (progress: FatiaoProgress, orderedIds: ReadonlyArray<string>) => void;
  readonly onSetPlannedDate: (cardId: string, plannedDate: string | null) => void;
  readonly onSetProject: (cardId: string, projectRef: FatiaoProjectRef | null) => void;
  readonly onSetManualOnly: (cardId: string, manualOnly: boolean) => void;
  readonly onCancel: (cardId: string) => void;
  readonly onReopen: (cardId: string) => void;
  readonly onDelete: (cardId: string) => void;
  readonly onOpenThread: (card: FatiaoCard) => void;
  readonly onDispatch: (cardId: string) => void;
  readonly onUndoGrace: (cardId: string) => void;
}

export function FatiaoBoard(props: FatiaoBoardProps) {
  const gt = useGT();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<FatiaoBoardColumn | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byId = recordsById(props.lanes);
  const activeRecord = activeId === null ? null : (byId.get(activeId) ?? null);

  const moveToProgress = (cardId: string, target: FatiaoProgress) => {
    const record = byId.get(cardId);
    if (record === undefined || (record.card.progress ?? "todo") === target) return;
    const targetCurrent = orderedManualIds(props.lanes, target);
    const next = [...targetCurrent, cardId];
    commitOrderedIds({
      cardId,
      column: target,
      newOrder: next,
      byId,
      onSetProgress: props.onSetProgress,
      onArrangeProgress: props.onArrangeProgress,
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };
  const handleDragOver = (event: DragOverEvent) => {
    setOverColumn(columnFromOver(event.over));
  };
  const handleDragEnd = (event: DragEndEvent) => {
    const draggedId = String(event.active.id);
    const targetColumn = columnFromOver(event.over);
    setActiveId(null);
    setOverColumn(null);
    const activeRecordNow = byId.get(draggedId);
    if (
      activeRecordNow === undefined ||
      event.over === null ||
      targetColumn === null ||
      !isProgressColumn(targetColumn)
    ) {
      return;
    }
    const targetCurrent = orderedManualIds(props.lanes, targetColumn).filter(
      (id) => id !== draggedId,
    );
    const overId = String(event.over.id);
    const overIsCard = isCardOver(event.over);
    let insertBeforeId: string | null = null;
    if (overIsCard && overId !== draggedId && targetCurrent.includes(overId)) {
      const translated = event.active.rect.current.translated;
      const after =
        translated !== null &&
        translated.top + translated.height / 2 > event.over.rect.top + event.over.rect.height / 2;
      if (after) {
        const overIndex = targetCurrent.indexOf(overId);
        insertBeforeId = targetCurrent[overIndex + 1] ?? null;
      } else {
        insertBeforeId = overId;
      }
    }
    const newOrder = moveRankedId(targetCurrent, draggedId, insertBeforeId);
    commitOrderedIds({
      cardId: draggedId,
      column: targetColumn,
      newOrder,
      byId,
      onSetProgress: props.onSetProgress,
      onArrangeProgress: props.onArrangeProgress,
    });
  };
  const handleDragCancel = () => {
    setActiveId(null);
    setOverColumn(null);
  };

  const visibleColumns = props.isNarrow ? [props.selectedLane] : BOARD_COLUMNS;

  return (
    <div className="min-w-0">
      {props.isNarrow ? (
        <div
          className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-border/60 bg-muted/25 p-1"
          role="tablist"
          aria-label={gt`切换看板列`}
        >
          {BOARD_COLUMNS.map((column) => {
            const count = props.lanes[column].length;
            const selected = props.selectedLane === column;
            return (
              <button
                key={column}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => props.onSelectLane(column)}
                className={cn(
                  "flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  selected
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-accent/40 hover:text-foreground",
                )}
              >
                <span>{columnTitle(column)}</span>
                <span className="tabular-nums text-muted-foreground">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className={cn("grid gap-3", props.isNarrow ? "grid-cols-1" : "grid-cols-3")}>
          {visibleColumns.map((column) => {
            const records = props.lanes[column];
            const manualRecords = SORTABLE_COLUMNS.has(column)
              ? records.filter(isManualRecord)
              : [];
            const activeRecords = SORTABLE_COLUMNS.has(column)
              ? records.filter((record) => !isManualRecord(record))
              : records;
            const graceEntries = props.graceEntries.filter(
              (entry) => boardColumnOfGroup(entry.status.group) === column,
            );
            const sortableGraceEntries = SORTABLE_COLUMNS.has(column)
              ? graceEntries.filter(
                  (entry) =>
                    entry.status.group === column ||
                    (column === "in_progress" && entry.status.group === "working"),
                )
              : [];
            const topGraceEntries = graceEntries.filter(
              (entry) => !sortableGraceEntries.includes(entry),
            );
            const manualItems = [
              ...manualRecords.map((record) => ({
                kind: "card" as const,
                key: `card:${record.card.id}`,
                card: record.card,
                record,
              })),
              ...sortableGraceEntries.map((entry) => ({
                kind: "grace" as const,
                key: `grace:${entry.cardId}:${entry.entryId}`,
                card: entry.card,
                entry,
              })),
            ].sort((left, right) => left.card.rank - right.card.rank);
            const isEmpty = records.length === 0 && graceEntries.length === 0;
            return (
              <ColumnShell
                key={column}
                column={column}
                count={records.length}
                isOver={overColumn === column}
              >
                {topGraceEntries.map((entry) => (
                  <div key={`grace:${entry.cardId}:${entry.entryId}`} className="pb-2">
                    <FatiaoGraceRow entry={entry} variant="board" onUndo={props.onUndoGrace} />
                  </div>
                ))}
                {isEmpty ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                    {columnEmptyHint(column)}
                  </p>
                ) : (
                  <div className="flex min-h-16 flex-col gap-2">
                    {SORTABLE_COLUMNS.has(column) ? (
                      <SortableContext
                        id={column}
                        items={manualRecords.map((record) => record.card.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        {manualItems.map((item) => {
                          if (item.kind === "grace") {
                            return (
                              <FatiaoGraceRow
                                key={item.key}
                                entry={item.entry}
                                variant="board"
                                onUndo={props.onUndoGrace}
                              />
                            );
                          }
                          const status = props.statuses.get(item.record.card.id);
                          if (status === undefined) return null;
                          const manualIndex = manualRecords.indexOf(item.record);
                          return (
                            <SortableBoardCard
                              key={item.key}
                              record={item.record}
                              column={column}
                              status={status}
                              shell={props.shellsByCardId.get(item.record.card.id) ?? null}
                              projects={props.projects}
                              projectOptions={props.projectOptions}
                              todayIso={props.todayIso}
                              canMoveUp={manualIndex > 0}
                              canMoveDown={
                                manualIndex !== -1 && manualIndex < manualRecords.length - 1
                              }
                              onOpen={props.onOpen}
                              onPrimaryAction={props.onPrimaryAction}
                              onComplete={props.onComplete}
                              onMoveRelative={props.onMoveRelative}
                              onSetProgress={moveToProgress}
                              onSetPlannedDate={props.onSetPlannedDate}
                              onSetProject={props.onSetProject}
                              onSetManualOnly={props.onSetManualOnly}
                              onCancel={props.onCancel}
                              onReopen={props.onReopen}
                              onDispatch={props.onDispatch}
                              onOpenThread={props.onOpenThread}
                              onDelete={props.onDelete}
                            />
                          );
                        })}
                      </SortableContext>
                    ) : null}
                    {activeRecords.map((record) => {
                      const status = props.statuses.get(record.card.id);
                      if (status === undefined) return null;
                      if (SORTABLE_COLUMNS.has(column) && isManualRecord(record)) return null;
                      return (
                        <FatiaoCardPresentation
                          key={record.card.id}
                          card={record.card}
                          status={status}
                          shell={props.shellsByCardId.get(record.card.id) ?? null}
                          projects={props.projects}
                          projectOptions={props.projectOptions}
                          todayIso={props.todayIso}
                          variant="board"
                          onOpen={props.onOpen}
                          onPrimaryAction={props.onPrimaryAction}
                          onComplete={props.onComplete}
                          onMoveRelative={props.onMoveRelative}
                          onSetProgress={moveToProgress}
                          onSetPlannedDate={props.onSetPlannedDate}
                          onSetProject={props.onSetProject}
                          onSetManualOnly={props.onSetManualOnly}
                          onCancel={props.onCancel}
                          onReopen={props.onReopen}
                          onDispatch={props.onDispatch}
                          onOpenThread={props.onOpenThread}
                          onDelete={props.onDelete}
                        />
                      );
                    })}
                  </div>
                )}
              </ColumnShell>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeRecord === null ? null : (
            <FatiaoCardPresentation
              card={activeRecord.card}
              status={
                props.statuses.get(activeRecord.card.id) ?? {
                  group:
                    (activeRecord.card.progress ?? "todo") === "in_progress"
                      ? "in_progress"
                      : "todo",
                  hint: null,
                  canCompleteManually: true,
                  canCancel: true,
                  canAccept: false,
                  canAdoptPlan: false,
                  canReturn: false,
                  canDispatch: activeRecord.card.manualOnly !== true,
                  canReopen: false,
                  hasLaterConversation: false,
                }
              }
              shell={props.shellsByCardId.get(activeRecord.card.id) ?? null}
              projects={props.projects}
              projectOptions={[]}
              todayIso={props.todayIso}
              variant="overlay"
              onOpen={() => undefined}
            />
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
