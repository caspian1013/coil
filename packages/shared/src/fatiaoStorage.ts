import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";

import { fileContentRevision } from "./fileContentRevision.ts";

export const FATIAO_SCHEMA_VERSION = 1 as const;
export const FATIAO_ROOT_DIR = "fatiao";
export const FATIAO_META_PATH = "fatiao/meta.json";
export const FATIAO_CARDS_DIR = "fatiao/cards";
export const FATIAO_CARD_SUFFIX = ".json";
export const FATIAO_BACKUP_SUFFIX = ".bak.json";
export const FATIAO_ATTEMPTS_DIR_SUFFIX = ".attempts";

const SAFE_FILE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const MONTH_KEY = /^(\d{4})-(\d{2})$/;
const PREVIEW_LIMIT = 4_000;

export type FatiaoLane = "idea" | "ready";
export type FatiaoIntent = "research" | "plan" | "implement";
export type FatiaoProgress = "todo" | "in_progress";
export type FatiaoThreadMode = "new" | "existing";
export type FatiaoWorkspaceMode = "local" | "worktree";
export type FatiaoDispatchStatus =
  | "pending"
  | "sent"
  | "unknown"
  | "rejected"
  | "verified_not_created";

export interface FatiaoProjectRef {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly projectTitle?: string | undefined;
}

export interface FatiaoAdoptedPlan {
  readonly attemptId: string;
  readonly round: number;
  readonly threadId: ThreadId | null;
  readonly runId: RunId | null;
  readonly summary: string;
  readonly at: string;
}

export interface FatiaoTarget {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly projectTitle?: string | undefined;
  readonly modelSelection?: ModelSelection | undefined;
  readonly runtimeMode?: RuntimeMode | undefined;
  readonly interactionMode?: ProviderInteractionMode | undefined;
}

export interface FatiaoResolvedTarget extends FatiaoTarget {
  readonly projectTitle: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
}

export interface FatiaoSourceRef {
  readonly id: string;
  readonly citation: AssistantCitation;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly threadTitle?: string | undefined;
  readonly capturedAt: string;
}

export interface FatiaoWorkspacePlan {
  readonly mode: FatiaoWorkspaceMode;
  readonly baseBranch?: string | null | undefined;
  readonly plainProjectBaseBranch?: string | null | undefined;
  readonly startFromOrigin?: boolean | undefined;
  readonly worktreeRepositories?: ReadonlyArray<{ readonly path: string }> | undefined;
  readonly worktreePath?: string | null | undefined;
  readonly branch?: string | null | undefined;
}

export interface FatiaoThreadBinding {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
}

export interface FatiaoPendingDispatch {
  readonly attemptId: string;
  readonly commandId: CommandId;
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly threadMode: FatiaoThreadMode;
  readonly round: number;
  readonly target: FatiaoResolvedTarget;
  readonly workspace: FatiaoWorkspacePlan;
  readonly title: string;
  readonly prompt: string;
  readonly acceptance: string;
  readonly intent: FatiaoIntent;
  readonly createdAt: string;
}

export interface FatiaoPendingDraft {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly draftId: string;
  readonly prompt: string;
  readonly createdAt: string;
}

export interface FatiaoAttemptPointer {
  readonly id: string;
  readonly commandId: CommandId;
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly runId: RunId | null;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly round: number;
  readonly workspace?: FatiaoWorkspacePlan | undefined;
  readonly status: FatiaoDispatchStatus;
  readonly needsReceiptBackfill?: boolean | undefined;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly error?: string | null | undefined;
}

export type FatiaoAcceptedDecision = {
  readonly kind: "accepted";
  readonly at: string;
  readonly attemptId: string;
  readonly round: number;
  readonly threadId: ThreadId | null;
  readonly runId: RunId | null;
  readonly scope: string;
  readonly delivery: string;
  readonly hadLaterConversation?: boolean | undefined;
};

export type FatiaoCompletedDecision = {
  readonly kind: "completed";
  readonly at: string;
  readonly note?: string | undefined;
};

export type FatiaoCancelledDecision = {
  readonly kind: "cancelled";
  readonly at: string;
  readonly reason?: string | undefined;
};

export type FatiaoTerminalDecision =
  | FatiaoCompletedDecision
  | FatiaoCancelledDecision
  | FatiaoAcceptedDecision;

export type FatiaoPlanAdoptedDecision = {
  readonly kind: "plan_adopted";
  readonly at: string;
  readonly attemptId: string;
  readonly round: number;
  readonly threadId: ThreadId | null;
  readonly runId: RunId | null;
  readonly summary: string;
};

export type FatiaoDecision =
  | FatiaoTerminalDecision
  | FatiaoPlanAdoptedDecision
  | {
      readonly kind: "returned";
      readonly at: string;
      readonly attemptId: string;
      readonly round: number;
      readonly note: string;
    }
  | {
      readonly kind: "reopened";
      readonly at: string;
      readonly attemptId: string | null;
      readonly round: number;
    };

