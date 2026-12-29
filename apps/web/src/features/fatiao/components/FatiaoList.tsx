import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { FatiaoCard, FatiaoCardRecord, FatiaoLane } from "@t3tools/shared/fatiaoStorage";
import type { ReactNode } from "react";

import type { FatiaoCardStatus } from "../status";
import { FatiaoCardPresentation } from "./FatiaoCardView";

export interface FatiaoListGroup {
  readonly key: string;
  readonly title: ReactNode;
  readonly cards: ReadonlyArray<FatiaoCardRecord>;
}

export interface FatiaoListProps {
  readonly groups: ReadonlyArray<FatiaoListGroup>;
  readonly statuses: ReadonlyMap<string, FatiaoCardStatus>;
  readonly shellsByCardId: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly onOpen: (cardId: string) => void;
  readonly onPrimaryAction: (card: FatiaoCard, status: FatiaoCardStatus) => void;
  readonly onMoveRelative: (cardId: string, direction: -1 | 1) => void;
  readonly onMoveToLane: (cardId: string, lane: FatiaoLane) => void;
  readonly onDispatch: (cardId: string) => void;
  readonly onOpenThread: (card: FatiaoCard) => void;
  readonly onDelete: (cardId: string) => void;
}

export function FatiaoList(props: FatiaoListProps) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      {props.groups.map((group) => (
        <section key={group.key} className="mb-4">
          <div className="flex items-baseline gap-2 px-2 pb-1 pt-2">
            <h3 className="text-sm font-semibold">{group.title}</h3>
            <span className="text-xs tabular-nums text-muted-foreground">{group.cards.length}</span>
          </div>
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            {group.cards.map((record, index) => {
              const status = props.statuses.get(record.card.id);
              if (status === undefined) return null;
              const reorderable =
                record.card.activeAttempt === null &&
                record.card.pendingDispatch === null &&
                record.card.decision === null &&
                (record.card.lane === "idea" || record.card.lane === "ready");
              return (
                <FatiaoCardPresentation
                  key={record.card.id}
                  card={record.card}
                  status={status}
                  shell={props.shellsByCardId.get(record.card.id) ?? null}
                  projects={props.projects}
                  variant="list"
                  canMoveUp={reorderable && index > 0}
                  canMoveDown={reorderable && index < group.cards.length - 1}
                  onOpen={props.onOpen}
                  onPrimaryAction={props.onPrimaryAction}
                  onMoveRelative={props.onMoveRelative}
                  onMoveToLane={props.onMoveToLane}
                  onDispatch={props.onDispatch}
                  onOpenThread={props.onOpenThread}
                  onDelete={props.onDelete}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
