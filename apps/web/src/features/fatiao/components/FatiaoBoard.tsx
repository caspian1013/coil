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
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { FatiaoCard, FatiaoCardRecord, FatiaoLane } from "@t3tools/shared/fatiaoStorage";
import { useGT, T } from "gt-react";
import { CircleDashedIcon, CircleDotIcon, CircleIcon, MessageCircleIcon } from "lucide-react";
import { useState } from "react";

import { moveRankedId, rankBetween } from "../ranks";
import type { FatiaoBoardLane, FatiaoCardStatus } from "../status";
import { FatiaoCardPresentation, FatiaoDragHandle } from "./FatiaoCardView";

const BOARD_LANES: ReadonlyArray<FatiaoBoardLane> = ["idea", "ready", "working", "mine"];
const SORTABLE_LANES: ReadonlySet<FatiaoBoardLane> = new Set(["idea", "ready"]);

function laneDroppableId(lane: FatiaoBoardLane): string {
  return `lane:${lane}`;
}

function laneFromOver(
  over: { readonly data: { readonly current?: unknown } } | null,
): FatiaoBoardLane | null {
  const data = over?.data.current;
  if (typeof data !== "object" || data === null) return null;
  const lane = (data as { readonly lane?: unknown }).lane;
  return lane === "idea" || lane === "ready" || lane === "working" || lane === "mine" ? lane : null;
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

interface LanesById {
  readonly idea: ReadonlyArray<FatiaoCardRecord>;
  readonly ready: ReadonlyArray<FatiaoCardRecord>;
  readonly working: ReadonlyArray<FatiaoCardRecord>;
  readonly mine: ReadonlyArray<FatiaoCardRecord>;
}

function recordsById(lanes: LanesById): Map<string, FatiaoCardRecord> {
  const map = new Map<string, FatiaoCardRecord>();
  for (const lane of BOARD_LANES) {
    for (const record of lanes[lane]) map.set(record.card.id, record);
  }
  return map;
}

function orderedIds(lanes: LanesById, lane: FatiaoLane): ReadonlyArray<string> {
  return lanes[lane].map((record) => record.card.id);
}

function commitOrderedIds(input: {
  readonly cardId: string;
  readonly lane: FatiaoLane;
  readonly newOrder: ReadonlyArray<string>;
  readonly lanes: LanesById;
  readonly onMoveCard: (cardId: string, lane: FatiaoLane, rank: number) => void;
  readonly onRebalanceLane: (lane: FatiaoLane, orderedIds: ReadonlyArray<string>) => void;
  readonly byId: ReadonlyMap<string, FatiaoCardRecord>;
}) {
  const { cardId, lane, newOrder, byId } = input;
  const index = newOrder.indexOf(cardId);
  if (index === -1) return;
  const previous = index > 0 ? byId.get(newOrder[index - 1]!) : undefined;
  const next = index < newOrder.length - 1 ? byId.get(newOrder[index + 1]!) : undefined;
  const current = byId.get(cardId);
  if (current === undefined) return;
  if (previous?.card.id === cardId || next?.card.id === cardId) return;
  const rank = rankBetween(previous?.card.rank ?? null, next?.card.rank ?? null);
  if (rank === null) {
    input.onRebalanceLane(lane, newOrder);
    return;
  }
  if (current.card.lane !== lane || current.card.rank !== rank) {
    input.onMoveCard(cardId, lane, rank);
  }
}

function LaneDropZone({
  lane,
  count,
  hint,
  tone,
  isOver,
  isNarrow,
  children,
}: {
  readonly lane: FatiaoBoardLane;
  readonly count: number;
  readonly hint: React.ReactNode;
  readonly tone: string;
  readonly isOver: boolean;
  readonly isNarrow: boolean;
  readonly children: React.ReactNode;
}) {
  const { setNodeRef } = useDroppable({
    id: laneDroppableId(lane),
    data: { lane, type: "lane" },
  });
  const gt = useGT();
  const title =
    lane === "idea" ? (
      <T>想法</T>
    ) : lane === "ready" ? (
      <T>待开工</T>
    ) : lane === "working" ? (
      <T>进行中</T>
    ) : (
      <T>等我</T>
    );
  const Icon =
    lane === "idea"
      ? CircleDashedIcon
      : lane === "ready"
        ? CircleIcon
        : lane === "working"
          ? CircleDotIcon
          : MessageCircleIcon;
  const narrowClass = isNarrow ? "block" : lane === "mine" ? "block min-w-0" : "block min-w-0";
  return (
    <section
      ref={setNodeRef}
      aria-label={gt`${{ lane: lane === "idea" ? "想法" : lane === "ready" ? "待开工" : lane === "working" ? "进行中" : "等我" }}`}
      className={`min-w-0 rounded-lg ${narrowClass} ${
        isOver ? "outline-2 outline-dashed outline-primary/50" : ""
      }`}
      data-fatiao-lane={lane}
    >
      <div className="flex items-center gap-2 px-1 pb-3 pt-0.5">
        <Icon aria-hidden className={`size-4 shrink-0 ${tone}`} />
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {count}
          {lane === "working" ? " / 3" : ""}
        </span>
      </div>
      {hint}
      <div className="flex min-h-12 flex-col gap-3">{children}</div>
    </section>
  );
}

function SortableBoardCard({
  record,
  status,
  shell,
  projects,
  canMoveUp,
  canMoveDown,
  onOpen,
  onPrimaryAction,
  onMoveRelative,
  onMoveToLane,
  onDispatch,
  onOpenThread,
  onDelete,
}: {
  readonly record: FatiaoCardRecord;
  readonly status: FatiaoCardStatus;
  readonly shell: EnvironmentThreadShell | null;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onMoveRelative: (cardId: string, direction: -1 | 1) => void;
  readonly onMoveToLane: (cardId: string, lane: FatiaoLane) => void;
  readonly onDispatch: (cardId: string) => void;
  readonly onOpenThread: (card: FatiaoCard) => void;
  readonly onDelete: (cardId: string) => void;
}) {
  const gt = useGT();
  const sortable = useSortable({
    id: record.card.id,
    data: { lane: record.card.lane, type: "card" },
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
        onMoveRelative={onMoveRelative}
        onMoveToLane={onMoveToLane}
        onDispatch={onDispatch}
        onOpenThread={onOpenThread}
        onDelete={onDelete}
      />
    </div>
  );
}

export interface FatiaoBoardProps {
  readonly lanes: LanesById;
  readonly statuses: ReadonlyMap<string, FatiaoCardStatus>;
  readonly shellsByCardId: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly isNarrow: boolean;
  readonly selectedLane: FatiaoBoardLane;
  readonly onSelectLane: (lane: FatiaoBoardLane) => void;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onPreviewDispatch: (cardId: string) => void;
  readonly onMoveCard: (cardId: string, lane: FatiaoLane, rank: number) => void;
  readonly onRebalanceLane: (lane: FatiaoLane, orderedIds: ReadonlyArray<string>) => void;
  readonly onDelete: (cardId: string) => void;
  readonly onOpenThread: (card: FatiaoCard) => void;
  readonly onDispatch: (cardId: string) => void;
}

export function FatiaoBoard(props: FatiaoBoardProps) {
  const gt = useGT();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overLane, setOverLane] = useState<FatiaoBoardLane | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byId = recordsById(props.lanes);
  const activeRecord = activeId === null ? null : (byId.get(activeId) ?? null);

  const moveByMenu = (cardId: string, direction: -1 | 1) => {
    const record = byId.get(cardId);
    if (record === undefined) return;
    if (record.card.lane !== "idea" && record.card.lane !== "ready") return;
    const lane = record.card.lane;
    const current = orderedIds(props.lanes, lane);
    const index = current.indexOf(cardId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(targetIndex, 0, moved);
    commitOrderedIds({
      cardId,
      lane,
      newOrder: next,
      lanes: props.lanes,
      byId,
      onMoveCard: props.onMoveCard,
      onRebalanceLane: props.onRebalanceLane,
    });
  };

  const moveToLane = (cardId: string, targetLane: FatiaoLane) => {
    const record = byId.get(cardId);
    if (record === undefined || record.card.lane === targetLane) return;
    const targetCurrent = orderedIds(props.lanes, targetLane);
    const next = [...targetCurrent, cardId];
    commitOrderedIds({
      cardId,
      lane: targetLane,
      newOrder: next,
      lanes: props.lanes,
      byId,
      onMoveCard: props.onMoveCard,
      onRebalanceLane: props.onRebalanceLane,
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };
  const handleDragOver = (event: DragOverEvent) => {
    setOverLane(laneFromOver(event.over));
  };
  const handleDragEnd = (event: DragEndEvent) => {
    const draggedId = String(event.active.id);
    const targetLane = laneFromOver(event.over);
    setActiveId(null);
    setOverLane(null);
    const activeRecordNow = byId.get(draggedId);
    if (activeRecordNow === undefined || event.over === null || targetLane === null) return;
    if (targetLane === "working") {
      props.onPreviewDispatch(draggedId);
      return;
    }
    if (targetLane !== "idea" && targetLane !== "ready") return;
    const targetCurrent = orderedIds(props.lanes, targetLane).filter((id) => id !== draggedId);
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
      lane: targetLane,
      newOrder,
      lanes: props.lanes,
      byId,
      onMoveCard: props.onMoveCard,
      onRebalanceLane: props.onRebalanceLane,
    });
  };
  const handleDragCancel = () => {
    setActiveId(null);
    setOverLane(null);
  };

  const workingCount = props.lanes.working.length;
  const visibleLanes = props.isNarrow ? [props.selectedLane] : BOARD_LANES;
  return (
    <div className="min-w-0">
      {props.isNarrow ? (
        <div
          className="mb-3 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1"
          role="group"
          aria-label={gt`切换看板列`}
        >
          {BOARD_LANES.map((lane) => {
            const count = props.lanes[lane].length;
            const selected = props.selectedLane === lane;
            return (
              <button
                key={lane}
                type="button"
                aria-pressed={selected}
                onClick={() => props.onSelectLane(lane)}
                className={`flex h-10 items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                  selected
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {lane === "idea" ? (
                  <T>想法</T>
                ) : lane === "ready" ? (
                  <T>待开工</T>
                ) : lane === "working" ? (
                  <T>进行中</T>
                ) : (
                  <T>等我</T>
                )}
                <span className="tabular-nums text-muted-foreground">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {workingCount >= 3 ? (
        <p className="mb-3 rounded-md bg-warning-surface px-3 py-2 text-xs text-warning-foreground">
          <T>进行中已达建议上限 3 张，可先让部分卡片留在待开工。</T>
        </p>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="grid grid-cols-1 gap-4 @[560px]:grid-cols-2 @[980px]:grid-cols-4">
          {visibleLanes.map((lane) => {
            const records = props.lanes[lane];
            const tone =
              lane === "working"
                ? "text-success-foreground"
                : lane === "mine"
                  ? "text-warning-foreground"
                  : "text-muted-foreground";
            const hint =
              lane === "working" && records.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                  <T>派发后在这里跟进</T>
                </p>
              ) : records.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                  {lane === "idea" ? (
                    <T>从上方记一条</T>
                  ) : lane === "ready" ? (
                    <T>把想法移到这里</T>
                  ) : (
                    <T>都处理完了</T>
                  )}
                </p>
              ) : null;
            const sortable = SORTABLE_LANES.has(lane);
            const content = sortable
              ? records.map((record, index) => {
                  const status = props.statuses.get(record.card.id);
                  if (status === undefined) return null;
                  return (
                    <SortableBoardCard
                      key={record.card.id}
                      record={record}
                      status={status}
                      shell={props.shellsByCardId.get(record.card.id) ?? null}
                      projects={props.projects}
                      canMoveUp={index > 0}
                      canMoveDown={index < records.length - 1}
                      onOpen={props.onOpen}
                      onPrimaryAction={props.onPrimaryAction}
                      onMoveRelative={moveByMenu}
                      onMoveToLane={moveToLane}
                      onDispatch={props.onDispatch}
                      onOpenThread={props.onOpenThread}
                      onDelete={props.onDelete}
                    />
                  );
                })
              : records.map((record) => {
                  const status = props.statuses.get(record.card.id);
                  if (status === undefined) return null;
                  return (
                    <FatiaoCardPresentation
                      key={record.card.id}
                      card={record.card}
                      status={status}
                      shell={props.shellsByCardId.get(record.card.id) ?? null}
                      projects={props.projects}
                      variant="board"
                      onOpen={props.onOpen}
                      onPrimaryAction={props.onPrimaryAction}
                      onMoveRelative={moveByMenu}
                      onMoveToLane={moveToLane}
                      onDispatch={props.onDispatch}
                      onOpenThread={props.onOpenThread}
                      onDelete={props.onDelete}
                    />
                  );
                });
            return (
              <LaneDropZone
                key={lane}
                lane={lane}
                count={records.length}
                hint={hint}
                tone={tone}
                isOver={
                  overLane === lane && (lane === "idea" || lane === "ready" || lane === "working")
                }
                isNarrow={props.isNarrow}
              >
                {sortable ? (
                  <SortableContext
                    id={lane}
                    items={records.map((record) => record.card.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {content}
                  </SortableContext>
                ) : (
                  content
                )}
              </LaneDropZone>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeRecord === null ? null : (
            <FatiaoCardPresentation
              card={activeRecord.card}
              status={
                props.statuses.get(activeRecord.card.id) ?? {
                  group: activeRecord.card.lane,
                  hint: null,
                  canAccept: false,
                  canReturn: false,
                  canDispatch: true,
                  canReopen: false,
                  hasLaterConversation: false,
                }
              }
              shell={props.shellsByCardId.get(activeRecord.card.id) ?? null}
              projects={props.projects}
              variant="overlay"
              overlay
              onOpen={() => undefined}
              onPrimaryAction={() => undefined}
            />
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