export interface FatiaoCard {
  readonly id: string;
  readonly schemaVersion: typeof FATIAO_SCHEMA_VERSION;
  readonly title: string;
  readonly body: string;
  readonly sourceRefs: ReadonlyArray<FatiaoSourceRef>;
  readonly project?: FatiaoProjectRef | null | undefined;
  readonly target: FatiaoTarget | null;
  readonly intent: FatiaoIntent | null;
  readonly progress?: FatiaoProgress | undefined;
  readonly plannedDate?: string | null | undefined;
  readonly manualOnly?: boolean | undefined;
  readonly adoptedPlan?: FatiaoAdoptedPlan | null | undefined;
  readonly version?: number | undefined;
  readonly acceptance: string;
  readonly rank: number;
  readonly blockedBy: ReadonlyArray<string>;
  readonly activeAttempt: FatiaoAttemptPointer | null;
  readonly decision: FatiaoTerminalDecision | null;
  readonly decisions: ReadonlyArray<FatiaoDecision>;
  readonly lane: FatiaoLane;
  readonly round: number;
  readonly threadBinding: FatiaoThreadBinding | null;
  readonly pendingDispatch: FatiaoPendingDispatch | null;
  readonly pendingDraft: FatiaoPendingDraft | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export interface FatiaoExportBundle {
  readonly kind: "fatiao-export";
  readonly schemaVersion: typeof FATIAO_SCHEMA_VERSION;
  readonly exportedAt: string;
  readonly cards: ReadonlyArray<FatiaoCard>;
  readonly attempts: ReadonlyArray<FatiaoAttempt>;
}

export interface FatiaoImportExisting {
  readonly cards: ReadonlyArray<FatiaoCard>;
  readonly attempts: ReadonlyArray<FatiaoAttempt>;
}

export interface FatiaoImportConflict {
  readonly cardId: string;
  readonly existing: FatiaoCard;
  readonly incoming: FatiaoCard;
}

export interface FatiaoImportPlan {
  readonly newCards: ReadonlyArray<FatiaoCard>;
  readonly identicalCardIds: ReadonlyArray<string>;
  readonly conflicts: ReadonlyArray<FatiaoImportConflict>;
  readonly newAttempts: ReadonlyArray<FatiaoAttempt>;
  readonly identicalAttemptIds: ReadonlyArray<string>;
}

export interface FatiaoAttempt {
  readonly id: string;
  readonly cardId: string;
  readonly schemaVersion: typeof FATIAO_SCHEMA_VERSION;
  readonly round: number;
  readonly commandId: CommandId;
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly runId: RunId | null;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly threadMode: FatiaoThreadMode;
  readonly intent: FatiaoIntent;
  readonly title: string;
  readonly prompt: string;
  readonly acceptance: string;
  readonly target: FatiaoResolvedTarget;
  readonly workspace: FatiaoWorkspacePlan;
  readonly dispatchStatus: FatiaoDispatchStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly sentAt?: string | null | undefined;
  readonly error?: string | null | undefined;
}

export interface FatiaoMeta {
  readonly kind: "fatiao-data-dir";
  readonly schemaVersion: typeof FATIAO_SCHEMA_VERSION;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
  readonly createdAt: string;
}

export interface FatiaoCardRecord {
  readonly card: FatiaoCard;
  readonly path: string;
  readonly revision: string;
}

export interface FatiaoReadResult {
  readonly status: "missing" | "ok" | "error";
  readonly contents?: string | undefined;
  readonly revision?: string | undefined;
  readonly truncated?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly code?: string | undefined;
  readonly message?: string | undefined;
}

export interface FatiaoWriteResult {
  readonly status: "ok" | "conflict" | "error";
  readonly code?: string | undefined;
  readonly message?: string | undefined;
}

export interface FatiaoListEntry {
  readonly path: string;
  readonly kind: "file" | "directory";
}

export interface FatiaoListResult {
  readonly status: "ok" | "root_missing" | "error";
  readonly entries?: ReadonlyArray<FatiaoListEntry> | undefined;
  readonly truncated?: boolean | undefined;
  readonly code?: string | undefined;
  readonly message?: string | undefined;
}

export interface FatiaoFileStore {
  listEntries(directoryPath: string): Promise<FatiaoListResult>;
  readFile(
    relativePath: string,
    options?: { readonly allowMissing?: boolean },
  ): Promise<FatiaoReadResult>;
  writeFile(
    relativePath: string,
    contents: string,
    options?: { readonly ifRevisions?: ReadonlyArray<string> },
  ): Promise<FatiaoWriteResult>;
}

export type FatiaoScanDirectoryState =
  | "missing_root"
  | "uninitialized"
  | "cards_missing"
  | "empty"
  | "has_cards";

export type FatiaoScanIssueReason =
  | "corrupt_json"
  | "invalid_card"
  | "truncated"
  | "read_failed"
  | "binary"
  | "directory_truncated"
  | "access_failed";

export interface FatiaoScanIssue {
  readonly path: string;
  readonly reason: FatiaoScanIssueReason;
  readonly message: string;
  readonly preview?: string | undefined;
  readonly revision?: string | null | undefined;
}

export interface FatiaoScanResult {
  readonly directoryState: FatiaoScanDirectoryState;
  readonly meta: FatiaoMeta | null;
  readonly metaIssue: FatiaoScanIssue | null;
  readonly wrongOwner: FatiaoMeta | null;
  readonly rootError: string | null;
  readonly accessError: { readonly path: string; readonly message: string } | null;
  readonly cards: ReadonlyArray<FatiaoCardRecord>;
  readonly issues: ReadonlyArray<FatiaoScanIssue>;
  readonly truncated: boolean;
}

export interface FatiaoAttemptRecord {
  readonly attempt: FatiaoAttempt;
  readonly path: string;
  readonly revision: string;
}

export interface FatiaoSaveResult {
  readonly status: "saved" | "conflict" | "backup_failed" | "card_missing" | "truncated" | "error";
  readonly revision?: string | undefined;
  readonly backupRevision?: string | undefined;
  readonly disk?: FatiaoCardRecord | undefined;
  readonly message?: string | undefined;
}

export interface FatiaoAttemptWriteResult {
  readonly status: "saved" | "conflict" | "missing" | "error";
  readonly revision?: string | undefined;
  readonly disk?: FatiaoAttemptRecord | undefined;
  readonly message?: string | undefined;
}

export interface FatiaoWriteFileStoreOptions {
  readonly allowMissing?: boolean;
}

export function fatiaoMonthKey(createdAt: string): string {
  // oxlint-disable-next-line effecttsgo/global-date -- month folders follow calendar time, not Effect time
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid Fatiao timestamp: ${createdAt}`);
  }
  return date.toISOString().slice(0, 7);
}

export function fatiaoCardDirectoryPath(createdAt: string): string {
  return `${FATIAO_CARDS_DIR}/${fatiaoMonthKey(createdAt)}`;
}

export function fatiaoCardPath(createdAt: string, cardId: string): string {
  return `${fatiaoCardDirectoryPath(createdAt)}/${cardId}${FATIAO_CARD_SUFFIX}`;
}

export function fatiaoCardBackupPath(createdAt: string, cardId: string): string {
  return `${fatiaoCardDirectoryPath(createdAt)}/${cardId}${FATIAO_BACKUP_SUFFIX}`;
}

export function fatiaoAttemptsDirectoryPath(createdAt: string, cardId: string): string {
  return `${fatiaoCardDirectoryPath(createdAt)}/${cardId}${FATIAO_ATTEMPTS_DIR_SUFFIX}`;
}

export function fatiaoAttemptPath(createdAt: string, cardId: string, attemptId: string): string {
  return `${fatiaoAttemptsDirectoryPath(createdAt, cardId)}/${attemptId}${FATIAO_CARD_SUFFIX}`;
}

export function fatiaoCardIdFromFileName(fileName: string): string | null {
  if (!fileName.endsWith(FATIAO_CARD_SUFFIX) || fileName.endsWith(FATIAO_BACKUP_SUFFIX)) {
    return null;
  }
  const id = fileName.slice(0, -FATIAO_CARD_SUFFIX.length);
  return SAFE_FILE_ID.test(id) ? id : null;
}

export function fatiaoAttemptsCardIdFromDirectoryName(name: string): string | null {
  if (!name.endsWith(FATIAO_ATTEMPTS_DIR_SUFFIX)) return null;
  const id = name.slice(0, -FATIAO_ATTEMPTS_DIR_SUFFIX.length);
  return SAFE_FILE_ID.test(id) ? id : null;
}

function baseNameOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? path : path.slice(slash + 1);
}

export function serializeFatiaoCard(card: FatiaoCard): string {
  return `${JSON.stringify(card, null, 2)}\n`;
}

export function serializeFatiaoAttempt(attempt: FatiaoAttempt): string {
  return `${JSON.stringify(attempt, null, 2)}\n`;
}

export function serializeFatiaoMeta(meta: FatiaoMeta): string {
  return `${JSON.stringify(meta, null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLane(value: unknown): value is FatiaoLane {
  return value === "idea" || value === "ready";
}

function isIntent(value: unknown): value is FatiaoIntent {
  return value === "research" || value === "plan" || value === "implement";
}

function isProgress(value: unknown): value is FatiaoProgress {
  return value === "todo" || value === "in_progress";
}

function isPlannedDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isProjectRef(value: unknown): value is FatiaoProjectRef {
  return (
    isRecord(value) &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.projectId) &&
    (value.projectTitle === undefined || typeof value.projectTitle === "string")
  );
}

function isAdoptedPlan(value: unknown): value is FatiaoAdoptedPlan {
  return (
    isRecord(value) &&
    isNonEmptyString(value.attemptId) &&
    isFiniteNumber(value.round) &&
    (value.threadId === null || isNonEmptyString(value.threadId)) &&
    (value.runId === null || isNonEmptyString(value.runId)) &&
    typeof value.summary === "string" &&
    isIsoTimestamp(value.at)
  );
}

function isThreadMode(value: unknown): value is FatiaoThreadMode {
  return value === "new" || value === "existing";
}

function isWorkspaceMode(value: unknown): value is FatiaoWorkspaceMode {
  return value === "local" || value === "worktree";
}

function isDispatchStatus(value: unknown): value is FatiaoDispatchStatus {
  return (
    value === "pending" ||
    value === "sent" ||
    value === "unknown" ||
    value === "rejected" ||
    value === "verified_not_created"
  );
}

function isModelSelection(value: unknown): value is ModelSelection {
  return isRecord(value) && isNonEmptyString(value.instanceId) && typeof value.model === "string";
}

function isAssistantCitation(value: unknown): value is AssistantCitation {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.threadId) &&
    isNonEmptyString(value.messageId) &&
    isNonEmptyString(value.text) &&
    isFiniteNumber(value.start) &&
    isFiniteNumber(value.end) &&
    typeof value.prefix === "string" &&
    typeof value.suffix === "string" &&
    (value.comment === undefined || typeof value.comment === "string")
  );
}

function isTarget(value: unknown): value is FatiaoTarget {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.projectId) &&
    (value.projectTitle === undefined || typeof value.projectTitle === "string") &&
    (value.modelSelection === undefined || isModelSelection(value.modelSelection)) &&
    (value.runtimeMode === undefined || typeof value.runtimeMode === "string") &&
    (value.interactionMode === undefined || typeof value.interactionMode === "string")
  );
}

