import type { FatiaoCard } from "@t3tools/shared/fatiaoStorage";

import type { FatiaoCardStatus } from "./status";
import type { FatiaoUndoSnapshot } from "./store";

export interface FatiaoGraceEntry {
  readonly entryId: number;
  readonly cardId: string;
  readonly card: FatiaoCard;
  readonly status: FatiaoCardStatus;
  readonly kind: "completed" | "cancelled";
  readonly undoSnapshot: FatiaoUndoSnapshot;
}
