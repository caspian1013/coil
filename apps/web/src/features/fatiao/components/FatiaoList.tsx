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
import type { ReactNode } from "react";

import { cn } from "../../../lib/utils";
import type { FatiaoGraceEntry } from "../grace";
import type { FatiaoProjectOption } from "../projectOptions";
import type { FatiaoCardStatus } from "../status";
import { FatiaoCardPresentation, FatiaoGraceRow } from "./FatiaoCardView";

export type FatiaoListSort = "rank" | "activity" | "in-progress" | "none";

export interface FatiaoListGroup {
  readonly key: string;
  readonly title?: ReactNode;
  readonly count?: number;
  readonly icon?: ReactNode;
  readonly headerAction?: ReactNode;
  readonly cards: ReadonlyArray<FatiaoCardRecord>;
  readonly graceEntries?: ReadonlyArray<FatiaoGraceEntry>;
  readonly callout?: boolean;
  readonly sort?: FatiaoListSort;
}

export interface FatiaoListProps {
  readonly groups: ReadonlyArray<FatiaoListGroup>;
  readonly statuses: ReadonlyMap<string, FatiaoCardStatus>;
  readonly shellsByCardId: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly projectOptions: ReadonlyArray<FatiaoProjectOption>;
  readonly todayIso: string;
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
  readonly onUndoGrace: (cardId: string) => void;
}

type FatiaoListItem =
  | {
      readonly kind: "card";
      readonly key: string;
      readonly record: FatiaoCardRecord;
      readonly status: FatiaoCardStatus;
    }
  | {
      readonly kind: "grace";
      readonly key: string;
      readonly entry: FatiaoGraceEntry;
    };

function itemCard(item: FatiaoListItem): FatiaoCard {
  return item.kind === "card" ? item.record.card : item.entry.card;
}

function itemStatus(item: FatiaoListItem): FatiaoCardStatus {
  return item.kind === "card" ? item.status : item.entry.status;
}

function compareItems(sort: FatiaoListSort, left: FatiaoListItem, right: FatiaoListItem): number {
  if (sort === "none") return 0;
  const leftCard = itemCard(left);
  const rightCard = itemCard(right);
  if (sort === "rank") {
    return leftCard.rank - rightCard.rank || leftCard.id.localeCompare(rightCard.id);
  }
  if (sort === "in-progress") {
    const leftWorking = itemStatus(left).group === "working";
    const rightWorking = itemStatus(right).group === "working";
    if (leftWorking !== rightWorking) return leftWorking ? 1 : -1;
    if (!leftWorking) {
      return leftCard.rank - rightCard.rank || leftCard.id.localeCompare(rightCard.id);
    }
    return (
      rightCard.updatedAt.localeCompare(leftCard.updatedAt) ||
      leftCard.id.localeCompare(rightCard.id)
    );
  }
  return (
    rightCard.updatedAt.localeCompare(leftCard.updatedAt) || leftCard.id.localeCompare(rightCard.id)
  );
}

function isManualMoveable(card: FatiaoCard, status: FatiaoCardStatus): boolean {
  return (
    card.deletedAt === null &&
    card.decision === null &&
    card.activeAttempt === null &&
    card.pendingDispatch === null &&
    (status.group === "todo" || status.group === "in_progress")
  );
}

export function FatiaoList(props: FatiaoListProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {props.groups.map((group) => {
        const cardItems: FatiaoListItem[] = [];
        for (const record of group.cards) {
          const status = props.statuses.get(record.card.id);
          if (status === undefined) continue;
          cardItems.push({
            kind: "card",
            key: `card:${record.card.id}`,
            record,
            status,
          });
        }
        const graceItems: FatiaoListItem[] = (group.graceEntries ?? []).map((entry) => ({
          kind: "grace",
          key: `grace:${entry.cardId}:${entry.entryId}`,
          entry,
        }));
        const items = [...cardItems, ...graceItems];
        if (items.length === 0) return null;
        const sort = group.sort ?? "none";
        if (sort !== "none") items.sort((left, right) => compareItems(sort, left, right));

        const manualCardIds = items
          .filter((item) => item.kind === "card" && isManualMoveable(item.record.card, item.status))
          .map((item) => (item.kind === "card" ? item.record.card.id : ""));
        const headerCount = group.count ?? items.length;

        return (
          <section key={group.key} className="flex flex-col">
            {group.title !== undefined ? (
              <div className="mb-1.5 flex items-center gap-2 px-1">
                {group.icon}
                <h3 className="text-xs font-semibold text-muted-foreground">{group.title}</h3>
                <span className="text-2xs tabular-nums text-muted-foreground/80">
                  · {headerCount}
                </span>
                <span className="flex-1" />
                {group.headerAction}
              </div>
            ) : null}
            <div
              className={cn(
                "overflow-hidden rounded-xl border border-border/70 bg-card shadow-2xs",
                group.callout === true && "border-warning/25 bg-warning-surface/40",
              )}
            >
              <div className="divide-y divide-border/50">
                {items.map((item) => {
                  if (item.kind === "grace") {
                    return (
                      <FatiaoGraceRow
                        key={item.key}
                        entry={item.entry}
                        variant="list"
                        onUndo={props.onUndoGrace}
                      />
                    );
                  }
                  const manualIndex = manualCardIds.indexOf(item.record.card.id);
                  const isManual = manualIndex !== -1;
                  return (
                    <FatiaoCardPresentation
                      key={item.key}
                      card={item.record.card}
                      status={item.status}
                      shell={props.shellsByCardId.get(item.record.card.id) ?? null}
                      projects={props.projects}
                      projectOptions={props.projectOptions}
                      todayIso={props.todayIso}
                      variant="list"
                      canMoveUp={isManual ? manualIndex > 0 : false}
                      canMoveDown={isManual ? manualIndex < manualCardIds.length - 1 : false}
                      onOpen={props.onOpen}
                      onPrimaryAction={props.onPrimaryAction}
                      onComplete={props.onComplete}
                      onMoveRelative={props.onMoveRelative}
                      onSetProgress={props.onSetProgress}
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
            </div>
          </section>
        );
      })}
    </div>
  );
}