function isResolvedTarget(value: unknown): value is FatiaoResolvedTarget {
  return (
    isTarget(value) &&
    isRecord(value) &&
    typeof value.projectTitle === "string" &&
    isModelSelection(value.modelSelection) &&
    isNonEmptyString(value.runtimeMode) &&
    isNonEmptyString(value.interactionMode)
  );
}

function isWorkspacePlan(value: unknown): value is FatiaoWorkspacePlan {
  if (!isRecord(value) || !isWorkspaceMode(value.mode)) return false;
  if (
    value.baseBranch !== undefined &&
    value.baseBranch !== null &&
    typeof value.baseBranch !== "string"
  ) {
    return false;
  }
  if (
    value.plainProjectBaseBranch !== undefined &&
    value.plainProjectBaseBranch !== null &&
    typeof value.plainProjectBaseBranch !== "string"
  ) {
    return false;
  }
  if (value.startFromOrigin !== undefined && typeof value.startFromOrigin !== "boolean") {
    return false;
  }
  if (
    value.worktreePath !== undefined &&
    value.worktreePath !== null &&
    typeof value.worktreePath !== "string"
  ) {
    return false;
  }
  if (value.branch !== undefined && value.branch !== null && typeof value.branch !== "string") {
    return false;
  }
  if (value.worktreeRepositories !== undefined) {
    if (
      !Array.isArray(value.worktreeRepositories) ||
      value.worktreeRepositories.some((entry) => !isRecord(entry) || typeof entry.path !== "string")
    ) {
      return false;
    }
  }
  return true;
}

function isSourceRef(value: unknown): value is FatiaoSourceRef {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isAssistantCitation(value.citation) &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.threadId) &&
    (value.threadTitle === undefined || typeof value.threadTitle === "string") &&
    isIsoTimestamp(value.capturedAt)
  );
}

function isThreadBinding(value: unknown): value is FatiaoThreadBinding {
  return (
    isRecord(value) &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.projectId) &&
    isNonEmptyString(value.threadId)
  );
}

function isPendingDispatch(value: unknown): value is FatiaoPendingDispatch {
  return (
    isRecord(value) &&
    isNonEmptyString(value.attemptId) &&
    isNonEmptyString(value.commandId) &&
    isNonEmptyString(value.threadId) &&
    isNonEmptyString(value.messageId) &&
    isThreadMode(value.threadMode) &&
    isFiniteNumber(value.round) &&
    isResolvedTarget(value.target) &&
    isWorkspacePlan(value.workspace) &&
    typeof value.title === "string" &&
    typeof value.prompt === "string" &&
    typeof value.acceptance === "string" &&
    isIntent(value.intent) &&
    isIsoTimestamp(value.createdAt)
  );
}

function isPendingDraft(value: unknown): value is FatiaoPendingDraft {
  return (
    isRecord(value) &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.projectId) &&
    isNonEmptyString(value.threadId) &&
    isNonEmptyString(value.draftId) &&
    typeof value.prompt === "string" &&
    isIsoTimestamp(value.createdAt)
  );
}

function isAttemptPointer(value: unknown): value is FatiaoAttemptPointer {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.commandId) &&
    isNonEmptyString(value.threadId) &&
    isNonEmptyString(value.messageId) &&
    (value.runId === null || isNonEmptyString(value.runId)) &&
    isNonEmptyString(value.environmentId) &&
    isNonEmptyString(value.projectId) &&
    isFiniteNumber(value.round) &&
    (value.workspace === undefined || isWorkspacePlan(value.workspace)) &&
    isDispatchStatus(value.status) &&
    (value.needsReceiptBackfill === undefined || typeof value.needsReceiptBackfill === "boolean") &&
    isIsoTimestamp(value.createdAt) &&
    isIsoTimestamp(value.updatedAt) &&
    (value.error === undefined || value.error === null || typeof value.error === "string")
  );
}

function isAcceptedDecision(value: unknown): value is FatiaoAcceptedDecision {
  return (
    isRecord(value) &&
    value.kind === "accepted" &&
    isIsoTimestamp(value.at) &&
    isNonEmptyString(value.attemptId) &&
    isFiniteNumber(value.round) &&
    (value.threadId === null || isNonEmptyString(value.threadId)) &&
    (value.runId === null || isNonEmptyString(value.runId)) &&
    typeof value.scope === "string" &&
    typeof value.delivery === "string" &&
    (value.hadLaterConversation === undefined || typeof value.hadLaterConversation === "boolean")
  );
}

function isCompletedDecision(value: unknown): value is FatiaoCompletedDecision {
  return (
    isRecord(value) &&
    value.kind === "completed" &&
    isIsoTimestamp(value.at) &&
    (value.note === undefined || typeof value.note === "string")
  );
}

function isCancelledDecision(value: unknown): value is FatiaoCancelledDecision {
  return (
    isRecord(value) &&
    value.kind === "cancelled" &&
    isIsoTimestamp(value.at) &&
    (value.reason === undefined || typeof value.reason === "string")
  );
}

function isTerminalDecision(value: unknown): value is FatiaoTerminalDecision {
  return isAcceptedDecision(value) || isCompletedDecision(value) || isCancelledDecision(value);
}

function isPlanAdoptedDecision(value: unknown): value is FatiaoPlanAdoptedDecision {
  return (
    isRecord(value) &&
    value.kind === "plan_adopted" &&
    isIsoTimestamp(value.at) &&
    isNonEmptyString(value.attemptId) &&
    isFiniteNumber(value.round) &&
    (value.threadId === null || isNonEmptyString(value.threadId)) &&
    (value.runId === null || isNonEmptyString(value.runId)) &&
    typeof value.summary === "string"
  );
}

function isDecision(value: unknown): value is FatiaoDecision {
  if (!isRecord(value) || !isIsoTimestamp(value.at)) return false;
  if (value.kind === "accepted") return isAcceptedDecision(value);
  if (value.kind === "completed") return isCompletedDecision(value);
  if (value.kind === "cancelled") return isCancelledDecision(value);
  if (value.kind === "plan_adopted") return isPlanAdoptedDecision(value);
  if (value.kind === "returned") {
    return (
      isNonEmptyString(value.attemptId) &&
      isFiniteNumber(value.round) &&
      typeof value.note === "string"
    );
  }
  if (value.kind === "reopened") {
    return (
      (value.attemptId === null || isNonEmptyString(value.attemptId)) && isFiniteNumber(value.round)
    );
  }
  return false;
}

export function normalizeFatiaoCard(card: FatiaoCard): FatiaoCard {
  const project =
    card.project !== undefined
      ? card.project
      : card.target === null
        ? null
        : {
            environmentId: card.target.environmentId,
            projectId: card.target.projectId,
            ...(card.target.projectTitle === undefined
              ? {}
              : { projectTitle: card.target.projectTitle }),
          };
  return {
    ...card,
    project,
    intent: card.intent ?? null,
    progress: card.progress ?? "todo",
    plannedDate: card.plannedDate ?? null,
    manualOnly: card.manualOnly ?? false,
    adoptedPlan: card.adoptedPlan ?? null,
    version: card.version ?? 1,
  };
}

export function parseFatiaoCard(raw: string): FatiaoCard | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    value.schemaVersion !== FATIAO_SCHEMA_VERSION ||
    !isNonEmptyString(value.id) ||
    typeof value.title !== "string" ||
    typeof value.body !== "string" ||
    !Array.isArray(value.sourceRefs) ||
    !value.sourceRefs.every(isSourceRef) ||
    (value.project !== undefined && value.project !== null && !isProjectRef(value.project)) ||
    (value.target !== null && !isTarget(value.target)) ||
    (value.intent !== undefined && value.intent !== null && !isIntent(value.intent)) ||
    (value.progress !== undefined && !isProgress(value.progress)) ||
    (value.plannedDate !== undefined &&
      value.plannedDate !== null &&
      !isPlannedDate(value.plannedDate)) ||
    (value.manualOnly !== undefined && typeof value.manualOnly !== "boolean") ||
    (value.adoptedPlan !== undefined &&
      value.adoptedPlan !== null &&
      !isAdoptedPlan(value.adoptedPlan)) ||
    (value.version !== undefined &&
      (!isFiniteNumber(value.version) || !Number.isInteger(value.version) || value.version < 1)) ||
    typeof value.acceptance !== "string" ||
    !isFiniteNumber(value.rank) ||
    !Array.isArray(value.blockedBy) ||
    !value.blockedBy.every((id) => typeof id === "string") ||
    (value.activeAttempt !== null && !isAttemptPointer(value.activeAttempt)) ||
    (value.decision !== null && !isTerminalDecision(value.decision)) ||
    !Array.isArray(value.decisions) ||
    !value.decisions.every(isDecision) ||
    !isLane(value.lane) ||
    !isFiniteNumber(value.round) ||
    (value.threadBinding !== null && !isThreadBinding(value.threadBinding)) ||
    (value.pendingDispatch !== null && !isPendingDispatch(value.pendingDispatch)) ||
    (value.pendingDraft !== null && !isPendingDraft(value.pendingDraft)) ||
    !isIsoTimestamp(value.createdAt) ||
    !isIsoTimestamp(value.updatedAt) ||
    (value.deletedAt !== null && !isIsoTimestamp(value.deletedAt))
  ) {
    return null;
  }
  return normalizeFatiaoCard(value as unknown as FatiaoCard);
}

export function parseFatiaoAttempt(raw: string): FatiaoAttempt | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    value.schemaVersion !== FATIAO_SCHEMA_VERSION ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.cardId) ||
    !isFiniteNumber(value.round) ||
    !isNonEmptyString(value.commandId) ||
    !isNonEmptyString(value.threadId) ||
    !isNonEmptyString(value.messageId) ||
    (value.runId !== null && !isNonEmptyString(value.runId)) ||
    !isNonEmptyString(value.environmentId) ||
    !isNonEmptyString(value.projectId) ||
    !isThreadMode(value.threadMode) ||
    !isIntent(value.intent) ||
    typeof value.title !== "string" ||
    typeof value.prompt !== "string" ||
    typeof value.acceptance !== "string" ||
    !isResolvedTarget(value.target) ||
    !isWorkspacePlan(value.workspace) ||
    !isDispatchStatus(value.dispatchStatus) ||
    !isIsoTimestamp(value.createdAt) ||
    !isIsoTimestamp(value.updatedAt) ||
    (value.sentAt !== undefined && value.sentAt !== null && !isIsoTimestamp(value.sentAt)) ||
    (value.error !== undefined && value.error !== null && typeof value.error !== "string")
  ) {
    return null;
  }
  return value as unknown as FatiaoAttempt;
}

export function parseFatiaoMeta(raw: string): FatiaoMeta | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    value.kind !== "fatiao-data-dir" ||
    value.schemaVersion !== FATIAO_SCHEMA_VERSION ||
    !isNonEmptyString(value.environmentId) ||
    !isNonEmptyString(value.projectId) ||
    !isNonEmptyString(value.workspaceRoot) ||
    !isIsoTimestamp(value.createdAt)
  ) {
    return null;
  }
  return value as unknown as FatiaoMeta;
}

export function serializeFatiaoExportBundle(bundle: FatiaoExportBundle): string {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

const EXPORT_BUNDLE_KEYS = new Set(["kind", "schemaVersion", "exportedAt", "cards", "attempts"]);

export function parseFatiaoExportBundle(raw: string): FatiaoExportBundle | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    Object.keys(value).some((key) => !EXPORT_BUNDLE_KEYS.has(key)) ||
    value.kind !== "fatiao-export" ||
    value.schemaVersion !== FATIAO_SCHEMA_VERSION ||
    !isIsoTimestamp(value.exportedAt) ||
    !Array.isArray(value.cards) ||
    !Array.isArray(value.attempts)
  ) {
    return null;
  }
  const cards: FatiaoCard[] = [];
  const cardIds = new Set<string>();
  for (const item of value.cards) {
    if (!isRecord(item)) return null;
    const card = parseFatiaoCard(JSON.stringify(item));
    if (card === null || cardIds.has(card.id)) return null;
    cardIds.add(card.id);
    cards.push(card);
  }
  const attempts: FatiaoAttempt[] = [];
  const attemptIds = new Set<string>();
  for (const item of value.attempts) {
    if (!isRecord(item)) return null;
    const attempt = parseFatiaoAttempt(JSON.stringify(item));
    if (attempt === null || attemptIds.has(attempt.id)) return null;
    attemptIds.add(attempt.id);
    attempts.push(attempt);
  }
  return {
    kind: "fatiao-export",
    schemaVersion: FATIAO_SCHEMA_VERSION,
    exportedAt: value.exportedAt,
    cards,
    attempts,
  };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function sameFatiaoContent(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

export function planFatiaoImport(
  existing: FatiaoImportExisting,
  bundle: FatiaoExportBundle,
): FatiaoImportPlan {
  const existingCards = new Map<string, FatiaoCard>(
    existing.cards.map((card) => {
      const normalized = normalizeFatiaoCard(card);
      return [normalized.id, normalized] as const;
    }),
  );
  const existingAttempts = new Map<string, FatiaoAttempt>();
  for (const attempt of existing.attempts) {
    existingAttempts.set(attempt.id, attempt);
  }

  const newCards: FatiaoCard[] = [];
  const identicalCardIds: string[] = [];
  const conflicts: FatiaoImportConflict[] = [];
  const incomingCards = new Map<string, FatiaoCard>();
  for (const rawCard of bundle.cards) {
    const incoming = normalizeFatiaoCard(rawCard);
    const priorIncoming = incomingCards.get(incoming.id);
    if (priorIncoming !== undefined) {
      if (!sameFatiaoContent(priorIncoming, incoming)) {
        conflicts.push({ cardId: incoming.id, existing: priorIncoming, incoming });
      }
      continue;
    }
    incomingCards.set(incoming.id, incoming);
    const existingCard = existingCards.get(incoming.id);
    if (existingCard === undefined) {
      newCards.push(incoming);
    } else if (sameFatiaoContent(existingCard, incoming)) {
      identicalCardIds.push(incoming.id);
    } else {
      conflicts.push({ cardId: incoming.id, existing: existingCard, incoming });
    }
  }

  const knownCardIds = new Set<string>([...existingCards.keys(), ...incomingCards.keys()]);
  const newAttempts: FatiaoAttempt[] = [];
  const identicalAttemptIds: string[] = [];
  const seenIncomingAttempts = new Set<string>();
  for (const rawAttempt of bundle.attempts) {
    if (seenIncomingAttempts.has(rawAttempt.id)) continue;
    seenIncomingAttempts.add(rawAttempt.id);
    const existingAttempt = existingAttempts.get(rawAttempt.id);
    if (existingAttempt !== undefined) {
      if (sameFatiaoContent(existingAttempt, rawAttempt)) {
        identicalAttemptIds.push(rawAttempt.id);
      }
      continue;
    }
    if (!knownCardIds.has(rawAttempt.cardId)) continue;
    newAttempts.push(rawAttempt);
  }

  return {
    newCards,
    identicalCardIds,
    conflicts,
    newAttempts,
    identicalAttemptIds,
  };
}

function previewOf(contents: string): string {
  return contents.length > PREVIEW_LIMIT ? `${contents.slice(0, PREVIEW_LIMIT)}…` : contents;
}

export async function readFatiaoMeta(
  store: FatiaoFileStore,
): Promise<
  | { readonly status: "missing" }
  | { readonly status: "ok"; readonly meta: FatiaoMeta; readonly revision: string }
  | { readonly status: "truncated"; readonly message: string }
  | { readonly status: "invalid"; readonly message: string; readonly preview: string }
  | { readonly status: "error"; readonly message: string }
> {
  const read = await store.readFile(FATIAO_META_PATH, { allowMissing: true });
  if (read.status === "missing") return { status: "missing" };
  if (read.status === "error") {
    return { status: "error", message: read.message ?? "Could not read the Fatiao data marker." };
  }
  if (read.truncated === true) {
    return { status: "truncated", message: "The Fatiao data marker is truncated." };
  }
  const contents = read.contents ?? "";
  const meta = parseFatiaoMeta(contents);
  if (meta === null) {
    return {
      status: "invalid",
      message: "The Fatiao data marker is not valid JSON for this version.",
      preview: previewOf(contents),
    };
  }
  return { status: "ok", meta, revision: fileContentRevision(contents) };
}

export async function ensureFatiaoMeta(
  store: FatiaoFileStore,
  expected: FatiaoMeta,
): Promise<
  | { readonly status: "ok"; readonly created: boolean }
  | { readonly status: "wrong_owner"; readonly meta: FatiaoMeta }
  | { readonly status: "invalid"; readonly message: string; readonly preview: string }
  | { readonly status: "error"; readonly message: string }
> {
  const existing = await readFatiaoMeta(store);
  if (existing.status === "ok") {
    const matches =
      existing.meta.environmentId === expected.environmentId &&
      existing.meta.projectId === expected.projectId &&
      existing.meta.workspaceRoot === expected.workspaceRoot;
    return matches
      ? { status: "ok", created: false }
      : { status: "wrong_owner", meta: existing.meta };
  }
  if (existing.status === "invalid" || existing.status === "truncated") {
    return {
      status: "invalid",
      message: existing.message,
      preview: "preview" in existing ? existing.preview : "",
    };
  }
  if (existing.status === "error") return { status: "error", message: existing.message };

  const write = await store.writeFile(FATIAO_META_PATH, serializeFatiaoMeta(expected));
  if (write.status !== "ok") {
    return {
      status: "error",
      message: write.message ?? "Could not create the Fatiao data marker.",
    };
  }
  const verified = await readFatiaoMeta(store);
  if (verified.status !== "ok") {
    return {
      status: "error",
      message:
        verified.status === "missing"
          ? "The Fatiao data marker disappeared after writing it."
          : "The Fatiao data marker could not be verified after writing it.",
    };
  }
  const matches =
    verified.meta.environmentId === expected.environmentId &&
    verified.meta.projectId === expected.projectId &&
    verified.meta.workspaceRoot === expected.workspaceRoot;
  return matches ? { status: "ok", created: true } : { status: "wrong_owner", meta: verified.meta };
}

export async function scanFatiaoData(input: {
  readonly store: FatiaoFileStore;
  readonly expectedOwner?: {
    readonly environmentId: EnvironmentId;
    readonly projectId: ProjectId;
    readonly workspaceRoot: string;
  };
}): Promise<FatiaoScanResult> {
  const { store } = input;
  const base: FatiaoScanResult = {
    directoryState: "uninitialized",
    meta: null,
    metaIssue: null,
    wrongOwner: null,
    rootError: null,
    accessError: null,
    cards: [],
    issues: [],
    truncated: false,
  };
  const root = await store.listEntries("");
  if (root.status === "root_missing") {
    return {
      ...base,
      directoryState: "missing_root",
      rootError: "The data project folder is missing.",
    };
  }
  if (root.status !== "ok") {
    return {
      ...base,
      accessError: { path: "", message: root.message ?? "Could not read the data project folder." },
    };
  }
  let truncated = root.truncated === true;
  const rootEntries = root.entries ?? [];
  const rootFatiao = rootEntries.find((entry) => entry.path === FATIAO_ROOT_DIR);
  if (rootFatiao?.kind !== "directory") {
    return { ...base, truncated };
  }
  const fatiaoList = await store.listEntries(FATIAO_ROOT_DIR);
  if (fatiaoList.status !== "ok") {
    return {
      ...base,
      truncated,
      accessError: {
        path: FATIAO_ROOT_DIR,
        message: fatiaoList.message ?? "Could not read the Fatiao data folder.",
      },
    };
  }
  truncated = truncated || fatiaoList.truncated === true;
  const fatiaoEntries = fatiaoList.entries ?? [];
  let meta: FatiaoMeta | null = null;
  let metaIssue: FatiaoScanIssue | null = null;
  let wrongOwner: FatiaoMeta | null = null;
  const metaEntry = fatiaoEntries.find((entry) => entry.path === FATIAO_META_PATH);
  if (metaEntry?.kind === "file") {
    const read = await readFatiaoMeta(store);
    if (read.status === "ok") {
      meta = read.meta;
      if (
        input.expectedOwner !== undefined &&
        (read.meta.environmentId !== input.expectedOwner.environmentId ||
          read.meta.projectId !== input.expectedOwner.projectId ||
          read.meta.workspaceRoot !== input.expectedOwner.workspaceRoot)
      ) {
        wrongOwner = read.meta;
      }
    } else if (read.status === "truncated") {
      metaIssue = {
        path: FATIAO_META_PATH,
        reason: "truncated",
        message: read.message,
      };
    } else if (read.status === "invalid") {
      metaIssue = {
        path: FATIAO_META_PATH,
        reason: "corrupt_json",
        message: read.message,
        preview: read.preview,
      };
    } else if (read.status === "error") {
      metaIssue = {
        path: FATIAO_META_PATH,
        reason: "read_failed",
        message: read.message,
      };
    }
  }
  const cardsEntry = fatiaoEntries.find((entry) => entry.path === FATIAO_CARDS_DIR);
  if (cardsEntry?.kind !== "directory") {
    return {
      ...base,
      directoryState: "cards_missing",
      meta,
      metaIssue,
      wrongOwner,
      truncated,
    };
  }
  const cardsList = await store.listEntries(FATIAO_CARDS_DIR);
  if (cardsList.status !== "ok") {
    return {
      ...base,
      meta,
      metaIssue,
      wrongOwner,
      truncated,
      accessError: {
        path: FATIAO_CARDS_DIR,
        message: cardsList.message ?? "Could not read the Fatiao cards folder.",
      },
    };
  }
  truncated = truncated || cardsList.truncated === true;
  const cardsEntries = cardsList.entries ?? [];
  const issues: FatiaoScanIssue[] = [];
  const cards: FatiaoCardRecord[] = [];
  const monthDirectories = cardsEntries.filter((entry) => {
    if (entry.kind !== "directory") return false;
    const match = MONTH_KEY.exec(entry.path.slice(FATIAO_CARDS_DIR.length + 1));
    if (!match) return false;
    const month = Number(match[2]);
    return month >= 1 && month <= 12;
  });
  let accessError: FatiaoScanResult["accessError"] = null;
  for (const month of monthDirectories) {
    const monthList = await store.listEntries(month.path);
    if (monthList.status !== "ok") {
      accessError ??= {
        path: month.path,
        message: monthList.message ?? `Could not read ${month.path}.`,
      };
      issues.push({
        path: month.path,
        reason: "access_failed",
        message: monthList.message ?? `Could not read ${month.path}.`,
      });
      continue;
    }
    if (monthList.truncated === true) {
      truncated = true;
      issues.push({
        path: month.path,
        reason: "directory_truncated",
        message: `The file list for ${month.path} was truncated.`,
      });
    }
    const cardFiles = (monthList.entries ?? [])
      .filter(
        (entry) =>
          entry.kind === "file" && fatiaoCardIdFromFileName(baseNameOf(entry.path)) !== null,
      )
      .sort((left, right) => left.path.localeCompare(right.path));
    for (const entry of cardFiles) {
      const fileCardId = fatiaoCardIdFromFileName(baseNameOf(entry.path));
      if (fileCardId === null) continue;
      const read = await store.readFile(entry.path, { allowMissing: true });
      if (read.status === "missing") continue;
      if (read.status === "error") {
        const reason = read.code === "binary_file" ? "binary" : "read_failed";
        issues.push({
          path: entry.path,
          reason,
          message: read.message ?? `Could not read ${entry.path}.`,
        });
        continue;
      }
      const contents = read.contents ?? "";
      const revision = fileContentRevision(contents);
      if (read.truncated === true) {
        issues.push({
          path: entry.path,
          reason: "truncated",
          message: `${entry.path} is larger than the readable limit and was not loaded.`,
          preview: previewOf(contents),
          revision: null,
        });
        continue;
      }
      const card = parseFatiaoCard(contents);
      if (card === null) {
        issues.push({
          path: entry.path,
          reason: "corrupt_json",
          message: contents.trimStart().startsWith("{")
            ? `${entry.path} is not a valid Fatiao card.`
            : `${entry.path} is not valid JSON.`,
          preview: previewOf(contents),
          revision,
        });
        continue;
      }
      if (card.id !== fileCardId) {
        issues.push({
          path: entry.path,
          reason: "invalid_card",
          message: `${entry.path} names card ${fileCardId}, but its contents belong to ${card.id}.`,
          preview: previewOf(contents),
          revision,
        });
        continue;
      }
      cards.push({ card, path: entry.path, revision });
    }
  }
  return {
    directoryState: cards.length > 0 || issues.length > 0 ? "has_cards" : "empty",
    meta,
    metaIssue,
    wrongOwner,
    rootError: null,
    accessError,
    cards,
    issues,
    truncated,
  };
}

export async function readFatiaoCardSnapshot(input: {
  readonly store: FatiaoFileStore;
  readonly path: string;
}): Promise<
  | { readonly status: "missing" }
  | { readonly status: "ok"; readonly record: FatiaoCardRecord }
  | { readonly status: "truncated"; readonly message: string; readonly preview: string }
  | {
      readonly status: "invalid";
      readonly message: string;
      readonly preview: string;
      readonly revision: string | null;
    }
  | { readonly status: "error"; readonly message: string }
> {
  const read = await input.store.readFile(input.path, { allowMissing: true });
  if (read.status === "missing") return { status: "missing" };
  if (read.status === "error") {
    return { status: "error", message: read.message ?? `Could not read ${input.path}.` };
  }
  const contents = read.contents ?? "";
  if (read.truncated === true) {
    return {
      status: "truncated",
      message: `${input.path} is larger than the readable limit.`,
      preview: previewOf(contents),
    };
  }
  const card = parseFatiaoCard(contents);
  if (card === null) {
    return {
      status: "invalid",
      message: `${input.path} is not a valid Fatiao card.`,
      preview: previewOf(contents),
      revision: fileContentRevision(contents),
    };
  }
  return {
    status: "ok",
    record: { card, path: input.path, revision: fileContentRevision(contents) },
  };
}

export async function createFatiaoCard(input: {
  readonly store: FatiaoFileStore;
  readonly card: FatiaoCard;
  readonly owner?: {
    readonly environmentId: EnvironmentId;
    readonly projectId: ProjectId;
    readonly workspaceRoot: string;
  };
}): Promise<FatiaoSaveResult> {
  const { store, card } = input;
  const path = fatiaoCardPath(card.createdAt, card.id);
  if (input.owner !== undefined) {
    const meta = await ensureFatiaoMeta(store, {
      kind: "fatiao-data-dir",
      schemaVersion: FATIAO_SCHEMA_VERSION,
      environmentId: input.owner.environmentId,
      projectId: input.owner.projectId,
      workspaceRoot: input.owner.workspaceRoot,
      createdAt: card.createdAt,
    });
    if (meta.status === "wrong_owner") {
      return {
        status: "error",
        message: "This folder belongs to a different Fatiao data directory.",
      };
    }
    if (meta.status === "invalid") {
      return { status: "error", message: meta.message };
    }
    if (meta.status === "error") {
      return { status: "error", message: meta.message };
    }
  }
  const existing = await store.readFile(path, { allowMissing: true });
  if (existing.status === "ok") {
    const record = await readFatiaoCardSnapshot({ store, path });
    return {
      status: "conflict",
      disk: record.status === "ok" ? record.record : undefined,
      message: "A card with this id already exists.",
    };
  }
  if (existing.status === "error") {
    return { status: "error", message: existing.message ?? "Could not check the new card path." };
  }
  const contents = serializeFatiaoCard(card);
  const write = await store.writeFile(path, contents);
  if (write.status !== "ok") {
    return {
      status: write.status === "conflict" ? "conflict" : "error",
      message: write.message ?? "Could not write the new card.",
    };
  }
  const verified = await readFatiaoCardSnapshot({ store, path });
  if (verified.status === "ok") {
    return { status: "saved", revision: verified.record.revision };
  }
  return { status: "saved", revision: fileContentRevision(contents) };
}

function backupWriteFailureMessage(result: FatiaoWriteResult): string {
  if (result.status === "conflict") {
    return "The backup changed on disk. Re-read the card before saving again.";
  }
  return result.message ?? "Could not write the card backup, so the card was left unchanged.";
}

export async function saveFatiaoCard(input: {
  readonly store: FatiaoFileStore;
  readonly card: FatiaoCard;
  readonly expectedRevision: string;
}): Promise<FatiaoSaveResult> {
  const { store, card, expectedRevision } = input;
  const path = fatiaoCardPath(card.createdAt, card.id);
  const contents = serializeFatiaoCard(card);
  const nextRevision = fileContentRevision(contents);

  const currentRead = await store.readFile(path, { allowMissing: true });
  if (currentRead.status === "missing") {
    return { status: "card_missing", message: "The card no longer exists on disk." };
  }
  if (currentRead.status === "error") {
    return {
      status: "error",
      message: currentRead.message ?? "Could not read the card before saving.",
    };
  }
  if (currentRead.truncated === true) {
    return {
      status: "truncated",
      message: "The card file is truncated and cannot be overwritten.",
    };
  }
  const currentContents = currentRead.contents ?? "";
  const currentRevision = fileContentRevision(currentContents);
  if (currentRevision === nextRevision) {
    return {
      status: "saved",
      revision: currentRevision,
      message: "The card already matches this save.",
    };
  }
  if (currentRevision !== expectedRevision) {
    const disk = parseFatiaoCard(currentContents);
    return {
      status: "conflict",
      disk: disk === null ? undefined : { card: disk, path, revision: currentRevision },
      message: "The card changed on disk since it was loaded.",
    };
  }

  const backupPath = fatiaoCardBackupPath(card.createdAt, card.id);
  const backupRead = await store.readFile(backupPath, { allowMissing: true });
  if (backupRead.status === "error") {
    return {
      status: "backup_failed",
      message: backupRead.message ?? "Could not read the card backup before overwriting it.",
    };
  }
  if (backupRead.status === "ok" && backupRead.truncated === true) {
    return {
      status: "backup_failed",
      message: "The card backup is truncated; refusing to overwrite it.",
    };
  }
  const backupExists = backupRead.status === "ok";
  const backupRevision = backupExists ? fileContentRevision(backupRead.contents ?? "") : undefined;
  const backupWrite = await store.writeFile(
    backupPath,
    currentContents,
    backupRevision === undefined ? undefined : { ifRevisions: [backupRevision] },
  );
  if (backupWrite.status !== "ok") {
    return { status: "backup_failed", message: backupWriteFailureMessage(backupWrite) };
  }
  if (!backupExists) {
    const verifyBackup = await store.readFile(backupPath, { allowMissing: true });
    if (
      verifyBackup.status !== "ok" ||
      verifyBackup.truncated === true ||
      fileContentRevision(verifyBackup.contents ?? "") !== currentRevision
    ) {
      return {
        status: "backup_failed",
        message: "Another window changed the card backup while it was being created.",
      };
    }
  }
  const beforeCardWrite = await store.readFile(path, { allowMissing: true });
  if (
    beforeCardWrite.status !== "ok" ||
    beforeCardWrite.truncated === true ||
    fileContentRevision(beforeCardWrite.contents ?? "") !== currentRevision
  ) {
    const diskContents = beforeCardWrite.status === "ok" ? (beforeCardWrite.contents ?? "") : "";
    const disk = parseFatiaoCard(diskContents);
    return {
      status: "conflict",
      disk:
        disk === null
          ? undefined
          : { card: disk, path, revision: fileContentRevision(diskContents) },
      message: "The card changed on disk while its backup was being written.",
    };
  }
  const write = await store.writeFile(path, contents, { ifRevisions: [currentRevision] });
  if (write.status !== "ok") {
    if (write.status === "conflict") {
      const diskRead = await store.readFile(path, { allowMissing: true });
      const diskContents = diskRead.status === "ok" ? (diskRead.contents ?? "") : "";
      const disk = parseFatiaoCard(diskContents);
      return {
        status: "conflict",
        disk:
          disk === null
            ? undefined
            : { card: disk, path, revision: fileContentRevision(diskContents) },
        message: write.message ?? "The card changed on disk before the save could be applied.",
      };
    }
    return { status: "error", message: write.message ?? "Could not save the card." };
  }
  const verified = await store.readFile(path, { allowMissing: true });
  const savedRevision =
    verified.status === "ok" && verified.truncated !== true
      ? fileContentRevision(verified.contents ?? "")
      : nextRevision;
  return {
    status: "saved",
    revision: savedRevision,
    backupRevision: fileContentRevision(currentContents),
  };
}

export async function readFatiaoBackupPreview(input: {
  readonly store: FatiaoFileStore;
  readonly card: Pick<FatiaoCard, "id" | "createdAt">;
}): Promise<
  | { readonly status: "missing" }
  | {
      readonly status: "ok";
      readonly path: string;
      readonly card: FatiaoCard | null;
      readonly revision: string;
      readonly preview: string;
      readonly truncated: boolean;
    }
  | { readonly status: "error"; readonly message: string }
> {
  const path = fatiaoCardBackupPath(input.card.createdAt, input.card.id);
  const read = await input.store.readFile(path, { allowMissing: true });
  if (read.status === "missing") return { status: "missing" };
  if (read.status === "error") {
    return { status: "error", message: read.message ?? "Could not read the card backup." };
  }
  const contents = read.contents ?? "";
  const card = read.truncated === true ? null : parseFatiaoCard(contents);
  const matchesCard =
    card !== null &&
    card.id === input.card.id &&
    fatiaoCardDirectoryPath(card.createdAt) === fatiaoCardDirectoryPath(input.card.createdAt);
  return {
    status: "ok",
    path,
    card: matchesCard ? card : null,
    revision: fileContentRevision(contents),
    preview: previewOf(contents),
    truncated: read.truncated === true,
  };
}

export async function restoreFatiaoCardFromRaw(input: {
  readonly store: FatiaoFileStore;
  readonly path: string;
  readonly contents: string;
  readonly expectedCurrentRevision: string | null;
}): Promise<FatiaoSaveResult> {
  const { store, path, contents, expectedCurrentRevision } = input;
  const card = parseFatiaoCard(contents);
  if (card === null) {
    return { status: "error", message: "The contents are not a valid Fatiao card." };
  }
  if (expectedCurrentRevision === null) {
    const existing = await store.readFile(path, { allowMissing: true });
    if (existing.status === "ok") {
      return {
        status: "conflict",
        message: "The destination file already exists; restore requires its current revision.",
      };
    }
    if (existing.status === "error") {
      return {
        status: "error",
        message: existing.message ?? "Could not check the card path before restoring.",
      };
    }
    const write = await store.writeFile(path, contents);
    if (write.status !== "ok") {
      return {
        status: write.status === "conflict" ? "conflict" : "error",
        message: write.message ?? "Could not restore the card.",
      };
    }
  } else {
    const write = await store.writeFile(path, contents, {
      ifRevisions: [expectedCurrentRevision],
    });
    if (write.status !== "ok") {
      if (write.status === "conflict") {
        const disk = await readFatiaoCardSnapshot({ store, path });
        return {
          status: "conflict",
          disk: disk.status === "ok" ? disk.record : undefined,
          message: write.message ?? "The card changed on disk before it could be restored.",
        };
      }
      return { status: "error", message: write.message ?? "Could not restore the card." };
    }
  }
  const verified = await readFatiaoCardSnapshot({ store, path });
  return {
    status: "saved",
    revision: verified.status === "ok" ? verified.record.revision : fileContentRevision(contents),
  };
}

export async function writeNewFatiaoAttempt(input: {
  readonly store: FatiaoFileStore;
  readonly attempt: FatiaoAttempt;
  readonly cardCreatedAt: string;
}): Promise<FatiaoAttemptWriteResult> {
  const path = fatiaoAttemptPath(input.cardCreatedAt, input.attempt.cardId, input.attempt.id);
  const contents = serializeFatiaoAttempt(input.attempt);
  const existing = await input.store.readFile(path, { allowMissing: true });
  if (existing.status === "ok") {
    return {
      status: "conflict",
      disk:
        parseFatiaoAttempt(existing.contents ?? "") !== null
          ? {
              attempt: parseFatiaoAttempt(existing.contents ?? "")!,
              path,
              revision: fileContentRevision(existing.contents ?? ""),
            }
          : undefined,
      message: "An attempt with this id already exists.",
    };
  }
  if (existing.status === "error") {
    return { status: "error", message: existing.message ?? "Could not check the attempt path." };
  }
  const write = await input.store.writeFile(path, contents);
  if (write.status !== "ok") {
    return {
      status: write.status === "conflict" ? "conflict" : "error",
      message: write.message ?? "Could not write the attempt record.",
    };
  }
  return { status: "saved", revision: fileContentRevision(contents) };
}

export async function updateFatiaoAttempt(input: {
  readonly store: FatiaoFileStore;
  readonly attempt: FatiaoAttempt;
  readonly expectedRevision: string;
  readonly cardCreatedAt: string;
}): Promise<FatiaoAttemptWriteResult> {
  const path = fatiaoAttemptPath(input.cardCreatedAt, input.attempt.cardId, input.attempt.id);
  const current = await input.store.readFile(path, { allowMissing: true });
  if (current.status === "missing") {
    return { status: "missing", message: "The attempt record no longer exists." };
  }
  if (current.status === "error") {
    return { status: "error", message: current.message ?? "Could not read the attempt record." };
  }
  const currentContents = current.contents ?? "";
  const currentRevision = fileContentRevision(currentContents);
  const contents = serializeFatiaoAttempt(input.attempt);
  if (
    currentRevision !== input.expectedRevision &&
    currentRevision !== fileContentRevision(contents)
  ) {
    const diskAttempt = parseFatiaoAttempt(currentContents);
    return {
      status: "conflict",
      disk:
        diskAttempt === null
          ? undefined
          : { attempt: diskAttempt, path, revision: currentRevision },
      message: "The attempt record changed on disk.",
    };
  }
  if (currentRevision === fileContentRevision(contents)) {
    return { status: "saved", revision: currentRevision };
  }
  const write = await input.store.writeFile(path, contents, {
    ifRevisions: [currentRevision],
  });
  if (write.status !== "ok") {
    return {
      status: write.status === "conflict" ? "conflict" : "error",
      message: write.message ?? "Could not update the attempt record.",
    };
  }
  const verified = await input.store.readFile(path, { allowMissing: true });
  return {
    status: "saved",
    revision:
      verified.status === "ok" && verified.truncated !== true
        ? fileContentRevision(verified.contents ?? "")
        : fileContentRevision(contents),
  };
}

export async function listFatiaoAttempts(input: {
  readonly store: FatiaoFileStore;
  readonly card: Pick<FatiaoCard, "id" | "createdAt">;
}): Promise<
  | {
      readonly status: "ok";
      readonly attempts: ReadonlyArray<FatiaoAttemptRecord>;
      readonly issues: ReadonlyArray<FatiaoScanIssue>;
      readonly truncated: boolean;
    }
  | { readonly status: "error"; readonly message: string }
> {
  const monthPath = fatiaoCardDirectoryPath(input.card.createdAt);
  const monthList = await input.store.listEntries(monthPath);
  if (monthList.status === "root_missing") {
    return { status: "ok", attempts: [], issues: [], truncated: false };
  }
  if (monthList.status !== "ok") {
    return {
      status: "error",
      message: monthList.message ?? "Could not list the card's month folder.",
    };
  }
  const attemptsDir = `${input.card.id}${FATIAO_ATTEMPTS_DIR_SUFFIX}`;
  const hasAttemptsDir = (monthList.entries ?? []).some(
    (entry) => entry.kind === "directory" && entry.path === `${monthPath}/${attemptsDir}`,
  );
  if (!hasAttemptsDir) {
    return { status: "ok", attempts: [], issues: [], truncated: monthList.truncated === true };
  }
  const attemptsPath = fatiaoAttemptsDirectoryPath(input.card.createdAt, input.card.id);
  const list = await input.store.listEntries(attemptsPath);
  if (list.status !== "ok") {
    return {
      status: "error",
      message: list.message ?? "Could not list the card's attempts folder.",
    };
  }
  const issues: FatiaoScanIssue[] = [];
  const attempts: FatiaoAttemptRecord[] = [];
  for (const entry of list.entries ?? []) {
    if (entry.kind !== "file" || !entry.path.endsWith(FATIAO_CARD_SUFFIX)) continue;
    if (entry.path.endsWith(FATIAO_BACKUP_SUFFIX)) continue;
    const read = await input.store.readFile(entry.path, { allowMissing: true });
    if (read.status === "missing") continue;
    if (read.status === "error") {
      issues.push({
        path: entry.path,
        reason: read.code === "binary_file" ? "binary" : "read_failed",
        message: read.message ?? `Could not read ${entry.path}.`,
      });
      continue;
    }
    const contents = read.contents ?? "";
    if (read.truncated === true) {
      issues.push({
        path: entry.path,
        reason: "truncated",
        message: `${entry.path} is truncated.`,
        preview: previewOf(contents),
        revision: null,
      });
      continue;
    }
    const attempt = parseFatiaoAttempt(contents);
    if (attempt === null) {
      issues.push({
        path: entry.path,
        reason: "corrupt_json",
        message: `${entry.path} is not a valid Fatiao attempt.`,
        preview: previewOf(contents),
        revision: fileContentRevision(contents),
      });
      continue;
    }
    attempts.push({
      attempt,
      path: entry.path,
      revision: fileContentRevision(contents),
    });
  }
  attempts.sort((left, right) => left.attempt.createdAt.localeCompare(right.attempt.createdAt));
  return {
    status: "ok",
    attempts,
    issues,
    truncated: list.truncated === true,
  };
}
