import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { StartThreadTurnInput } from "@t3tools/client-runtime/operations";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
} from "@t3tools/contracts/auth";
import { CommandId, ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import {
  createFatiaoCard,
  fatiaoAttemptPath,
  fatiaoCardDirectoryPath,
  fatiaoCardPath,
  listFatiaoAttempts,
  normalizeFatiaoCard,
  parseFatiaoAttempt,
  parseFatiaoCard,
  parseFatiaoExportBundle,
  planFatiaoImport,
  readFatiaoBackupPreview,
  readFatiaoCardSnapshot,
  restoreFatiaoCardFromRaw,
  saveFatiaoCard,
  scanFatiaoData,
  serializeFatiaoCard,
  serializeFatiaoExportBundle,
  updateFatiaoAttempt,
  writeNewFatiaoAttempt,
  FATIAO_CARDS_DIR,
  FATIAO_SCHEMA_VERSION,
  type FatiaoAcceptedDecision,
  type FatiaoAdoptedPlan,
  type FatiaoAttempt,
  type FatiaoAttemptPointer,
  type FatiaoAttemptRecord,
  type FatiaoCard,
  type FatiaoCardRecord,
  type FatiaoCancelledDecision,
  type FatiaoCompletedDecision,
  type FatiaoDecision,
  type FatiaoExportBundle,
  type FatiaoFileStore,
  type FatiaoImportPlan,
  type FatiaoIntent,
  type FatiaoLane,
  type FatiaoPlanAdoptedDecision,
  type FatiaoPendingDraft,
  type FatiaoPendingDispatch,
  type FatiaoProgress,
  type FatiaoProjectRef,
  type FatiaoResolvedTarget,
  type FatiaoScanDirectoryState,
  type FatiaoScanIssue,
  type FatiaoSourceRef,
  type FatiaoTarget,
  type FatiaoTerminalDecision,
  type FatiaoThreadMode,
  type FatiaoWorkspacePlan,
} from "@t3tools/shared/fatiaoStorage";
import {
  backgroundWorkHoldsCompletion,
  backgroundWorkNeedsUserAction,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { create } from "zustand";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { readEnvironment } from "../../state/environments";
import { readProjects, readThreadShell, readThreadShells } from "../../state/entities";
import { localEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { readEnvironmentScope } from "../../state/session";
import { environmentShell } from "../../state/shell";
import { environmentThreadShells, threadEnvironment } from "../../state/threads";
import { ensureWorktreeLayoutApproved } from "../../worktreeLayoutApproval";
import { randomUUID, newMessageId, newThreadId } from "../../lib/utils";
import { createFatiaoFileStore } from "./fileStore";
import {
  createFatiaoCrossTabSync,
  createFatiaoIdbFileStore,
  fatiaoIdbDatabaseName,
  fatiaoSyncChannelName,
  fatiaoTabSyncOriginId,
  type FatiaoCrossTabSync,
} from "./idbStore";
import { migrateFatiaoStore, type FatiaoMigrationResult } from "./migrate";
import { FATIAO_RANK_STEP, rebalanceRanks } from "./ranks";
import {
  activeRuns,
  classifyDispatchFailure,
  findBoundAssistantText,
  findRunByUserMessageId,
  findRunForAttempt,
  hasLaterRuns,
  prepareFatiaoDispatch,
  readStartTurnReceipt,
} from "./dispatch";
import { readFatiaoThreadProjection, readFatiaoThreadTitles, fatiaoErrorMessage } from "./rpc";
import {
  readStoredFatiaoConfig,
  readStoredFatiaoPrefs,
  readStoredFatiaoStorageScopeKey,
  readStoredFatiaoStorageMode,
  writeStoredFatiaoConfig,
  writeStoredFatiaoPrefs,
  writeStoredFatiaoStorageScopeKey,
  writeStoredFatiaoStorageMode,
  type FatiaoConfig,
  type FatiaoStorageMode,
} from "./storePersistence";
import {
  computeFatiaoCardStatus,
  type FatiaoCardStatus,
  type FatiaoCardStatusContext,
  type FatiaoComputedGroup,
} from "./status";

const NOT_CONFIGURED = "请先选择 Coil 数据目录";
const NOT_READY = "Coil 数据目录尚未就绪";
const OFFLINE = "数据目录所在机器离线，请检查连接后重试";
const NO_PERMISSION = "缺少文件读写授权，请重新选择数据目录或调整权限";
const PROJECT_MISSING = "数据项目已不存在或已归档，请重新选择数据目录";
const PROJECT_MOVED = "数据项目路径已变化，请重新选择数据目录";
const WRONG_OWNER = "该文件夹属于其他 Coil 数据目录，请重新选择";
const CONFLICT_MESSAGE = "卡片在磁盘上已被其他窗口修改";
const CARD_MISSING_MESSAGE = "卡片文件已不存在，无法保存";
const TRUNCATED_MESSAGE = "卡片文件被截断，已隔离且禁止覆盖";
const SEND_UNKNOWN_MESSAGE = "派发结果未知，已进入核对派发，不会自动重发";
const SEND_REJECTED_MESSAGE = "派发被服务器拒绝";
const SEND_SAVED_BUT_CARD_FAILED = "已发出，但卡片保存失败，请核对派发";
const THREAD_NOT_FOUND_MESSAGE = "原线程不存在或已被删除";
const RUN_NOT_FOUND_MESSAGE = "原线程中未找到本轮消息，不会自动绑定";
const LOCKED_ACTIVE_MESSAGE = "当前卡片已有进行中的执行，请先完成核对、验收或退回";
const UNKNOWN_DISPATCH_LOCK = "派发结果尚未核实，请先核对派发，不会自动重发";
const UNVERIFIED_ROUND_LOCK = "尚未核对本轮运行记录，请先核对轮次";
const LATER_PROGRESS_LOCK = "原线程在本轮之后有新进展，请先核对、验收或退回补充";
const COMPLETED_ROUND_LOCK = "本轮已完成，请先验收或退回补充";
const CHECKING_THREAD_LOCK = "原线程状态尚未就绪，请先刷新核对本轮";
const ACCEPT_ACTIVE_MESSAGE = "本轮仍在执行或原线程有待决请求，暂不能验收";
const ACCEPT_INCOMPLETE_MESSAGE = "本轮尚未完成，暂不能验收";
const ACCEPT_RUN_MISSING_MESSAGE = "未找到本轮运行记录，请先核对轮次";
const RETURN_ACTIVE_MESSAGE = "本轮或原线程仍在执行，暂不能退回";
const RETURN_RUN_MISSING_MESSAGE = "未找到本轮运行记录，请先核对轮次";
const RETURN_NEEDS_TARGET_MESSAGE = "卡片缺少可继续派发的目标配置，请重新派发";
const DISPATCH_EMPTY_PROMPT = "请填写发送内容";
const DISPATCH_NO_THREAD = "请选择要派发到的项目，或继续原线程";
const DISPATCH_EXISTING_BUSY = "原线程仍在执行或有待决请求，请先在 T3 原生界面处理";
const DISPATCH_EXISTING_MISSING = "原线程不可用，请改用新线程或先核对原线程";
const DISPATCH_DATA_PROJECT = "专用数据目录不能作为派发目标";
const DISPATCH_PROJECT_MISSING = "目标项目已不存在或已归档，请重新选择";
const DISPATCH_ENV_OFFLINE = "目标机器离线，请重新选择机器";
const DISPATCH_NO_PERMISSION = "当前连接没有派发权限";
const DISPATCH_THREAD_ID_TAKEN = "预分配线程 ID 已被占用，请重试";
const WORKTREE_APPROVAL_CANCELLED = "已取消 Worktree 脚本授权，未派发";
const ATTEMPT_WRITE_FAILED = "无法写入 Attempt 记录";
const ATTEMPT_UPDATE_FAILED = "无法更新 Attempt 记录";
const ATTEMPT_READ_FAILED = "无法读取 Attempt 记录";
const CREATE_CARD_FAILED = "创建卡片失败";
const CAPTURE_SAVE_FAILED = "保存摘录失败";
const SAVE_FAILED = "保存失败";
const NO_PENDING_CONFLICT = "没有待处理的冲突";
const BACKUP_UNAVAILABLE = "备份不可用或已损坏";
const BACKUP_RESTORE_FAILED = "从备份恢复失败";
const BACKUP_NOT_NEEDED = "磁盘卡片有效，无需从备份恢复";
const CARD_CANNOT_MOVE = "当前卡片不能移动";
const NO_THREAD_TO_CHECK = "卡片没有可核对的原线程";
const NO_THREAD_READ_PERMISSION = "当前连接没有读取原线程的权限";
const ATTEMPT_SAVE_FAILED = "保存 Attempt 失败";
const CARD_SAVE_FAILED = "保存卡片失败";
const PENDING_DISPATCH_EXISTS = "卡片存在待核对的派发占位，请先核对派发";
const CARD_ALREADY_ACCEPTED = "卡片已验收，请先重新打开";
const ATTEMPT_WRITE_BLOCKED_SEND = "写入 Attempt 失败，未发送";
const CARD_ACCEPTED = "卡片已验收";
const ACCEPT_LATER_CONFIRM = "原线程在本轮之后有新对话，请核对后再验收";
const RETURN_NOTE_REQUIRED = "请填写要退回补充的内容";
const NO_RETURN_PERMISSION = "当前连接没有退回派发的权限";
const RETURN_LATER_CONFIRM = "原线程在本轮之后有新对话，请核对后再退回补充";
const DRAFT_NOT_SENT = "草稿尚未在 T3 线程中真实发送";
const THREAD_OWNER_MISMATCH = "线程归属与卡片项目不一致";
const THREAD_OWNER_MISMATCH_CHECK = "线程归属与卡片项目不一致，请先核对原线程";
const PENDING_THREAD_OWNER_MISMATCH = "线程归属与待派发项目不一致；不会绑定或重发";
const DRAFT_THREAD_OWNER_MISMATCH = "线程归属与待发送项目不一致；不会关联";
const LOCAL_NOT_READY = "本机存储尚未就绪";
const LOCAL_LOAD_FAILED = "无法读取本机 Coil 存储";
const CARD_ALREADY_ENDED = "卡片已结束，请先重新打开";
const CARD_CANNOT_COMPLETE = "当前状态不能手动完成";
const WORKING_CANNOT_COMPLETE = "Agent 正在执行，等本轮交付后再完成或验收";
const ACTION_NEEDS_USER = "原线程还有待处理请求，请先处理后再完成或取消";
const RECONCILE_CANNOT_DECIDE = "派发结果尚未核实，请先核对派发后再处理";
const WORKING_CANNOT_CANCEL = "Agent 正在执行，请先在 T3 停止本轮，再决定保留待办或取消";
const CARD_CANNOT_CANCEL = "当前状态不能取消";
const UNDO_SNAPSHOT_MISMATCH = "撤销快照与卡片不匹配";
const CARD_NOT_ENDED = "卡片未结束，无需撤销";
const MANUAL_ONLY_DISPATCH = "卡片已设为仅自己处理，解除标记后才能交给 Agent";
const ADOPT_EMPTY_SUMMARY = "方案内容为空，无法采纳";
const ADOPT_REQUIRES_REVIEW = "当前没有待采纳的方案，请等本轮完成后再采纳";
const ADOPT_REQUIRES_PLAN_INTENT = "只有请求方案的轮次才能采纳方案";
const WORKING_CANNOT_ADOPT = "Agent 正在执行，等本轮交付后再采纳方案";
const SWITCH_MANUAL_BLOCKED = "Agent 还在执行或等待处理，暂不能切回手动";
const INVALID_PROJECT = "项目归属无效";
const INVALID_PLANNED_DATE = "计划日期格式应为 YYYY-MM-DD";
const IMPORT_INVALID_BUNDLE = "备份文件无效或版本不兼容";
const IMPORT_FAILED = "导入备份失败";
const IMPORT_CREATED_AT_MISMATCH = "同 ID 卡片的创建时间不同，无法覆盖";
const EXPORT_FAILED = "导出备份失败";
const MIGRATION_UNAVAILABLE = "当前没有可迁移的文件目录配置";
const MIGRATION_VERIFY_FAILED = "迁移校验未通过，已保留文件目录模式";
const DATA_DIR_MISSING = "数据目录文件夹已不存在";

export type { FatiaoMigrationResult } from "./migrate";

export interface FatiaoEditDraft {
  readonly title?: string | undefined;
  readonly body?: string | undefined;
  readonly acceptance?: string | undefined;
  readonly intent?: FatiaoIntent | null | undefined;
  readonly target?: FatiaoTarget | null | undefined;
  readonly project?: FatiaoProjectRef | null | undefined;
  readonly lane?: FatiaoLane | undefined;
}

export interface FatiaoCardDraft {
  readonly edit?: FatiaoEditDraft | undefined;
  readonly dispatchPrompt?: string | undefined;
  readonly returnNote?: string | undefined;
  readonly acceptanceScope?: string | undefined;
}

export type FatiaoConflictReason =
  | "conflict"
  | "backup_failed"
  | "card_missing"
  | "truncated"
  | "error";

export interface FatiaoConflictState {
  readonly cardId: string;
  readonly local: FatiaoCard;
  readonly disk: FatiaoCardRecord | null;
  readonly diskPreview?: string | undefined;
  readonly reason: FatiaoConflictReason;
  readonly message: string;
}

export interface FatiaoAttemptsState {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly records: ReadonlyArray<FatiaoAttemptRecord>;
  readonly issues: ReadonlyArray<FatiaoScanIssue>;
  readonly error: string | null;
}

export interface FatiaoThreadCheck {
  readonly status: "ok" | "missing" | "no_run" | "error";
  readonly message?: string | undefined;
  readonly at: number;
}

export interface FatiaoActionFailure {
  readonly ok: false;
  readonly message: string;
  readonly needsConfirmation?: boolean | undefined;
  readonly laterRuns?: number | undefined;
  readonly outcomeUnknown?: boolean | undefined;
  readonly stage?:
    | "placeholder"
    | "attempt"
    | "send"
    | "card_update"
    | "attempt_update"
    | undefined;
}

export interface FatiaoUndoSnapshot {
  readonly cardId: string;
  readonly decision: FatiaoTerminalDecision | null;
  readonly progress: FatiaoProgress;
  readonly rank: number;
  readonly activeAttempt: FatiaoAttemptPointer | null;
  readonly decisions: ReadonlyArray<FatiaoDecision>;
}

export type FatiaoUndoableResult =
  | { readonly ok: true; readonly undoSnapshot: FatiaoUndoSnapshot }
  | { readonly ok: false; readonly message: string };

export interface FatiaoActionResult {
  readonly ok: boolean;
  readonly message?: string | undefined;
}

export type FatiaoExportResult =
  | {
      readonly ok: true;
      readonly json: string;
      readonly cardCount: number;
      readonly attemptCount: number;
    }
  | { readonly ok: false; readonly message: string };

export type FatiaoImportStrategy = "skip_conflicts" | "overwrite_conflicts";

export type FatiaoImportPreviewResult =
  | {
      readonly ok: true;
      readonly bundle: FatiaoExportBundle;
      readonly plan: FatiaoImportPlan;
    }
  | { readonly ok: false; readonly message: string };

export type FatiaoImportResult =
  | {
      readonly ok: true;
      readonly importedCards: number;
      readonly overwrittenCards: number;
      readonly importedAttempts: number;
      readonly identicalCards: number;
      readonly identicalAttempts: number;
      readonly skippedConflicts: number;
    }
  | {
      readonly ok: false;
      readonly message: string;
      readonly importedCards?: number | undefined;
      readonly importedAttempts?: number | undefined;
    };

export interface FatiaoStoreState {
  readonly config: FatiaoConfig | null;
  readonly storageMode: FatiaoStorageMode;
  readonly storageScopeKey: string;
  readonly configStatus:
    | "none"
    | "validating"
    | "ready"
    | "offline"
    | "need_reselect"
    | "error"
    | "no_permission";
  readonly configError: string | null;
  readonly directoryState: FatiaoScanDirectoryState | null;
  readonly scanState: "idle" | "loading" | "ready" | "error";
  readonly scanError: string | null;
  readonly cards: Readonly<Record<string, FatiaoCardRecord>>;
  readonly issues: ReadonlyArray<FatiaoScanIssue>;
  readonly metaIssue: FatiaoScanIssue | null;
  readonly truncated: boolean;
  readonly lastLoadedAt: number | null;
  readonly pendingQuickInput: string;
  readonly pendingCaptures: ReadonlyArray<FatiaoSourceRef>;
  readonly drafts: Readonly<Record<string, FatiaoCardDraft>>;
  readonly conflicts: Readonly<Record<string, FatiaoConflictState>>;
  readonly busy: Readonly<Record<string, boolean>>;
  readonly errors: Readonly<Record<string, string | null>>;
  readonly attempts: Readonly<Record<string, FatiaoAttemptsState>>;
  readonly threadChecks: Readonly<Record<string, FatiaoThreadCheck>>;
  readonly viewCache: Readonly<Record<string, FatiaoComputedGroup>>;
  readonly layout: "grid" | "list";
  readonly setConfig: (config: FatiaoConfig | null) => Promise<void>;
  readonly setStorageModeLocal: () => Promise<void>;
  readonly setStorageScopeKey: (scopeKey: string) => Promise<void>;
  readonly load: (options?: { readonly refreshListCache?: boolean }) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly setLayout: (layout: "grid" | "list") => void;
  readonly rememberViewGroups: (groups: Readonly<Record<string, FatiaoComputedGroup>>) => void;
  readonly setPendingQuickInput: (text: string) => void;
  readonly addPendingCapture: (ref: FatiaoSourceRef) => void;
  readonly removePendingCapture: (id: string) => void;
  readonly setEditDraft: (cardId: string, patch: FatiaoEditDraft) => void;
  readonly clearEditDraft: (cardId: string) => void;
  readonly setDispatchPromptDraft: (cardId: string, text: string) => void;
  readonly clearDispatchPromptDraft: (cardId: string) => void;
  readonly setReturnNoteDraft: (cardId: string, text: string) => void;
  readonly clearReturnNoteDraft: (cardId: string) => void;
  readonly setAcceptanceScopeDraft: (cardId: string, text: string) => void;
  readonly clearAcceptanceScopeDraft: (cardId: string) => void;
  readonly captureQuickIdea: (input: {
    readonly text: string;
    readonly project?: FatiaoProjectRef | null | undefined;
    readonly target?: FatiaoTarget | null | undefined;
    readonly plannedDate?: string | null | undefined;
    readonly lines?: ReadonlyArray<string> | undefined;
  }) => Promise<{
    readonly ok: boolean;
    readonly createdIds: ReadonlyArray<string>;
    readonly remainingText?: string | undefined;
    readonly message?: string | undefined;
  }>;
  readonly savePendingCapture: (ref: FatiaoSourceRef) => Promise<{
    readonly ok: boolean;
    readonly createdId?: string | undefined;
    readonly message?: string | undefined;
  }>;
  readonly saveCardEdits: (
    cardId: string,
    patch: Partial<
      Pick<
        FatiaoCard,
        | "title"
        | "body"
        | "acceptance"
        | "intent"
        | "lane"
        | "target"
        | "sourceRefs"
        | "project"
        | "plannedDate"
        | "manualOnly"
      >
    >,
    options?: {
      readonly expectedRevision?: string | undefined;
      readonly createIfMissing?: boolean | undefined;
      readonly clearEditDraft?: boolean | undefined;
    },
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly resolveConflictWithDisk: (cardId: string) => Promise<void>;
  readonly overrideConflictWithLocal: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly message?: string | undefined;
  }>;
  readonly retryCardSave: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly message?: string | undefined;
  }>;
  readonly restoreBackup: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly message?: string | undefined;
  }>;
  readonly restoreQuarantinedBackup: (input: {
    readonly cardId: string;
    readonly monthKey: string;
  }) => Promise<{
    readonly ok: boolean;
    readonly message?: string | undefined;
  }>;
  readonly previewQuarantinedBackup: (input: {
    readonly cardId: string;
    readonly monthKey: string;
  }) => Promise<{
    readonly ok: boolean;
    readonly preview?: string | undefined;
    readonly card?: FatiaoCard | undefined;
    readonly message?: string | undefined;
  }>;
  readonly clearCardConflict: (cardId: string) => void;
  readonly clearCardError: (cardId: string) => void;
  readonly deleteCard: (
    cardId: string,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly restoreDeletedCard: (
    cardId: string,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly reopenCard: (
    cardId: string,
    progress?: FatiaoProgress,
    rank?: number,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly completeCardManually: (cardId: string, note?: string) => Promise<FatiaoUndoableResult>;
  readonly cancelCard: (cardId: string, reason?: string) => Promise<FatiaoUndoableResult>;
  readonly undoCardDecision: (
    cardId: string,
    undoSnapshot: FatiaoUndoSnapshot,
  ) => Promise<FatiaoActionResult>;
  readonly setCardProgress: (
    cardId: string,
    progress: FatiaoProgress,
    rank?: number,
  ) => Promise<FatiaoActionResult>;
  readonly arrangeProgressGroup: (
    progress: FatiaoProgress,
    orderedIds: ReadonlyArray<string>,
  ) => Promise<FatiaoActionResult>;
  readonly setCardProject: (
    cardId: string,
    project: FatiaoProjectRef | null,
  ) => Promise<FatiaoActionResult>;
  readonly setCardPlannedDate: (
    cardId: string,
    plannedDate: string | null,
  ) => Promise<FatiaoActionResult>;
  readonly setCardManualOnly: (cardId: string, manualOnly: boolean) => Promise<FatiaoActionResult>;
  readonly adoptPlan: (
    cardId: string,
    input: { readonly summary: string },
  ) => Promise<FatiaoActionResult>;
  readonly switchToManualFromReview: (cardId: string) => Promise<FatiaoActionResult>;
  readonly exportFatiaoBundle: () => Promise<FatiaoExportResult>;
  readonly previewImportBundle: (raw: string) => Promise<FatiaoImportPreviewResult>;
  readonly importFatiaoBundle: (
    raw: string,
    strategy: FatiaoImportStrategy,
  ) => Promise<FatiaoImportResult>;
  readonly migrateFileDirToLocal: () => Promise<FatiaoMigrationResult>;
  readonly moveCard: (
    cardId: string,
    lane: FatiaoLane,
    rank: number,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly arrangeLane: (
    lane: FatiaoLane,
    orderedIds: ReadonlyArray<string>,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly loadAttempts: (cardId: string) => Promise<void>;
  readonly verifyCardThread: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly status?: "ok" | "missing" | "no_run" | "error" | undefined;
    readonly message?: string | undefined;
  }>;
  readonly reconcilePendingDispatch: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly status?:
      | "linked"
      | "verified_not_created"
      | "not_found_in_thread"
      | "error"
      | undefined;
    readonly message?: string | undefined;
  }>;
  readonly markPendingDraft: (
    cardId: string,
    pendingDraft: FatiaoPendingDraft,
  ) => Promise<{ readonly ok: boolean; readonly message?: string | undefined }>;
  readonly reconcilePendingDraft: (cardId: string) => Promise<{
    readonly ok: boolean;
    readonly status?: "linked" | "not_found" | "error" | undefined;
    readonly runId?: string | null | undefined;
    readonly message?: string | undefined;
  }>;
  readonly dispatchCard: (input: FatiaoDispatchCardInput) => Promise<FatiaoDispatchResult>;
  readonly acceptCard: (input: FatiaoAcceptCardInput) => Promise<FatiaoAcceptResult>;
  readonly returnCard: (input: FatiaoReturnCardInput) => Promise<FatiaoReturnResult>;
}

export interface FatiaoDispatchCardInput {
  readonly cardId: string;
  readonly target: FatiaoResolvedTarget;
  readonly workspace: FatiaoWorkspacePlan;
  readonly intent?: FatiaoIntent | undefined;
  readonly adoptedPlan?: FatiaoAdoptedPlan | null | undefined;
  readonly prompt: string;
  readonly threadMode: FatiaoThreadMode;
  readonly existingThreadId?: ThreadId | undefined;
  readonly existingThreadWorktreePath?: string | null | undefined;
  readonly existingThreadBranch?: string | null | undefined;
  readonly isGitRepo: boolean | undefined;
  readonly existingMessageCount?: number | undefined;
  readonly replaceActiveAttempt?: boolean | undefined;
}

export interface FatiaoDispatchResult {
  readonly ok: boolean;
  readonly threadId?: ThreadId | undefined;
  readonly runId?: string | null | undefined;
  readonly outcomeUnknown?: boolean | undefined;
  readonly message?: string | undefined;
  readonly stage?: string | undefined;
}

export interface FatiaoAcceptCardInput {
  readonly cardId: string;
  readonly scope: string;
  readonly delivery: string;
  readonly allowLaterConversation?: boolean | undefined;
}

export type FatiaoAcceptResult =
  | { readonly ok: true; readonly decision: FatiaoAcceptedDecision }
  | FatiaoActionFailure;

export interface FatiaoReturnCardInput {
  readonly cardId: string;
  readonly note: string;
  readonly allowLaterConversation?: boolean | undefined;
}

export type FatiaoReturnResult =
  | { readonly ok: true; readonly threadId: ThreadId; readonly runId: string | null }
  | FatiaoActionFailure;

function initialPrefs() {
  return readStoredFatiaoPrefs();
}

function errorText(error: unknown, fallback: string): string {
  return fatiaoErrorMessage(error, fallback);
}

const localBroadcasters = new Map<string, FatiaoCrossTabSync>();

function localBroadcastFor(scopeKey: string): FatiaoCrossTabSync {
  let broadcaster = localBroadcasters.get(scopeKey);
  if (broadcaster === undefined) {
    broadcaster = createFatiaoCrossTabSync(fatiaoSyncChannelName(scopeKey), () => undefined, {
      originId: fatiaoTabSyncOriginId(),
    });
    localBroadcasters.set(scopeKey, broadcaster);
  }
  return broadcaster;
}

function localFatiaoStore(scopeKey: string): FatiaoFileStore {
  const base = createFatiaoIdbFileStore(fatiaoIdbDatabaseName(scopeKey));
  const broadcaster = localBroadcastFor(scopeKey);
  return {
    listEntries: (directoryPath) => base.listEntries(directoryPath),
    readFile: (relativePath, options) => base.readFile(relativePath, options),
    writeFile: async (relativePath, contents, options) => {
      const result = await base.writeFile(relativePath, contents, options);
      if (result.status === "ok") broadcaster.notify();
      return result;
    },
  };
}

export interface FatiaoReadyContext {
  readonly mode: FatiaoStorageMode;
  readonly config: FatiaoConfig | null;
  readonly store: FatiaoFileStore;
  readonly setRefreshListCache: (refresh: boolean) => void;
}

function initialStorageScopeKey(): string {
  const stored = readStoredFatiaoStorageScopeKey();
  if (stored !== null) return stored;
  try {
    const initial = appAtomRegistry.get(localEnvironmentIdAtom) ?? "default";
    writeStoredFatiaoStorageScopeKey(initial);
    return initial;
  } catch {
    return "default";
  }
}

function storeNotReadyMessage(state: FatiaoStoreState): string {
  if (state.storageMode === "local") return state.configError ?? LOCAL_NOT_READY;
  return state.config === null ? NOT_CONFIGURED : NOT_READY;
}

function getReadyContextFromState(state: FatiaoStoreState): FatiaoReadyContext | null {
  if (state.storageMode === "local") {
    if (state.configStatus !== "ready") return null;
    return {
      mode: "local",
      config: null,
      store: localFatiaoStore(state.storageScopeKey),
      setRefreshListCache: () => undefined,
    };
  }
  if (state.config === null || state.configStatus !== "ready") return null;
  const adapter = createFatiaoFileStore({
    environmentId: state.config.environmentId,
    cwd: state.config.workspaceRoot,
  });
  return {
    mode: "file_dir",
    config: state.config,
    store: adapter.store,
    setRefreshListCache: adapter.setRefreshListCache,
  };
}

function nextCardVersion(card: Pick<FatiaoCard, "version">): number {
  return (card.version ?? 1) + 1;
}

function cachedStatusGroup(group: FatiaoComputedGroup | undefined): FatiaoComputedGroup | null {
  if (group === "working" || group === "action" || group === "review" || group === "abnormal") {
    return group;
  }
  return null;
}

function shellLiveForEnvironment(environmentId: EnvironmentId | null): boolean {
  if (environmentId === null) return true;
  try {
    return appAtomRegistry.get(environmentShell.statusAtom(environmentId)) === "live";
  } catch {
    return false;
  }
}

function cardStatusContext(state: FatiaoStoreState, card: FatiaoCard): FatiaoCardStatusContext {
  const environmentId =
    card.pendingDispatch?.target.environmentId ??
    card.activeAttempt?.environmentId ??
    card.threadBinding?.environmentId ??
    null;
  const environment = environmentId === null ? null : readEnvironment(environmentId);
  return {
    environmentConnected: environmentId === null || environment?.connection.phase === "connected",
    shellLive: shellLiveForEnvironment(environmentId),
    shell: fatiaoShellForCard(card),
    isWorking: isThreadWorking,
    cachedGroup: cachedStatusGroup(state.viewCache[card.id]),
    threadConfirmedMissing: state.threadChecks[card.id]?.status === "missing",
  };
}

function cardStatusFor(state: FatiaoStoreState, card: FatiaoCard): FatiaoCardStatus {
  return computeFatiaoCardStatus(card, cardStatusContext(state, card));
}

function isMoveableCard(card: FatiaoCard): boolean {
  return (
    card.deletedAt === null &&
    card.decision === null &&
    card.pendingDispatch === null &&
    (card.activeAttempt === null ||
      card.activeAttempt.status === "rejected" ||
      card.activeAttempt.status === "verified_not_created")
  );
}

function isFatiaoDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function normalizeProjectRef(project: FatiaoProjectRef): FatiaoProjectRef | null {
  const environmentId = project.environmentId.trim();
  const projectId = project.projectId.trim();
  if (environmentId.length === 0 || projectId.length === 0) return null;
  const projectTitle = project.projectTitle?.trim();
  return {
    environmentId: environmentId as FatiaoProjectRef["environmentId"],
    projectId: projectId as FatiaoProjectRef["projectId"],
    ...(projectTitle === undefined || projectTitle.length === 0 ? {} : { projectTitle }),
  };
}

function buildUndoSnapshot(card: FatiaoCard): FatiaoUndoSnapshot {
  return {
    cardId: card.id,
    decision: card.decision,
    progress: card.progress ?? "todo",
    rank: card.rank,
    activeAttempt: card.activeAttempt,
    decisions: card.decisions,
  };
}

function manualCompleteBlockMessage(status: FatiaoCardStatus): string {
  if (status.group === "working") return WORKING_CANNOT_COMPLETE;
  if (status.group === "action") return ACTION_NEEDS_USER;
  if (status.hint === "reconcile") return RECONCILE_CANNOT_DECIDE;
  return CARD_CANNOT_COMPLETE;
}

type FatiaoSnapshotForTransfer =
  | {
      readonly ok: true;
      readonly cards: ReadonlyArray<FatiaoCard>;
      readonly attempts: ReadonlyArray<FatiaoAttempt>;
    }
  | { readonly ok: false; readonly message: string };

async function readFatiaoSnapshotForTransfer(
  store: FatiaoFileStore,
  owner: FatiaoConfig | null,
): Promise<FatiaoSnapshotForTransfer> {
  const scan = await scanFatiaoData({
    store,
    ...(owner === null ? {} : { expectedOwner: owner }),
  });
  if (scan.directoryState === "missing_root") {
    return { ok: false, message: DATA_DIR_MISSING };
  }
  if (scan.wrongOwner !== null) return { ok: false, message: WRONG_OWNER };
  if (scan.accessError !== null) return { ok: false, message: scan.accessError.message };
  const attempts: FatiaoAttempt[] = [];
  for (const record of scan.cards) {
    const list = await listFatiaoAttempts({
      store,
      card: { id: record.card.id, createdAt: record.card.createdAt },
    });
    if (list.status !== "ok") return { ok: false, message: list.message };
    for (const attemptRecord of list.attempts) attempts.push(attemptRecord.attempt);
  }
  return {
    ok: true,
    cards: scan.cards.map((record) => normalizeFatiaoCard(record.card)),
    attempts,
  };
}

function cardRecordFromSnapshots(
  cards: Readonly<Record<string, FatiaoCardRecord>>,
  scanned: ReadonlyArray<FatiaoCardRecord>,
  truncated: boolean,
): Readonly<Record<string, FatiaoCardRecord>> {
  const next: Record<string, FatiaoCardRecord> = truncated ? { ...cards } : {};
  for (const record of scanned) next[record.card.id] = record;
  return next;
}

function pruneViewCache(
  viewCache: Readonly<Record<string, FatiaoComputedGroup>>,
  cards: Readonly<Record<string, FatiaoCardRecord>>,
): Readonly<Record<string, FatiaoComputedGroup>> {
  const next: Record<string, FatiaoComputedGroup> = {};
  for (const [cardId, group] of Object.entries(viewCache)) {
    if (cards[cardId] !== undefined) next[cardId] = group;
  }
  return next;
}

function shellSupportsContinue(environmentId: EnvironmentId, threadId: ThreadId): boolean {
  const shell = readThreadShell(scopeThreadRef(environmentId, threadId));
  if (shell === null || shell.deletedAt !== null) return false;
  if (
    shell.hasPendingApprovals ||
    shell.hasPendingUserInput ||
    shell.pendingSubagentRequest != null ||
    (shell.pendingGuestMessageCount ?? 0) > 0 ||
    backgroundWorkNeedsUserAction(shell.pendingBackgroundTasks) ||
    shell.hasActionableProposedPlan
  ) {
    return false;
  }
  return !isThreadWorking(shell);
}

function shellNeedsUserOrBlocksCompletion(
  shell: Pick<
    EnvironmentThreadShell,
    | "hasPendingApprovals"
    | "hasPendingUserInput"
    | "pendingSubagentRequest"
    | "pendingGuestMessageCount"
    | "pendingBackgroundTasks"
    | "hasActionableProposedPlan"
  >,
): boolean {
  return (
    shell.hasPendingApprovals ||
    shell.hasPendingUserInput ||
    shell.pendingSubagentRequest != null ||
    (shell.pendingGuestMessageCount ?? 0) > 0 ||
    backgroundWorkNeedsUserAction(shell.pendingBackgroundTasks) ||
    backgroundWorkHoldsCompletion(shell.pendingBackgroundTasks) ||
    shell.hasActionableProposedPlan
  );
}

function threadIdIsFree(threadId: ThreadId): boolean {
  const shells = readThreadShells();
  if (shells.some((shell) => shell.id === threadId)) return false;
  const cards = useFatiaoStore.getState().cards;
  for (const record of Object.values(cards)) {
    const card = record.card;
    if (card.activeAttempt?.threadId === threadId) return false;
    if (card.threadBinding?.threadId === threadId) return false;
    if (card.pendingDispatch?.threadId === threadId) return false;
  }
  return true;
}

function allocateFreeThreadId(): ThreadId | null {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = newThreadId();
    if (threadIdIsFree(candidate)) return candidate;
  }
  return null;
}

function isResolvedTarget(target: FatiaoTarget | null): target is FatiaoResolvedTarget {
  return (
    target !== null &&
    target.modelSelection !== undefined &&
    target.runtimeMode !== undefined &&
    target.interactionMode !== undefined &&
    typeof target.projectTitle === "string"
  );
}

function activeAttemptReplacementBlock(state: FatiaoStoreState, card: FatiaoCard): string | null {
  const attempt = card.activeAttempt;
  if (attempt === null) return null;
  if (attempt.status === "rejected" || attempt.status === "verified_not_created") return null;
  if (attempt.status === "unknown" || attempt.status === "pending") return UNKNOWN_DISPATCH_LOCK;
  const shell = fatiaoShellForCard(card);
  if (shell === null) {
    return state.threadChecks[card.id]?.status === "missing" ? null : CHECKING_THREAD_LOCK;
  }
  if (shell.deletedAt !== null) return null;
  if (isThreadWorking(shell) || shellNeedsUserOrBlocksCompletion(shell)) {
    return LOCKED_ACTIVE_MESSAGE;
  }
  if (attempt.runId === null) return UNVERIFIED_ROUND_LOCK;
  const latest = shell.latestRun;
  if (latest === null || latest.runId !== attempt.runId) return LATER_PROGRESS_LOCK;
  const failed =
    latest.status === "failed" ||
    latest.status === "interrupted" ||
    latest.status === "cancelled" ||
    latest.status === "rolled_back" ||
    shell.runtime?.status === "failed" ||
    shell.source.status === "failed";
  return failed ? null : COMPLETED_ROUND_LOCK;
}

export const useFatiaoStore = create<FatiaoStoreState>((set, get) => {
  const initial = initialPrefs();

  const setCardError = (cardId: string, message: string | null) => {
    set((state) => ({
      errors: { ...state.errors, [cardId]: message },
    }));
  };

  const putCardRecord = (record: FatiaoCardRecord) => {
    set((state) => ({
      cards: { ...state.cards, [record.card.id]: record },
      conflicts: Object.fromEntries(
        Object.entries(state.conflicts).filter(([cardId]) => cardId !== record.card.id),
      ),
      errors: { ...state.errors, [record.card.id]: null },
    }));
  };

  const handleEndedRace = (
    save: Awaited<ReturnType<typeof saveFatiaoCard>>,
  ): { readonly ok: false; readonly message: string } | null => {
    if (save.status !== "conflict" || save.disk === undefined) return null;
    if (save.disk.card.decision === null) return null;
    putCardRecord(save.disk);
    return { ok: false, message: CARD_ALREADY_ENDED };
  };

  const clearEditDraftInState = (state: FatiaoStoreState, cardId: string) => {
    const current = state.drafts[cardId];
    if (current === undefined || current.edit === undefined) return state.drafts;
    const { edit: _edit, ...rest } = current;
    if (Object.values(rest).every((value) => value === undefined)) {
      const next = { ...state.drafts };
      delete next[cardId];
      return next;
    }
    return { ...state.drafts, [cardId]: rest };
  };

  const clearDraftFieldInState = (
    state: FatiaoStoreState,
    cardId: string,
    field: keyof FatiaoCardDraft,
  ) => {
    const current = state.drafts[cardId];
    if (current === undefined || current[field] === undefined) return state.drafts;
    const nextDraft = { ...current };
    delete nextDraft[field];
    if (Object.values(nextDraft).every((value) => value === undefined)) {
      const next = { ...state.drafts };
      delete next[cardId];
      return next;
    }
    return { ...state.drafts, [cardId]: nextDraft };
  };

  const handleSaveFailure = (
    cardId: string,
    localCard: FatiaoCard,
    result: Awaited<ReturnType<typeof saveFatiaoCard>>,
    diskPreview?: string,
  ): string => {
    const message = result.message ?? CONFLICT_MESSAGE;
    if (
      result.status === "conflict" ||
      result.status === "backup_failed" ||
      result.status === "card_missing" ||
      result.status === "truncated"
    ) {
      const reason: FatiaoConflictReason =
        result.status === "conflict"
          ? "conflict"
          : result.status === "backup_failed"
            ? "backup_failed"
            : result.status === "card_missing"
              ? "card_missing"
              : "truncated";
      set((state) => ({
        cards: result.disk !== undefined ? { ...state.cards, [cardId]: result.disk } : state.cards,
        conflicts: {
          ...state.conflicts,
          [cardId]: {
            cardId,
            local: localCard,
            disk: result.disk ?? null,
            ...(diskPreview === undefined ? {} : { diskPreview }),
            reason,
            message,
          },
        },
        errors: { ...state.errors, [cardId]: message },
      }));
      return message;
    }
    setCardError(cardId, message);
    return message;
  };

  const readFreshCardRecord = async (
    store: FatiaoFileStore,
    cardId: string,
    fallbackCard?: FatiaoCard,
  ): Promise<FatiaoCardRecord | null> => {
    const stateRecord = get().cards[cardId];
    const card = stateRecord?.card ?? fallbackCard;
    if (card === undefined) return null;
    const snapshot = await readFatiaoCardSnapshot({
      store,
      path: fatiaoCardPath(card.createdAt, card.id),
    });
    if (snapshot.status === "ok") {
      set((state) => ({
        cards: { ...state.cards, [cardId]: snapshot.record },
      }));
      return snapshot.record;
    }
    return null;
  };

  const persistAttempt = async (
    store: FatiaoFileStore,
    cardCreatedAt: string,
    attempt: FatiaoAttempt,
    knownRevision?: string,
  ): Promise<{
    readonly ok: boolean;
    readonly revision?: string | undefined;
    readonly message?: string | undefined;
  }> => {
    const path = fatiaoAttemptPath(cardCreatedAt, attempt.cardId, attempt.id);
    if (knownRevision !== undefined) {
      const updated = await updateFatiaoAttempt({
        store,
        attempt,
        expectedRevision: knownRevision,
        cardCreatedAt,
      });
      if (updated.status === "saved") return { ok: true, revision: updated.revision };
      if (updated.status === "missing") {
        const created = await writeNewFatiaoAttempt({ store, attempt, cardCreatedAt });
        return created.status === "saved"
          ? { ok: true, revision: created.revision }
          : { ok: false, message: created.message ?? ATTEMPT_WRITE_FAILED };
      }
      return { ok: false, message: updated.message ?? ATTEMPT_UPDATE_FAILED };
    }
    const read = await store.readFile(path, { allowMissing: true });
    if (read.status === "missing") {
      const created = await writeNewFatiaoAttempt({ store, attempt, cardCreatedAt });
      return created.status === "saved"
        ? { ok: true, revision: created.revision }
        : { ok: false, message: created.message ?? ATTEMPT_WRITE_FAILED };
    }
    if (read.status === "error") {
      return { ok: false, message: read.message ?? ATTEMPT_READ_FAILED };
    }
    const revision = fileContentRevision(read.contents ?? "");
    const updated = await updateFatiaoAttempt({
      store,
      attempt,
      expectedRevision: revision,
      cardCreatedAt,
    });
    return updated.status === "saved"
      ? { ok: true, revision: updated.revision }
      : { ok: false, message: updated.message ?? ATTEMPT_UPDATE_FAILED };
  };

  const sendPreparedAttempt = async (input: {
    readonly card: FatiaoCard;
    readonly cardRecord: FatiaoCardRecord;
    readonly fileStore: FatiaoFileStore;
    readonly pending: FatiaoPendingDispatch;
    readonly attempt: FatiaoAttempt;
    readonly startTurnInput: StartThreadTurnInput;
    readonly attemptRevision: string;
    readonly onCardBeforeSend?: FatiaoCard;
    readonly explicitFailureCard?: FatiaoCard;
  }): Promise<FatiaoDispatchResult> => {
    const { card, pending, attempt, attemptRevision, fileStore } = input;
    const environmentId = pending.target.environmentId;
    const result = await runAtomCommand(
      appAtomRegistry,
      threadEnvironment.startTurn,
      { environmentId, input: input.startTurnInput },
      { reportFailure: false, reportDefect: false },
    );
    const cardRecord = input.cardRecord;
    const createdAt = card.createdAt;
    const baseCard = input.onCardBeforeSend ?? card;

    if (result._tag === "Success") {
      const receipt = readStartTurnReceipt(result.value);
      let runId: string | null = null;
      if ("projection" in receipt) {
        runId = findRunByUserMessageId(receipt.projection.runs, pending.messageId)?.id ?? null;
      }
      if (runId === null) {
        const projection = await readFatiaoThreadProjection(environmentId, pending.threadId, [
          "runs",
        ]);
        if (projection.status === "ok") {
          runId = findRunByUserMessageId(projection.value.runs, pending.messageId)?.id ?? null;
        }
      }
      const sentAt = new Date().toISOString();
      const sentAttempt: FatiaoAttempt = {
        ...attempt,
        dispatchStatus: "sent",
        runId: runId as FatiaoAttempt["runId"],
        sentAt,
        updatedAt: sentAt,
        error: null,
      };
      const attemptPersist = await persistAttempt(
        fileStore,
        createdAt,
        sentAttempt,
        attemptRevision,
      );
      if (!attemptPersist.ok) {
        const message = SEND_SAVED_BUT_CARD_FAILED;
        setCardError(card.id, message);
        return {
          ok: false,
          outcomeUnknown: false,
          stage: "attempt_update",
          threadId: pending.threadId,
          runId,
          message,
        };
      }
      const pointer = {
        id: sentAttempt.id,
        commandId: sentAttempt.commandId,
        threadId: sentAttempt.threadId,
        messageId: sentAttempt.messageId,
        runId: sentAttempt.runId,
        environmentId: sentAttempt.environmentId,
        projectId: sentAttempt.projectId,
        round: sentAttempt.round,
        workspace: sentAttempt.workspace,
        status: "sent" as const,
        needsReceiptBackfill: runId === null,
        createdAt: sentAttempt.createdAt,
        updatedAt: sentAt,
        error: null,
      };
      const nextCard: FatiaoCard = {
        ...baseCard,
        pendingDispatch: null,
        pendingDraft: null,
        activeAttempt: pointer,
        threadBinding: {
          environmentId: pending.target.environmentId,
          projectId: pending.target.projectId,
          threadId: pending.threadId,
        },
        target: pending.target,
        intent: pending.intent,
        round: Math.max(baseCard.round, pending.round),
        updatedAt: sentAt,
        version: nextCardVersion(baseCard),
      };
      const save = await saveFatiaoCard({
        store: fileStore,
        card: nextCard,
        expectedRevision: cardRecord.revision,
      });
      if (save.status !== "saved") {
        const disk = save.disk ?? (await readFreshCardRecord(fileStore, card.id, baseCard));
        set((state) => ({
          cards: disk !== null ? { ...state.cards, [card.id]: disk } : state.cards,
          errors: { ...state.errors, [card.id]: SEND_SAVED_BUT_CARD_FAILED },
          conflicts:
            save.status === "conflict" && disk !== null
              ? {
                  ...state.conflicts,
                  [card.id]: {
                    cardId: card.id,
                    local: nextCard,
                    disk,
                    reason: "conflict" as const,
                    message: SEND_SAVED_BUT_CARD_FAILED,
                  },
                }
              : state.conflicts,
        }));
        return {
          ok: false,
          outcomeUnknown: false,
          stage: "card_update",
          threadId: pending.threadId,
          runId,
          message: SEND_SAVED_BUT_CARD_FAILED,
        };
      }
      putCardRecord({
        card: nextCard,
        path: fatiaoCardPath(nextCard.createdAt, nextCard.id),
        revision: save.revision!,
      });
      set((state) => ({
        drafts: clearDraftFieldInState(state, card.id, "dispatchPrompt"),
        threadChecks: {
          ...state.threadChecks,
          [card.id]: { status: "ok", at: Date.now() },
        },
      }));
      return { ok: true, threadId: pending.threadId, runId };
    }

    const failureMessage = errorText(squashAtomCommandFailure(result), SEND_REJECTED_MESSAGE);
    const classification = classifyDispatchFailure(result);
    const failedAt = new Date().toISOString();
    if (classification === "explicit") {
      const rejectedAttempt: FatiaoAttempt = {
        ...attempt,
        dispatchStatus: "rejected",
        error: failureMessage,
        updatedAt: failedAt,
      };
      await persistAttempt(fileStore, createdAt, rejectedAttempt, attemptRevision);
      const nextCard: FatiaoCard = input.explicitFailureCard
        ? {
            ...input.explicitFailureCard,
            pendingDispatch: null,
            updatedAt: failedAt,
            version: nextCardVersion(baseCard),
          }
        : {
            ...baseCard,
            pendingDispatch: null,
            activeAttempt: null,
            updatedAt: failedAt,
            version: nextCardVersion(baseCard),
          };
      const save = await saveFatiaoCard({
        store: fileStore,
        card: nextCard,
        expectedRevision: cardRecord.revision,
      });
      if (save.status === "saved") {
        putCardRecord({
          card: nextCard,
          path: fatiaoCardPath(nextCard.createdAt, nextCard.id),
          revision: save.revision!,
        });
      } else {
        handleSaveFailure(card.id, nextCard, save);
      }
      return { ok: false, stage: "send", message: failureMessage };
    }

    const unknownAttempt: FatiaoAttempt = {
      ...attempt,
      dispatchStatus: "unknown",
      error: failureMessage,
      updatedAt: failedAt,
    };
    await persistAttempt(fileStore, createdAt, unknownAttempt, attemptRevision);
    const unknownPointer = {
      id: unknownAttempt.id,
      commandId: unknownAttempt.commandId,
      threadId: unknownAttempt.threadId,
      messageId: unknownAttempt.messageId,
      runId: null,
      environmentId: unknownAttempt.environmentId,
      projectId: unknownAttempt.projectId,
      round: unknownAttempt.round,
      workspace: unknownAttempt.workspace,
      status: "unknown" as const,
      createdAt: unknownAttempt.createdAt,
      updatedAt: failedAt,
      error: failureMessage,
    };
    const nextCard: FatiaoCard = {
      ...baseCard,
      activeAttempt: unknownPointer,
      updatedAt: failedAt,
      version: nextCardVersion(baseCard),
    };
    const save = await saveFatiaoCard({
      store: fileStore,
      card: nextCard,
      expectedRevision: cardRecord.revision,
    });
    if (save.status === "saved") {
      putCardRecord({
        card: nextCard,
        path: fatiaoCardPath(nextCard.createdAt, nextCard.id),
        revision: save.revision!,
      });
    } else {
      handleSaveFailure(card.id, nextCard, save);
    }
    return {
      ok: false,
      outcomeUnknown: true,
      stage: "send",
      threadId: pending.threadId,
      message: `${SEND_UNKNOWN_MESSAGE}（${failureMessage}）`,
    };
  };

  const initialConfig = readStoredFatiaoConfig();
  const initialStorageMode = readStoredFatiaoStorageMode();

  return {
    config: initialConfig,
    storageMode: initialStorageMode,
    storageScopeKey: initialStorageScopeKey(),
    configStatus:
      initialStorageMode === "local"
        ? "validating"
        : initialConfig === null
          ? "none"
          : "validating",
    configError: null,
    directoryState: null,
    scanState: "idle",
    scanError: null,
    cards: {},
    issues: [],
    metaIssue: null,
    truncated: false,
    lastLoadedAt: null,
    pendingQuickInput: "",
    pendingCaptures: [],
    drafts: {},
    conflicts: {},
    busy: {},
    errors: {},
    attempts: {},
    threadChecks: {},
    viewCache: initial.viewCache,
    layout: initial.layout,

    setConfig: async (config) => {
      writeStoredFatiaoConfig(config);
      if (config === null && get().storageMode === "local") {
        set({ config: null });
        return;
      }
      if (config !== null) writeStoredFatiaoStorageMode("file_dir");
      set({
        config,
        ...(config === null ? {} : { storageMode: "file_dir" as const }),
        configStatus: config === null ? "none" : "validating",
        configError: null,
        directoryState: null,
        scanState: "idle",
        scanError: null,
        cards: {},
        issues: [],
        metaIssue: null,
        truncated: false,
        lastLoadedAt: null,
        conflicts: {},
        errors: {},
        attempts: {},
        threadChecks: {},
        viewCache: {},
      });
      writeStoredFatiaoPrefs({ layout: get().layout, viewCache: {} });
      if (config !== null) await get().load({ refreshListCache: true });
    },

    setStorageModeLocal: async () => {
      writeStoredFatiaoStorageMode("local");
      set({
        storageMode: "local",
        configStatus: "validating",
        configError: null,
        directoryState: null,
        scanState: "idle",
        scanError: null,
        cards: {},
        issues: [],
        metaIssue: null,
        truncated: false,
        lastLoadedAt: null,
        conflicts: {},
        errors: {},
        attempts: {},
        threadChecks: {},
        viewCache: {},
      });
      writeStoredFatiaoPrefs({ layout: get().layout, viewCache: {} });
      await get().load({ refreshListCache: true });
    },

    setStorageScopeKey: async (scopeKey) => {
      const state = get();
      if (state.storageScopeKey === scopeKey) return;
      writeStoredFatiaoStorageScopeKey(scopeKey);
      if (state.storageMode !== "local") {
        set({ storageScopeKey: scopeKey });
        return;
      }
      if (state.storageScopeKey === "default" && scopeKey !== "default") {
        try {
          await migrateFatiaoStore({
            sourceStore: createFatiaoIdbFileStore(fatiaoIdbDatabaseName("default")),
            sourceOwner: null,
            localStore: createFatiaoIdbFileStore(fatiaoIdbDatabaseName(scopeKey)),
          });
        } catch {
          // The bootstrap scope stays readable even when it cannot be copied forward.
        }
      }
      set({
        storageScopeKey: scopeKey,
        configStatus: "validating",
        configError: null,
        directoryState: null,
        scanState: "idle",
        scanError: null,
        cards: {},
        issues: [],
        metaIssue: null,
        truncated: false,
        lastLoadedAt: null,
        conflicts: {},
        errors: {},
        attempts: {},
        threadChecks: {},
        viewCache: {},
      });
    },

    load: async (options) => {
      const state = get();
      if (state.storageMode === "local") {
        const scopeKey = state.storageScopeKey;
        set({
          ...(state.configStatus === "ready" ? {} : { configStatus: "validating" as const }),
          configError: null,
          scanState: "loading",
        });
        try {
          const store = localFatiaoStore(scopeKey);
          const scan = await scanFatiaoData({ store });
          const current = get();
          if (current.storageMode !== "local" || current.storageScopeKey !== scopeKey) return;
          if (scan.accessError !== null) {
            set({
              configStatus: "error",
              configError: scan.accessError.message,
              directoryState: scan.directoryState,
              scanState: "error",
              scanError: scan.accessError.message,
              issues: scan.issues,
              metaIssue: scan.metaIssue,
              truncated: scan.truncated,
            });
            return;
          }
          const cards = cardRecordFromSnapshots(current.cards, scan.cards, scan.truncated);
          const viewCache = pruneViewCache(current.viewCache, cards);
          const prefChanged = JSON.stringify(viewCache) !== JSON.stringify(current.viewCache);
          set({
            configStatus: "ready",
            configError: null,
            directoryState: scan.directoryState,
            scanState: "ready",
            scanError: null,
            cards,
            issues: scan.issues,
            metaIssue: scan.metaIssue,
            truncated: scan.truncated,
            lastLoadedAt: Date.now(),
            viewCache,
          });
          if (prefChanged) {
            writeStoredFatiaoPrefs({ layout: current.layout, viewCache });
          }
        } catch (error) {
          set({
            configStatus: "error",
            configError: errorText(error, LOCAL_LOAD_FAILED),
            scanState: "error",
            scanError: errorText(error, LOCAL_LOAD_FAILED),
          });
        }
        return;
      }
      const config = state.config;
      if (config === null) {
        set({
          configStatus: "none",
          configError: null,
          directoryState: null,
          scanState: "idle",
          scanError: null,
        });
        return;
      }
      set({ configStatus: "validating", configError: null, scanState: "loading" });
      const environment = readEnvironment(config.environmentId);
      if (environment === null) {
        set({
          configStatus: "need_reselect",
          configError: PROJECT_MISSING,
          scanState: "idle",
        });
        return;
      }
      if (environment.connection.phase !== "connected") {
        set({
          configStatus: "offline",
          configError: OFFLINE,
          scanState: get().lastLoadedAt === null ? "idle" : "ready",
        });
        return;
      }
      const project = readProjects().find(
        (candidate) =>
          candidate.environmentId === config.environmentId && candidate.id === config.projectId,
      );
      if (project === undefined || project.archivedAt !== null || project.isScratch === true) {
        set({
          configStatus: "need_reselect",
          configError: PROJECT_MISSING,
          scanState: "idle",
        });
        return;
      }
      if (project.workspaceRoot !== config.workspaceRoot) {
        set({
          configStatus: "need_reselect",
          configError: PROJECT_MOVED,
          scanState: "idle",
        });
        return;
      }
      if (
        !readEnvironmentScope(config.environmentId, AuthFilesystemReadScope) ||
        !readEnvironmentScope(config.environmentId, AuthFilesystemWriteScope)
      ) {
        set({ configStatus: "no_permission", configError: NO_PERMISSION, scanState: "idle" });
        return;
      }
      const adapter = createFatiaoFileStore({
        environmentId: config.environmentId,
        cwd: config.workspaceRoot,
      });
      adapter.setRefreshListCache(options?.refreshListCache === true);
      try {
        const scan = await scanFatiaoData({
          store: adapter.store,
          expectedOwner: config,
        });
        const state = get();
        if (scan.directoryState === "missing_root") {
          set({
            configStatus: "need_reselect",
            configError: "数据目录文件夹已不存在，请重新选择",
            directoryState: scan.directoryState,
            scanState: "error",
            scanError: scan.rootError ?? "数据目录文件夹已不存在",
          });
          return;
        }
        if (scan.wrongOwner !== null) {
          set({
            configStatus: "need_reselect",
            configError: WRONG_OWNER,
            directoryState: scan.directoryState,
            scanState: "error",
            scanError: WRONG_OWNER,
            cards: {},
          });
          return;
        }
        if (scan.accessError !== null) {
          set({
            configStatus: "error",
            configError: scan.accessError.message,
            directoryState: scan.directoryState,
            scanState: "error",
            scanError: scan.accessError.message,
            issues: scan.issues,
            metaIssue: scan.metaIssue,
            truncated: scan.truncated,
          });
          return;
        }
        const cards = cardRecordFromSnapshots(state.cards, scan.cards, scan.truncated);
        const viewCache = pruneViewCache(state.viewCache, cards);
        const prefChanged = JSON.stringify(viewCache) !== JSON.stringify(state.viewCache);
        set({
          configStatus: "ready",
          configError: null,
          directoryState: scan.directoryState,
          scanState: "ready",
          scanError: null,
          cards,
          issues: scan.issues,
          metaIssue: scan.metaIssue,
          truncated: scan.truncated,
          lastLoadedAt: Date.now(),
          viewCache,
        });
        if (prefChanged) {
          writeStoredFatiaoPrefs({ layout: state.layout, viewCache });
        }
      } catch (error) {
        set({
          configStatus: "error",
          configError: errorText(error, NOT_READY),
          scanState: "error",
          scanError: errorText(error, NOT_READY),
        });
      }
    },

    refresh: async () => {
      await get().load({ refreshListCache: true });
    },

    exportFatiaoBundle: async () => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      try {
        const snapshot = await readFatiaoSnapshotForTransfer(context.store, context.config);
        if (!snapshot.ok) return { ok: false, message: snapshot.message };
        const bundle: FatiaoExportBundle = {
          kind: "fatiao-export",
          schemaVersion: FATIAO_SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          cards: snapshot.cards,
          attempts: snapshot.attempts,
        };
        return {
          ok: true,
          json: serializeFatiaoExportBundle(bundle),
          cardCount: snapshot.cards.length,
          attemptCount: snapshot.attempts.length,
        };
      } catch (error) {
        return { ok: false, message: errorText(error, EXPORT_FAILED) };
      }
    },

    previewImportBundle: async (raw) => {
      const bundle = parseFatiaoExportBundle(raw);
      if (bundle === null) return { ok: false, message: IMPORT_INVALID_BUNDLE };
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) {
        const cards = Object.values(state.cards).map((record) => normalizeFatiaoCard(record.card));
        const attempts = Object.values(state.attempts).flatMap((attemptsState) =>
          attemptsState.records.map((record) => record.attempt),
        );
        return { ok: true, bundle, plan: planFatiaoImport({ cards, attempts }, bundle) };
      }
      try {
        const snapshot = await readFatiaoSnapshotForTransfer(context.store, context.config);
        if (!snapshot.ok) return { ok: false, message: snapshot.message };
        return {
          ok: true,
          bundle,
          plan: planFatiaoImport({ cards: snapshot.cards, attempts: snapshot.attempts }, bundle),
        };
      } catch (error) {
        return { ok: false, message: errorText(error, IMPORT_FAILED) };
      }
    },

    importFatiaoBundle: async (raw, strategy) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const bundle = parseFatiaoExportBundle(raw);
      if (bundle === null) return { ok: false, message: IMPORT_INVALID_BUNDLE };
      let importedCards = 0;
      let importedAttempts = 0;
      try {
        const scan = await scanFatiaoData({
          store: context.store,
          ...(context.config === null ? {} : { expectedOwner: context.config }),
        });
        if (scan.directoryState === "missing_root") {
          return { ok: false, message: DATA_DIR_MISSING };
        }
        if (scan.wrongOwner !== null) return { ok: false, message: WRONG_OWNER };
        if (scan.accessError !== null) return { ok: false, message: scan.accessError.message };
        const existingAttempts: FatiaoAttempt[] = [];
        for (const record of scan.cards) {
          const list = await listFatiaoAttempts({
            store: context.store,
            card: { id: record.card.id, createdAt: record.card.createdAt },
          });
          if (list.status !== "ok") return { ok: false, message: list.message };
          for (const attemptRecord of list.attempts) existingAttempts.push(attemptRecord.attempt);
        }
        const plan = planFatiaoImport(
          { cards: scan.cards.map((record) => record.card), attempts: existingAttempts },
          bundle,
        );
        const existingRecords = new Map(scan.cards.map((record) => [record.card.id, record]));
        const cardCreatedAtById = new Map<string, string>();
        for (const record of scan.cards) {
          cardCreatedAtById.set(record.card.id, record.card.createdAt);
        }
        for (const card of bundle.cards) {
          if (!cardCreatedAtById.has(card.id)) cardCreatedAtById.set(card.id, card.createdAt);
        }
        const createCard = (card: FatiaoCard) =>
          createFatiaoCard({
            store: context.store,
            card: normalizeFatiaoCard(card),
            ...(context.config === null ? {} : { owner: context.config }),
          });
        for (const card of plan.newCards) {
          const saved = await createCard(card);
          if (saved.status !== "saved") {
            return {
              ok: false,
              message: saved.message ?? IMPORT_FAILED,
              importedCards,
              importedAttempts,
            };
          }
          importedCards += 1;
        }
        let overwrittenCards = 0;
        if (strategy === "overwrite_conflicts") {
          for (const conflict of plan.conflicts) {
            if (conflict.existing.createdAt !== conflict.incoming.createdAt) {
              return {
                ok: false,
                message: IMPORT_CREATED_AT_MISMATCH,
                importedCards,
                importedAttempts,
              };
            }
            const incoming = normalizeFatiaoCard(conflict.incoming);
            const existingRecord = existingRecords.get(conflict.cardId);
            if (existingRecord === undefined) {
              const saved = await createCard(incoming);
              if (saved.status !== "saved") {
                return {
                  ok: false,
                  message: saved.message ?? IMPORT_FAILED,
                  importedCards,
                  importedAttempts,
                };
              }
              importedCards += 1;
            } else {
              const saved = await saveFatiaoCard({
                store: context.store,
                card: incoming,
                expectedRevision: existingRecord.revision,
              });
              if (saved.status !== "saved") {
                return {
                  ok: false,
                  message: saved.message ?? IMPORT_FAILED,
                  importedCards,
                  importedAttempts,
                };
              }
              overwrittenCards += 1;
            }
            cardCreatedAtById.set(incoming.id, incoming.createdAt);
          }
        }
        for (const attempt of plan.newAttempts) {
          const cardCreatedAt = cardCreatedAtById.get(attempt.cardId);
          if (cardCreatedAt === undefined) continue;
          const saved = await writeNewFatiaoAttempt({
            store: context.store,
            attempt,
            cardCreatedAt,
          });
          if (saved.status === "saved") {
            importedAttempts += 1;
            continue;
          }
          if (
            saved.status === "conflict" &&
            saved.disk?.attempt.id === attempt.id &&
            saved.disk.attempt.cardId === attempt.cardId
          ) {
            continue;
          }
          return {
            ok: false,
            message: saved.message ?? IMPORT_FAILED,
            importedCards,
            importedAttempts,
          };
        }
        await get().load({ refreshListCache: true });
        return {
          ok: true,
          importedCards,
          overwrittenCards,
          importedAttempts,
          identicalCards: plan.identicalCardIds.length,
          identicalAttempts: plan.identicalAttemptIds.length,
          skippedConflicts: strategy === "skip_conflicts" ? plan.conflicts.length : 0,
        };
      } catch (error) {
        return {
          ok: false,
          message: errorText(error, IMPORT_FAILED),
          importedCards,
          importedAttempts,
        };
      }
    },

    migrateFileDirToLocal: async () => {
      const state = get();
      if (state.storageMode !== "file_dir" || state.config === null) {
        return { ok: false, message: MIGRATION_UNAVAILABLE };
      }
      const config = state.config;
      const scopeKey = state.storageScopeKey;
      const fileAdapter = createFatiaoFileStore({
        environmentId: config.environmentId,
        cwd: config.workspaceRoot,
      });
      fileAdapter.setRefreshListCache(true);
      try {
        const localStore = createFatiaoIdbFileStore(fatiaoIdbDatabaseName(scopeKey));
        const migrated = await migrateFatiaoStore({
          sourceStore: fileAdapter.store,
          sourceOwner: config,
          localStore,
        });
        if (!migrated.ok) return migrated;
        writeStoredFatiaoStorageMode("local");
        set({
          storageMode: "local",
          configStatus: "validating",
          configError: null,
          directoryState: null,
          scanState: "idle",
          scanError: null,
          cards: {},
          issues: [],
          metaIssue: null,
          truncated: false,
          lastLoadedAt: null,
          conflicts: {},
          errors: {},
          attempts: {},
          threadChecks: {},
          viewCache: {},
        });
        await get().load({ refreshListCache: true });
        if (get().configStatus !== "ready") {
          writeStoredFatiaoStorageMode("file_dir");
          set({ storageMode: "file_dir" });
          await get().load({ refreshListCache: true });
          return { ok: false, message: MIGRATION_VERIFY_FAILED };
        }
        return {
          ok: true,
          cardCount: migrated.cardCount,
          attemptCount: migrated.attemptCount,
        };
      } catch (error) {
        return { ok: false, message: errorText(error, MIGRATION_VERIFY_FAILED) };
      }
    },

    setLayout: (layout) => {
      set({ layout });
      const state = get();
      writeStoredFatiaoPrefs({ layout, viewCache: state.viewCache });
    },

    rememberViewGroups: (groups) => {
      const state = get();
      let changed = false;
      const next = { ...state.viewCache };
      for (const [cardId, group] of Object.entries(groups)) {
        if (state.viewCache[cardId] === group) continue;
        next[cardId] = group;
        changed = true;
      }
      if (!changed) return;
      set({ viewCache: next });
      writeStoredFatiaoPrefs({ layout: state.layout, viewCache: next });
    },

    setPendingQuickInput: (text) => set({ pendingQuickInput: text }),

    addPendingCapture: (ref) => {
      set((state) => ({
        pendingCaptures: state.pendingCaptures.some((item) => item.id === ref.id)
          ? state.pendingCaptures
          : [...state.pendingCaptures, ref],
      }));
    },

    removePendingCapture: (id) => {
      set((state) => ({
        pendingCaptures: state.pendingCaptures.filter((item) => item.id !== id),
      }));
    },

    setEditDraft: (cardId, patch) => {
      set((state) => ({
        drafts: {
          ...state.drafts,
          [cardId]: { ...state.drafts[cardId], edit: { ...state.drafts[cardId]?.edit, ...patch } },
        },
      }));
    },

    clearEditDraft: (cardId) => {
      set((state) => ({ drafts: clearEditDraftInState(state, cardId) }));
    },

    setDispatchPromptDraft: (cardId, text) => {
      set((state) => ({
        drafts: {
          ...state.drafts,
          [cardId]: { ...state.drafts[cardId], dispatchPrompt: text },
        },
      }));
    },

    clearDispatchPromptDraft: (cardId) => {
      set((state) => ({ drafts: clearDraftFieldInState(state, cardId, "dispatchPrompt") }));
    },

    setReturnNoteDraft: (cardId, text) => {
      set((state) => ({
        drafts: {
          ...state.drafts,
          [cardId]: { ...state.drafts[cardId], returnNote: text },
        },
      }));
    },

    clearReturnNoteDraft: (cardId) => {
      set((state) => ({ drafts: clearDraftFieldInState(state, cardId, "returnNote") }));
    },

    setAcceptanceScopeDraft: (cardId, text) => {
      set((state) => ({
        drafts: {
          ...state.drafts,
          [cardId]: { ...state.drafts[cardId], acceptanceScope: text },
        },
      }));
    },

    clearAcceptanceScopeDraft: (cardId) => {
      set((state) => ({ drafts: clearDraftFieldInState(state, cardId, "acceptanceScope") }));
    },

    captureQuickIdea: async (input) => {
      const state = get();
      const context = getReadyContextFromState(state);
      const rawText = input.text.trim();
      if (context === null) {
        set({ pendingQuickInput: input.text });
        return { ok: false, createdIds: [], message: storeNotReadyMessage(state) };
      }
      const plannedDate = input.plannedDate ?? null;
      if (plannedDate !== null && !isFatiaoDateString(plannedDate)) {
        return { ok: false, createdIds: [], message: INVALID_PLANNED_DATE };
      }
      const lines =
        input.lines !== undefined && input.lines.length > 0
          ? input.lines.map((line) => line.trim()).filter(Boolean)
          : rawText.length > 0
            ? [rawText]
            : [];
      if (lines.length === 0) return { ok: true, createdIds: [] };
      const existingRanks = Object.values(state.cards)
        .map((record) => record.card)
        .filter((card) => card.deletedAt === null && card.decision === null)
        .map((card) => card.rank);
      let nextRank = existingRanks.length === 0 ? 1024 : Math.min(...existingRanks) - 1024;
      const createdIds: string[] = [];
      const project: FatiaoProjectRef | null =
        input.project !== undefined
          ? input.project
          : input.target !== undefined && input.target !== null
            ? {
                environmentId: input.target.environmentId,
                projectId: input.target.projectId,
                ...(input.target.projectTitle === undefined
                  ? {}
                  : { projectTitle: input.target.projectTitle }),
              }
            : null;
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!;
        const now = new Date().toISOString();
        const longLine = line.length > 180;
        const title = longLine ? `${line.slice(0, 179)}…` : line;
        const card: FatiaoCard = {
          id: randomUUID(),
          schemaVersion: FATIAO_SCHEMA_VERSION,
          title,
          body: longLine ? line : "",
          sourceRefs: [],
          project,
          target: null,
          intent: null,
          progress: "todo",
          plannedDate,
          manualOnly: false,
          adoptedPlan: null,
          version: 1,
          acceptance: "",
          rank: nextRank,
          blockedBy: [],
          activeAttempt: null,
          decision: null,
          decisions: [],
          lane: "idea",
          round: 0,
          threadBinding: null,
          pendingDispatch: null,
          pendingDraft: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        nextRank -= 1024;
        const saved = await createFatiaoCard({
          store: context.store,
          card,
          ...(context.config === null ? {} : { owner: context.config }),
        });
        if (saved.status !== "saved") {
          return {
            ok: false,
            createdIds,
            remainingText: lines.slice(index).join("\n"),
            message: saved.message ?? CREATE_CARD_FAILED,
          };
        }
        const record: FatiaoCardRecord = {
          card,
          path: fatiaoCardPath(card.createdAt, card.id),
          revision: saved.revision!,
        };
        putCardRecord(record);
        createdIds.push(card.id);
      }
      set({ pendingQuickInput: "" });
      return { ok: true, createdIds };
    },

    savePendingCapture: async (ref) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) {
        return { ok: false, message: storeNotReadyMessage(state) };
      }
      const citation = ref.citation;
      const firstLine =
        citation.text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find((line) => line.length > 0) ?? citation.text.trim();
      const title = firstLine.length > 120 ? `${firstLine.slice(0, 120)}…` : firstLine;
      const now = new Date().toISOString();
      const openRanks = Object.values(state.cards)
        .map((record) => record.card)
        .filter((card) => card.deletedAt === null && card.decision === null)
        .map((card) => card.rank);
      const card: FatiaoCard = {
        id: randomUUID(),
        schemaVersion: FATIAO_SCHEMA_VERSION,
        title,
        body: citation.text,
        sourceRefs: [ref],
        project: null,
        target: null,
        intent: null,
        progress: "todo",
        plannedDate: null,
        manualOnly: false,
        adoptedPlan: null,
        version: 1,
        acceptance: "",
        rank: openRanks.length === 0 ? 1024 : Math.min(...openRanks) - 1024,
        blockedBy: [],
        activeAttempt: null,
        decision: null,
        decisions: [],
        lane: "idea",
        round: 0,
        threadBinding: null,
        pendingDispatch: null,
        pendingDraft: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const saved = await createFatiaoCard({
        store: context.store,
        card,
        ...(context.config === null ? {} : { owner: context.config }),
      });
      if (saved.status !== "saved") {
        return { ok: false, message: saved.message ?? CAPTURE_SAVE_FAILED };
      }
      putCardRecord({
        card,
        path: fatiaoCardPath(card.createdAt, card.id),
        revision: saved.revision!,
      });
      set((current) => ({
        pendingCaptures: current.pendingCaptures.filter((item) => item.id !== ref.id),
      }));
      return { ok: true, createdId: card.id };
    },

    saveCardEdits: async (cardId, patch, options) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      const now = new Date().toISOString();
      if (options?.createIfMissing === true) {
        const baseCard = state.conflicts[cardId]?.local ?? record?.card;
        if (baseCard === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
        const nextCard: FatiaoCard = {
          ...baseCard,
          ...patch,
          updatedAt: now,
          version: nextCardVersion(baseCard),
        };
        const saved = await createFatiaoCard({
          store: context.store,
          card: nextCard,
          ...(context.config === null ? {} : { owner: context.config }),
        });
        if (saved.status === "saved") {
          putCardRecord({
            card: nextCard,
            path: fatiaoCardPath(nextCard.createdAt, nextCard.id),
            revision: saved.revision!,
          });
          set((current) => ({
            drafts:
              options.clearEditDraft === false
                ? current.drafts
                : clearEditDraftInState(current, cardId),
          }));
          return { ok: true };
        }
        if (saved.status === "conflict") {
          return { ok: false, message: handleSaveFailure(cardId, nextCard, saved) };
        }
        return { ok: false, message: saved.message ?? SAVE_FAILED };
      }
      if (record === undefined) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const currentCard = record.card;
      const nextCard: FatiaoCard = {
        ...currentCard,
        ...patch,
        updatedAt: now,
        version: nextCardVersion(currentCard),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: options?.expectedRevision ?? record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({
          card: nextCard,
          path: fatiaoCardPath(nextCard.createdAt, nextCard.id),
          revision: save.revision!,
        });
        set((current) => ({
          drafts:
            options?.clearEditDraft === false
              ? current.drafts
              : clearEditDraftInState(current, cardId),
        }));
        return { ok: true };
      }
      const message = handleSaveFailure(cardId, nextCard, save);
      return { ok: false, message };
    },

    resolveConflictWithDisk: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return;
      const local = state.conflicts[cardId]?.local ?? state.cards[cardId]?.card;
      if (local === undefined) return;
      const snapshot = await readFatiaoCardSnapshot({
        store: context.store,
        path: fatiaoCardPath(local.createdAt, cardId),
      });
      if (snapshot.status === "ok") {
        putCardRecord(snapshot.record);
      }
      set((current) => {
        const conflicts = { ...current.conflicts };
        delete conflicts[cardId];
        return {
          conflicts,
          drafts: clearEditDraftInState(current, cardId),
          errors: { ...current.errors, [cardId]: null },
        };
      });
    },

    overrideConflictWithLocal: async (cardId) => {
      const state = get();
      const conflict = state.conflicts[cardId];
      if (conflict === undefined) return { ok: false, message: NO_PENDING_CONFLICT };
      if (conflict.reason === "card_missing") {
        return get().saveCardEdits(
          cardId,
          {
            title: conflict.local.title,
            body: conflict.local.body,
            acceptance: conflict.local.acceptance,
            intent: conflict.local.intent,
            lane: conflict.local.lane,
            target: conflict.local.target,
            sourceRefs: conflict.local.sourceRefs,
            project: conflict.local.project,
            plannedDate: conflict.local.plannedDate,
            manualOnly: conflict.local.manualOnly,
          },
          { createIfMissing: true },
        );
      }
      if (conflict.reason === "truncated") {
        return { ok: false, message: TRUNCATED_MESSAGE };
      }
      if (conflict.disk !== null) {
        return get().saveCardEdits(
          cardId,
          {
            title: conflict.local.title,
            body: conflict.local.body,
            acceptance: conflict.local.acceptance,
            intent: conflict.local.intent,
            lane: conflict.local.lane,
            target: conflict.local.target,
            sourceRefs: conflict.local.sourceRefs,
            project: conflict.local.project,
            plannedDate: conflict.local.plannedDate,
            manualOnly: conflict.local.manualOnly,
          },
          { expectedRevision: conflict.disk.revision },
        );
      }
      return { ok: false, message: conflict.message };
    },

    retryCardSave: async (cardId) => {
      const state = get();
      const record = state.cards[cardId];
      const conflict = state.conflicts[cardId];
      const editDraft = state.drafts[cardId]?.edit;
      if (conflict?.reason === "conflict" || conflict?.reason === "truncated") {
        return { ok: false, message: conflict.message };
      }
      if (conflict?.reason === "card_missing") {
        return get().overrideConflictWithLocal(cardId);
      }
      if (record === undefined) {
        if (conflict !== undefined) return get().overrideConflictWithLocal(cardId);
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const targetCard = conflict?.local ?? record.card;
      const patch: Partial<
        Pick<
          FatiaoCard,
          | "title"
          | "body"
          | "acceptance"
          | "intent"
          | "lane"
          | "target"
          | "sourceRefs"
          | "project"
          | "plannedDate"
          | "manualOnly"
        >
      > =
        editDraft === undefined
          ? {
              title: targetCard.title,
              body: targetCard.body,
              acceptance: targetCard.acceptance,
              intent: targetCard.intent,
              lane: targetCard.lane,
              target: targetCard.target,
              sourceRefs: targetCard.sourceRefs,
              project: targetCard.project,
              plannedDate: targetCard.plannedDate,
              manualOnly: targetCard.manualOnly,
            }
          : {
              ...(editDraft.title === undefined ? {} : { title: editDraft.title }),
              ...(editDraft.body === undefined ? {} : { body: editDraft.body }),
              ...(editDraft.acceptance === undefined ? {} : { acceptance: editDraft.acceptance }),
              ...(editDraft.intent === undefined ? {} : { intent: editDraft.intent }),
              ...(editDraft.lane === undefined ? {} : { lane: editDraft.lane }),
              ...(editDraft.target === undefined ? {} : { target: editDraft.target }),
              ...(editDraft.project === undefined ? {} : { project: editDraft.project }),
            };
      return get().saveCardEdits(cardId, patch, {
        expectedRevision: conflict !== undefined ? undefined : record.revision,
      });
    },

    restoreBackup: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      const card = record?.card ?? state.conflicts[cardId]?.local;
      if (card === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const backup = await readFatiaoBackupPreview({ store: context.store, card });
      if (backup.status !== "ok" || backup.card === null || backup.truncated) {
        return { ok: false, message: BACKUP_UNAVAILABLE };
      }
      const current = await readFatiaoCardSnapshot({
        store: context.store,
        path: fatiaoCardPath(card.createdAt, card.id),
      });
      const expectedCurrentRevision =
        current.status === "ok"
          ? current.record.revision
          : current.status === "invalid"
            ? current.revision
            : null;
      if (current.status === "truncated") {
        return { ok: false, message: TRUNCATED_MESSAGE };
      }
      const restored = await restoreFatiaoCardFromRaw({
        store: context.store,
        path: fatiaoCardPath(card.createdAt, card.id),
        contents: serializeFatiaoCard(backup.card),
        expectedCurrentRevision,
      });
      if (restored.status !== "saved") {
        return { ok: false, message: restored.message ?? BACKUP_RESTORE_FAILED };
      }
      putCardRecord({
        card: backup.card,
        path: fatiaoCardPath(backup.card.createdAt, backup.card.id),
        revision: restored.revision!,
      });
      set((currentState) => {
        const conflicts = { ...currentState.conflicts };
        delete conflicts[cardId];
        return { conflicts, drafts: clearEditDraftInState(currentState, cardId) };
      });
      return { ok: true };
    },

    restoreQuarantinedBackup: async ({ cardId, monthKey }) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const cardPath = `${FATIAO_CARDS_DIR}/${monthKey}/${cardId}.json`;
      const backupPath = `${FATIAO_CARDS_DIR}/${monthKey}/${cardId}.bak.json`;
      const backupRead = await context.store.readFile(backupPath, { allowMissing: true });
      if (backupRead.status !== "ok" || backupRead.truncated === true) {
        return { ok: false, message: BACKUP_UNAVAILABLE };
      }
      const backupContents = backupRead.contents ?? "";
      const backupCard = parseFatiaoCard(backupContents);
      if (
        backupCard === null ||
        backupCard.id !== cardId ||
        fatiaoCardDirectoryPath(backupCard.createdAt) !== `${FATIAO_CARDS_DIR}/${monthKey}`
      ) {
        return { ok: false, message: BACKUP_UNAVAILABLE };
      }
      const current = await readFatiaoCardSnapshot({
        store: context.store,
        path: cardPath,
      });
      if (current.status === "ok") {
        return { ok: false, message: BACKUP_NOT_NEEDED };
      }
      if (current.status === "truncated") {
        return { ok: false, message: TRUNCATED_MESSAGE };
      }
      if (current.status === "error") {
        return { ok: false, message: current.message };
      }
      const expectedCurrentRevision = current.status === "invalid" ? current.revision : null;
      const restored = await restoreFatiaoCardFromRaw({
        store: context.store,
        path: cardPath,
        contents: backupContents,
        expectedCurrentRevision,
      });
      if (restored.status !== "saved") {
        return { ok: false, message: restored.message ?? BACKUP_RESTORE_FAILED };
      }
      putCardRecord({
        card: backupCard,
        path: cardPath,
        revision: restored.revision!,
      });
      set((currentState) => ({
        issues: currentState.issues.filter((issue) => issue.path !== cardPath),
      }));
      return { ok: true };
    },

    previewQuarantinedBackup: async ({ cardId, monthKey }) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const backupPath = `${FATIAO_CARDS_DIR}/${monthKey}/${cardId}.bak.json`;
      const backupRead = await context.store.readFile(backupPath, { allowMissing: true });
      if (backupRead.status !== "ok" || backupRead.truncated === true) {
        return { ok: false, message: BACKUP_UNAVAILABLE };
      }
      const contents = backupRead.contents ?? "";
      const backupCard = parseFatiaoCard(contents);
      if (backupCard === null || backupCard.id !== cardId) {
        return { ok: false, message: BACKUP_UNAVAILABLE };
      }
      return {
        ok: true,
        preview: contents.slice(0, 4_000),
        card: backupCard,
      };
    },

    clearCardConflict: (cardId) => {
      set((state) => {
        if (state.conflicts[cardId] === undefined) return state;
        const conflicts = { ...state.conflicts };
        delete conflicts[cardId];
        return { conflicts };
      });
    },

    clearCardError: (cardId) => {
      set((state) => ({ errors: { ...state.errors, [cardId]: null } }));
    },

    deleteCard: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...record.card,
        deletedAt: now,
        updatedAt: now,
        version: nextCardVersion(record.card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({
          card: nextCard,
          path: record.path,
          revision: save.revision!,
        });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    restoreDeletedCard: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      let record = state.cards[cardId] ?? null;
      if (record === null) {
        const conflict = state.conflicts[cardId];
        if (conflict === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
        record = await readFreshCardRecord(context.store, cardId, conflict.local);
        if (record === null) return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...record.card,
        deletedAt: null,
        updatedAt: now,
        version: nextCardVersion(record.card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    reopenCard: async (cardId, progress = "todo", rank) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      if (rank !== undefined && !Number.isFinite(rank)) {
        return { ok: false, message: CARD_CANNOT_MOVE };
      }
      const card = record.card;
      if (card.decision === null) return { ok: true };
      const targetProgress: FatiaoProgress = progress === "in_progress" ? "in_progress" : "todo";
      const existingRanks =
        rank === undefined
          ? Object.values(state.cards)
              .map((candidate) => candidate.card)
              .filter(
                (candidate) =>
                  candidate.id !== cardId &&
                  candidate.deletedAt === null &&
                  candidate.decision === null &&
                  (candidate.progress ?? "todo") === targetProgress,
              )
              .map((candidate) => candidate.rank)
          : [];
      const nextRank =
        rank ??
        (existingRanks.length === 0
          ? FATIAO_RANK_STEP
          : Math.max(...existingRanks) + FATIAO_RANK_STEP);
      const now = new Date().toISOString();
      const reopened: FatiaoDecision = {
        kind: "reopened",
        at: now,
        attemptId:
          card.activeAttempt?.id ??
          (card.decision.kind === "accepted" ? card.decision.attemptId : null),
        round: card.decision.kind === "accepted" ? card.decision.round : card.round,
      };
      const nextCard: FatiaoCard = {
        ...card,
        decision: null,
        progress: targetProgress,
        rank: nextRank,
        decisions: [...card.decisions, reopened],
        lane: "ready",
        activeAttempt: null,
        pendingDispatch: null,
        pendingDraft: null,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      if (save.status === "conflict" && save.disk?.card.decision === null) {
        putCardRecord(save.disk);
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    completeCardManually: async (cardId, note) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined || record.card.deletedAt !== null) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const card = record.card;
      if (card.decision !== null) return { ok: false, message: CARD_ALREADY_ENDED };
      const status = cardStatusFor(state, card);
      if (!status.canCompleteManually) {
        return { ok: false, message: manualCompleteBlockMessage(status) };
      }
      const now = new Date().toISOString();
      const trimmedNote = note?.trim() ?? "";
      const decision: FatiaoCompletedDecision = {
        kind: "completed",
        at: now,
        ...(trimmedNote.length === 0 ? {} : { note: trimmedNote }),
      };
      const undoSnapshot = buildUndoSnapshot(card);
      const nextCard: FatiaoCard = {
        ...card,
        decision,
        decisions: [...card.decisions, decision],
        progress: "todo",
        activeAttempt: null,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true, undoSnapshot };
      }
      const race = handleEndedRace(save);
      if (race !== null) return race;
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    cancelCard: async (cardId, reason) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined || record.card.deletedAt !== null) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const card = record.card;
      if (card.decision !== null) return { ok: false, message: CARD_ALREADY_ENDED };
      const status = cardStatusFor(state, card);
      if (!status.canCancel) {
        if (status.group === "working") return { ok: false, message: WORKING_CANNOT_CANCEL };
        if (
          status.hint === "reconcile" ||
          card.pendingDispatch !== null ||
          card.activeAttempt?.status === "unknown"
        ) {
          return { ok: false, message: RECONCILE_CANNOT_DECIDE };
        }
        return { ok: false, message: CARD_CANNOT_CANCEL };
      }
      const now = new Date().toISOString();
      const trimmedReason = reason?.trim() ?? "";
      const decision: FatiaoCancelledDecision = {
        kind: "cancelled",
        at: now,
        ...(trimmedReason.length === 0 ? {} : { reason: trimmedReason }),
      };
      const undoSnapshot = buildUndoSnapshot(card);
      const nextCard: FatiaoCard = {
        ...card,
        decision,
        decisions: [...card.decisions, decision],
        progress: "todo",
        activeAttempt: null,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true, undoSnapshot };
      }
      const race = handleEndedRace(save);
      if (race !== null) return race;
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    undoCardDecision: async (cardId, undoSnapshot) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      if (undoSnapshot.cardId !== cardId) {
        return { ok: false, message: UNDO_SNAPSHOT_MISMATCH };
      }
      const card = record.card;
      if (card.decision === null) return { ok: false, message: CARD_NOT_ENDED };
      const now = new Date().toISOString();
      let decisions: ReadonlyArray<FatiaoDecision> = card.decisions;
      if (
        card.decisions.length === undoSnapshot.decisions.length + 1 &&
        undoSnapshot.decisions.every(
          (decision, index) => JSON.stringify(decision) === JSON.stringify(card.decisions[index]),
        )
      ) {
        decisions = card.decisions.slice(0, undoSnapshot.decisions.length);
      }
      const nextCard: FatiaoCard = {
        ...card,
        decision: undoSnapshot.decision,
        progress: undoSnapshot.progress,
        rank: undoSnapshot.rank,
        activeAttempt: undoSnapshot.activeAttempt,
        decisions,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      if (save.status === "conflict" && save.disk?.card.decision === null) {
        putCardRecord(save.disk);
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    setCardProgress: async (cardId, progress, rank) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined || record.card.deletedAt !== null) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const card = record.card;
      if (card.decision !== null) return { ok: false, message: CARD_ALREADY_ENDED };
      if (!isMoveableCard(card)) return { ok: false, message: CARD_CANNOT_MOVE };
      if (rank !== undefined && !Number.isFinite(rank)) {
        return { ok: false, message: CARD_CANNOT_MOVE };
      }
      if ((card.progress ?? "todo") === progress && (rank === undefined || card.rank === rank)) {
        return { ok: true };
      }
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...card,
        progress,
        ...(rank === undefined ? {} : { rank }),
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    arrangeProgressGroup: async (progress, orderedIds) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const ranks = rebalanceRanks(orderedIds);
      for (const id of orderedIds) {
        const currentState = get();
        const record = currentState.cards[id];
        if (record === undefined) continue;
        const rank = ranks.get(id);
        if (rank === undefined) continue;
        const card = record.card;
        if (!isMoveableCard(card)) return { ok: false, message: CARD_CANNOT_MOVE };
        if ((card.progress ?? "todo") !== progress) continue;
        if (card.rank === rank) continue;
        const now = new Date().toISOString();
        const nextCard: FatiaoCard = {
          ...card,
          rank,
          updatedAt: now,
          version: nextCardVersion(card),
        };
        const save = await saveFatiaoCard({
          store: context.store,
          card: nextCard,
          expectedRevision: record.revision,
        });
        if (save.status !== "saved") {
          return { ok: false, message: handleSaveFailure(id, nextCard, save) };
        }
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
      }
      return { ok: true };
    },

    setCardProject: async (cardId, project) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const nextProject = project === null ? null : normalizeProjectRef(project);
      if (project !== null && nextProject === null) return { ok: false, message: INVALID_PROJECT };
      const card = record.card;
      const currentProject = card.project ?? null;
      if (
        (currentProject === null && nextProject === null) ||
        (currentProject !== null &&
          nextProject !== null &&
          currentProject.environmentId === nextProject.environmentId &&
          currentProject.projectId === nextProject.projectId &&
          (currentProject.projectTitle ?? null) === (nextProject.projectTitle ?? null))
      ) {
        return { ok: true };
      }
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...card,
        project: nextProject,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    setCardPlannedDate: async (cardId, plannedDate) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      if (plannedDate !== null && !isFatiaoDateString(plannedDate)) {
        return { ok: false, message: INVALID_PLANNED_DATE };
      }
      const card = record.card;
      if ((card.plannedDate ?? null) === plannedDate) return { ok: true };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...card,
        plannedDate,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    setCardManualOnly: async (cardId, manualOnly) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const card = record.card;
      if ((card.manualOnly ?? false) === manualOnly) return { ok: true };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...card,
        manualOnly,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    adoptPlan: async (cardId, input) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined || record.card.deletedAt !== null) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const card = record.card;
      if (card.decision !== null) return { ok: false, message: CARD_ALREADY_ENDED };
      if (card.pendingDispatch !== null) return { ok: false, message: PENDING_DISPATCH_EXISTS };
      const attempt = card.activeAttempt;
      if (attempt === null) return { ok: false, message: ADOPT_REQUIRES_REVIEW };
      if (attempt.status === "unknown" || attempt.status === "pending") {
        return { ok: false, message: UNKNOWN_DISPATCH_LOCK };
      }
      if (attempt.status === "rejected" || attempt.status === "verified_not_created") {
        return { ok: false, message: ADOPT_REQUIRES_REVIEW };
      }
      const summary = input.summary.trim();
      if (summary.length === 0) return { ok: false, message: ADOPT_EMPTY_SUMMARY };
      const status = cardStatusFor(state, card);
      if (status.group === "working") return { ok: false, message: WORKING_CANNOT_ADOPT };
      if (status.group !== "review") return { ok: false, message: ADOPT_REQUIRES_REVIEW };
      if (!status.canAdoptPlan) return { ok: false, message: ADOPT_REQUIRES_PLAN_INTENT };
      const now = new Date().toISOString();
      const adoptedPlan: FatiaoAdoptedPlan = {
        attemptId: attempt.id,
        round: attempt.round,
        threadId: attempt.threadId,
        runId: attempt.runId,
        summary,
        at: now,
      };
      const decision: FatiaoPlanAdoptedDecision = { kind: "plan_adopted", ...adoptedPlan };
      const nextCard: FatiaoCard = {
        ...card,
        adoptedPlan,
        decisions: [...card.decisions, decision],
        activeAttempt: null,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    switchToManualFromReview: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined || record.card.deletedAt !== null) {
        return { ok: false, message: CARD_MISSING_MESSAGE };
      }
      const card = record.card;
      if (card.decision !== null) return { ok: false, message: CARD_ALREADY_ENDED };
      if (card.pendingDispatch !== null) return { ok: false, message: PENDING_DISPATCH_EXISTS };
      const attempt = card.activeAttempt;
      if (attempt !== null && (attempt.status === "unknown" || attempt.status === "pending")) {
        return { ok: false, message: UNKNOWN_DISPATCH_LOCK };
      }
      const status = cardStatusFor(state, card);
      if (status.group === "working" || status.group === "action") {
        return { ok: false, message: SWITCH_MANUAL_BLOCKED };
      }
      if (status.hint === "reconcile" || status.hint === "reconcile_round") {
        return { ok: false, message: RECONCILE_CANNOT_DECIDE };
      }
      if (attempt === null && (card.progress ?? "todo") === "in_progress") return { ok: true };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...card,
        activeAttempt: null,
        progress: "in_progress",
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    moveCard: async (cardId, lane, rank) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      if (
        record.card.deletedAt !== null ||
        record.card.decision !== null ||
        (record.card.activeAttempt !== null &&
          record.card.activeAttempt.status !== "rejected" &&
          record.card.activeAttempt.status !== "verified_not_created") ||
        record.card.pendingDispatch !== null
      ) {
        return { ok: false, message: CARD_CANNOT_MOVE };
      }
      if (!Number.isFinite(rank)) return { ok: false, message: CARD_CANNOT_MOVE };
      if (record.card.lane === lane && record.card.rank === rank) return { ok: true };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...record.card,
        lane,
        rank,
        updatedAt: now,
        version: nextCardVersion(record.card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    arrangeLane: async (lane, orderedIds) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const ranks = rebalanceRanks(orderedIds);
      for (const id of orderedIds) {
        const currentState = get();
        const record = currentState.cards[id];
        if (record === undefined) continue;
        const rank = ranks.get(id);
        if (rank === undefined) continue;
        if (
          record.card.deletedAt !== null ||
          record.card.decision !== null ||
          (record.card.activeAttempt !== null &&
            record.card.activeAttempt.status !== "rejected" &&
            record.card.activeAttempt.status !== "verified_not_created") ||
          record.card.pendingDispatch !== null
        ) {
          return { ok: false, message: CARD_CANNOT_MOVE };
        }
        if (record.card.lane === lane && record.card.rank === rank) continue;
        const now = new Date().toISOString();
        const nextCard: FatiaoCard = {
          ...record.card,
          lane,
          rank,
          updatedAt: now,
          version: nextCardVersion(record.card),
        };
        const save = await saveFatiaoCard({
          store: context.store,
          card: nextCard,
          expectedRevision: record.revision,
        });
        if (save.status !== "saved") {
          return { ok: false, message: handleSaveFailure(id, nextCard, save) };
        }
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
      }
      return { ok: true };
    },

    loadAttempts: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      const record = state.cards[cardId];
      if (context === null || record === undefined) return;
      context.setRefreshListCache(true);
      set((current) => ({
        attempts: {
          ...current.attempts,
          [cardId]: {
            status: "loading",
            records: current.attempts[cardId]?.records ?? [],
            issues: current.attempts[cardId]?.issues ?? [],
            error: null,
          },
        },
      }));
      const result = await listFatiaoAttempts({
        store: context.store,
        card: { id: record.card.id, createdAt: record.card.createdAt },
      });
      if (result.status === "error") {
        set((current) => ({
          attempts: {
            ...current.attempts,
            [cardId]: {
              status: "error",
              records: current.attempts[cardId]?.records ?? [],
              issues: current.attempts[cardId]?.issues ?? [],
              error: result.message,
            },
          },
        }));
        return;
      }
      set((current) => ({
        attempts: {
          ...current.attempts,
          [cardId]: {
            status: "ready",
            records: result.attempts,
            issues: result.issues,
            error: null,
          },
        },
      }));
    },

    verifyCardThread: async (cardId) => {
      const state = get();
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const card = record.card;
      if (card.pendingDispatch !== null) {
        const result = await get().reconcilePendingDispatch(cardId);
        return {
          ok: result.ok,
          status:
            result.status === "linked"
              ? "ok"
              : result.status === "verified_not_created"
                ? "missing"
                : result.status === "not_found_in_thread"
                  ? "no_run"
                  : "error",
          ...(result.message === undefined ? {} : { message: result.message }),
        };
      }
      const attempt = card.activeAttempt;
      const binding = card.threadBinding;
      if (attempt === null || binding === null) {
        return { ok: false, status: "error", message: NO_THREAD_TO_CHECK };
      }
      const environment = readEnvironment(binding.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, status: "error", message: OFFLINE };
      }
      if (!readEnvironmentScope(binding.environmentId, AuthOrchestrationReadScope)) {
        return { ok: false, status: "error", message: NO_THREAD_READ_PERMISSION };
      }
      const titles = await readFatiaoThreadTitles(binding.environmentId, [binding.threadId]);
      if (titles.status === "error") {
        set((current) => ({
          threadChecks: {
            ...current.threadChecks,
            [cardId]: { status: "error", message: titles.message, at: Date.now() },
          },
        }));
        return { ok: false, status: "error", message: titles.message };
      }
      if (titles.value[binding.threadId] === undefined) {
        set((current) => ({
          threadChecks: {
            ...current.threadChecks,
            [cardId]: { status: "missing", at: Date.now() },
          },
        }));
        return { ok: true, status: "missing", message: THREAD_NOT_FOUND_MESSAGE };
      }
      const projection = await readFatiaoThreadProjection(binding.environmentId, binding.threadId, [
        "runs",
      ]);
      if (projection.status === "error") {
        set((current) => ({
          threadChecks: {
            ...current.threadChecks,
            [cardId]: { status: "error", message: projection.message, at: Date.now() },
          },
        }));
        return { ok: false, status: "error", message: projection.message };
      }
      if (projection.value.thread.projectId !== binding.projectId) {
        set((current) => ({
          threadChecks: {
            ...current.threadChecks,
            [cardId]: { status: "missing", at: Date.now() },
          },
        }));
        return { ok: true, status: "missing", message: THREAD_OWNER_MISMATCH };
      }
      const run = findRunForAttempt(projection.value.runs, attempt);
      if (run === undefined) {
        set((current) => ({
          threadChecks: { ...current.threadChecks, [cardId]: { status: "no_run", at: Date.now() } },
        }));
        return { ok: true, status: "no_run", message: RUN_NOT_FOUND_MESSAGE };
      }
      const now = new Date().toISOString();
      const nextPointer = {
        ...attempt,
        runId: run.id,
        status: "sent" as const,
        needsReceiptBackfill: false,
        updatedAt: now,
        error: null,
      };
      const nextCard: FatiaoCard = {
        ...card,
        activeAttempt: nextPointer,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const context = getReadyContextFromState(get());
      if (context === null) {
        return { ok: false, status: "error", message: storeNotReadyMessage(get()) };
      }
      const attemptRecord = await readFatiaoAttemptForUpdate(context.store, card, attempt.id);
      if (attemptRecord !== null) {
        await persistAttempt(
          context.store,
          card.createdAt,
          {
            ...attemptRecord,
            dispatchStatus: "sent",
            runId: run.id,
            error: null,
            updatedAt: now,
          },
          attemptRecord.revision,
        );
      }
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status !== "saved") {
        return {
          ok: false,
          status: "error",
          message: handleSaveFailure(cardId, nextCard, save),
        };
      }
      putCardRecord({
        card: nextCard,
        path: record.path,
        revision: save.revision!,
      });
      set((current) => ({
        threadChecks: { ...current.threadChecks, [cardId]: { status: "ok", at: Date.now() } },
      }));
      return { ok: true, status: "ok" };
    },

    reconcilePendingDispatch: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) {
        return { ok: false, status: "error", message: storeNotReadyMessage(state) };
      }
      const record = state.cards[cardId];
      if (record === undefined)
        return { ok: false, status: "error", message: CARD_MISSING_MESSAGE };
      const card = record.card;
      const pending = card.pendingDispatch;
      if (pending === null) {
        return { ok: true, status: "linked" };
      }
      const environment = readEnvironment(pending.target.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, status: "error", message: OFFLINE };
      }
      if (!readEnvironmentScope(pending.target.environmentId, AuthOrchestrationReadScope)) {
        return { ok: false, status: "error", message: NO_THREAD_READ_PERMISSION };
      }
      const titles = await readFatiaoThreadTitles(pending.target.environmentId, [pending.threadId]);
      if (titles.status === "error") {
        return { ok: false, status: "error", message: titles.message };
      }
      if (titles.value[pending.threadId] === undefined) {
        const now = new Date().toISOString();
        const attemptRecord = await readFatiaoAttemptForUpdate(
          context.store,
          card,
          pending.attemptId,
        );
        const failedAttempt: FatiaoAttempt =
          attemptRecord !== null
            ? {
                ...attemptRecord,
                dispatchStatus: "verified_not_created",
                error: THREAD_NOT_FOUND_MESSAGE,
                updatedAt: now,
              }
            : {
                id: pending.attemptId,
                cardId,
                schemaVersion: FATIAO_SCHEMA_VERSION,
                round: pending.round,
                commandId: pending.commandId,
                threadId: pending.threadId,
                messageId: pending.messageId,
                runId: null,
                environmentId: pending.target.environmentId,
                projectId: pending.target.projectId,
                threadMode: pending.threadMode,
                intent: pending.intent,
                title: pending.title,
                prompt: pending.prompt,
                acceptance: pending.acceptance,
                target: pending.target,
                workspace: pending.workspace,
                dispatchStatus: "verified_not_created",
                createdAt: pending.createdAt,
                updatedAt: now,
                error: THREAD_NOT_FOUND_MESSAGE,
              };
        const failedPersist = await persistAttempt(
          context.store,
          card.createdAt,
          failedAttempt,
          attemptRecord?.revision,
        );
        if (!failedPersist.ok) {
          return {
            ok: false,
            status: "error",
            message: failedPersist.message ?? ATTEMPT_SAVE_FAILED,
          };
        }
        const nextCard: FatiaoCard = {
          ...card,
          pendingDispatch: null,
          activeAttempt: card.activeAttempt?.id === pending.attemptId ? null : card.activeAttempt,
          threadBinding:
            card.threadBinding?.threadId === pending.threadId ? null : card.threadBinding,
          updatedAt: now,
          version: nextCardVersion(card),
        };
        const save = await saveFatiaoCard({
          store: context.store,
          card: nextCard,
          expectedRevision: record.revision,
        });
        if (save.status === "saved") {
          putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        } else {
          handleSaveFailure(cardId, nextCard, save);
        }
        set((current) => ({
          threadChecks: {
            ...current.threadChecks,
            [cardId]: { status: "missing", at: Date.now() },
          },
        }));
        return { ok: true, status: "verified_not_created", message: THREAD_NOT_FOUND_MESSAGE };
      }
      const projection = await readFatiaoThreadProjection(
        pending.target.environmentId,
        pending.threadId,
        ["runs"],
      );
      if (projection.status === "error") {
        return { ok: false, status: "error", message: projection.message };
      }
      if (projection.value.thread.projectId !== pending.target.projectId) {
        const message = PENDING_THREAD_OWNER_MISMATCH;
        return { ok: true, status: "not_found_in_thread", message };
      }
      const run = findRunByUserMessageId(projection.value.runs, pending.messageId);
      if (run === undefined) {
        const message =
          pending.threadMode === "new"
            ? "线程已存在但未找到本轮消息，可能 ID 已被占用；不会绑定或重发"
            : RUN_NOT_FOUND_MESSAGE;
        const attemptRecord = await readFatiaoAttemptForUpdate(
          context.store,
          card,
          pending.attemptId,
        );
        if (attemptRecord !== null) {
          await persistAttempt(
            context.store,
            card.createdAt,
            {
              ...attemptRecord,
              dispatchStatus: "unknown",
              error: message,
              updatedAt: new Date().toISOString(),
            },
            attemptRecord.revision,
          );
        }
        return { ok: true, status: "not_found_in_thread", message };
      }
      const now = new Date().toISOString();
      const attemptRecord = await readFatiaoAttemptForUpdate(
        context.store,
        card,
        pending.attemptId,
      );
      const sentAttempt: FatiaoAttempt =
        attemptRecord !== null
          ? {
              ...attemptRecord,
              dispatchStatus: "sent",
              runId: run.id,
              sentAt: attemptRecord.sentAt ?? now,
              error: null,
              updatedAt: now,
            }
          : {
              id: pending.attemptId,
              cardId,
              schemaVersion: FATIAO_SCHEMA_VERSION,
              round: pending.round,
              commandId: pending.commandId,
              threadId: pending.threadId,
              messageId: pending.messageId,
              runId: run.id,
              environmentId: pending.target.environmentId,
              projectId: pending.target.projectId,
              threadMode: pending.threadMode,
              intent: pending.intent,
              title: pending.title,
              prompt: pending.prompt,
              acceptance: pending.acceptance,
              target: pending.target,
              workspace: pending.workspace,
              dispatchStatus: "sent",
              createdAt: pending.createdAt,
              updatedAt: now,
              sentAt: now,
              error: null,
            };
      const attemptPersist = await persistAttempt(
        context.store,
        card.createdAt,
        sentAttempt,
        attemptRecord?.revision,
      );
      if (!attemptPersist.ok) {
        return {
          ok: false,
          status: "error",
          message: attemptPersist.message ?? ATTEMPT_SAVE_FAILED,
        };
      }
      const pointer = {
        id: pending.attemptId,
        commandId: pending.commandId,
        threadId: pending.threadId,
        messageId: pending.messageId,
        runId: run.id,
        environmentId: pending.target.environmentId,
        projectId: pending.target.projectId,
        round: pending.round,
        workspace: pending.workspace,
        status: "sent" as const,
        needsReceiptBackfill: false,
        createdAt: pending.createdAt,
        updatedAt: now,
        error: null,
      };
      const nextCard: FatiaoCard = {
        ...card,
        pendingDispatch: null,
        activeAttempt: pointer,
        threadBinding: {
          environmentId: pending.target.environmentId,
          projectId: pending.target.projectId,
          threadId: pending.threadId,
        },
        target: pending.target,
        intent: pending.intent,
        round: Math.max(card.round, pending.round),
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status !== "saved") {
        return {
          ok: false,
          status: "error",
          message: save.message ?? CARD_SAVE_FAILED,
        };
      }
      putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
      set((current) => ({
        drafts: clearDraftFieldInState(current, cardId, "dispatchPrompt"),
        threadChecks: { ...current.threadChecks, [cardId]: { status: "ok", at: Date.now() } },
      }));
      return { ok: true, status: "linked" };
    },

    markPendingDraft: async (cardId, pendingDraft) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const now = new Date().toISOString();
      const nextCard: FatiaoCard = {
        ...record.card,
        pendingDraft,
        target: record.card.target ?? {
          environmentId: pendingDraft.environmentId,
          projectId: pendingDraft.projectId,
        },
        updatedAt: now,
        version: nextCardVersion(record.card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        return { ok: true };
      }
      return { ok: false, message: handleSaveFailure(cardId, nextCard, save) };
    },

    reconcilePendingDraft: async (cardId) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) {
        return { ok: false, status: "error", message: storeNotReadyMessage(state) };
      }
      const record = state.cards[cardId];
      if (record === undefined) {
        return { ok: false, status: "error", message: CARD_MISSING_MESSAGE };
      }
      const pending = record.card.pendingDraft;
      if (pending === null)
        return { ok: true, status: "linked", runId: record.card.activeAttempt?.runId ?? null };
      const environment = readEnvironment(pending.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, status: "error", message: OFFLINE };
      }
      if (!readEnvironmentScope(pending.environmentId, AuthOrchestrationReadScope)) {
        return { ok: false, status: "error", message: NO_THREAD_READ_PERMISSION };
      }
      const projection = await readFatiaoThreadProjection(pending.environmentId, pending.threadId);
      if (projection.status === "error") {
        return { ok: false, status: "error", message: projection.message };
      }
      if (projection.value.thread.projectId !== pending.projectId) {
        return {
          ok: true,
          status: "not_found",
          message: DRAFT_THREAD_OWNER_MISMATCH,
        };
      }
      const prompt = pending.prompt.trim();
      const message = [...projection.value.messages]
        .reverse()
        .find((candidate) => candidate.role === "user" && candidate.text.trim() === prompt);
      if (message === undefined) {
        return {
          ok: true,
          status: "not_found",
          message: DRAFT_NOT_SENT,
        };
      }
      const run = findRunByUserMessageId(projection.value.runs, message.id);
      const project = readProjects().find(
        (candidate) =>
          candidate.environmentId === pending.environmentId && candidate.id === pending.projectId,
      );
      const thread = projection.value.thread;
      const target: FatiaoResolvedTarget = {
        environmentId: pending.environmentId,
        projectId: pending.projectId,
        projectTitle: project?.title ?? String(pending.projectId),
        modelSelection: thread.modelSelection,
        runtimeMode: thread.runtimeMode,
        interactionMode: thread.interactionMode,
      };
      const now = new Date().toISOString();
      const round = record.card.round + 1;
      const attemptId = pending.draftId;
      const commandId = CommandId.make(pending.draftId);
      const workspace: FatiaoWorkspacePlan =
        thread.worktreePath !== null
          ? {
              mode: "worktree",
              worktreePath: thread.worktreePath,
              branch: thread.branch,
            }
          : { mode: "local", branch: thread.branch };
      const pointer = {
        id: attemptId,
        commandId,
        threadId: pending.threadId,
        messageId: message.id,
        runId: run?.id ?? null,
        environmentId: pending.environmentId,
        projectId: pending.projectId,
        round,
        workspace,
        status: "sent" as const,
        needsReceiptBackfill: run === undefined,
        createdAt: now,
        updatedAt: now,
        error: null,
      };
      const attempt: FatiaoAttempt = {
        id: attemptId,
        cardId,
        schemaVersion: FATIAO_SCHEMA_VERSION,
        round,
        commandId,
        threadId: pending.threadId,
        messageId: message.id,
        runId: run?.id ?? null,
        environmentId: pending.environmentId,
        projectId: pending.projectId,
        threadMode: "new",
        intent: record.card.intent ?? "research",
        title: record.card.title,
        prompt,
        acceptance: record.card.acceptance,
        target,
        workspace,
        dispatchStatus: "sent",
        createdAt: pending.createdAt,
        updatedAt: now,
        sentAt: now,
        error: null,
      };
      const attemptWrite = await writeNewFatiaoAttempt({
        store: context.store,
        attempt,
        cardCreatedAt: record.card.createdAt,
      });
      if (
        attemptWrite.status !== "saved" &&
        !(
          attemptWrite.status === "conflict" &&
          attemptWrite.disk?.attempt.id === attemptId &&
          attemptWrite.disk.attempt.cardId === cardId &&
          attemptWrite.disk.attempt.threadId === pending.threadId
        )
      ) {
        return {
          ok: false,
          status: "error",
          message: attemptWrite.message ?? ATTEMPT_WRITE_FAILED,
        };
      }
      const nextCard: FatiaoCard = {
        ...record.card,
        pendingDraft: null,
        activeAttempt: pointer,
        threadBinding: {
          environmentId: pending.environmentId,
          projectId: pending.projectId,
          threadId: pending.threadId,
        },
        target,
        round,
        updatedAt: now,
        version: nextCardVersion(record.card),
      };
      const save = await saveFatiaoCard({
        store: context.store,
        card: nextCard,
        expectedRevision: record.revision,
      });
      if (save.status !== "saved") {
        return {
          ok: false,
          status: "error",
          message: save.message ?? CARD_SAVE_FAILED,
        };
      }
      putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
      set((current) => ({
        drafts: clearDraftFieldInState(current, cardId, "dispatchPrompt"),
      }));
      return { ok: true, status: "linked", runId: run?.id ?? null };
    },

    dispatchCard: async (input) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[input.cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const card = record.card;
      if (card.manualOnly === true) {
        return { ok: false, message: MANUAL_ONLY_DISPATCH };
      }
      if (card.pendingDispatch !== null) {
        return { ok: false, message: PENDING_DISPATCH_EXISTS };
      }
      if (card.decision !== null) {
        return { ok: false, message: CARD_ALREADY_ACCEPTED };
      }
      if (
        card.activeAttempt !== null &&
        card.activeAttempt.status !== "rejected" &&
        card.activeAttempt.status !== "verified_not_created"
      ) {
        if (input.replaceActiveAttempt !== true) {
          return { ok: false, message: LOCKED_ACTIVE_MESSAGE };
        }
        const block = activeAttemptReplacementBlock(state, card);
        if (block !== null) return { ok: false, message: block };
      }
      const prompt = input.prompt.trim();
      if (prompt.length === 0) return { ok: false, message: DISPATCH_EMPTY_PROMPT };
      if (
        context.config !== null &&
        input.target.environmentId === context.config.environmentId &&
        input.target.projectId === context.config.projectId
      ) {
        return { ok: false, message: DISPATCH_DATA_PROJECT };
      }
      const environment = readEnvironment(input.target.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, message: DISPATCH_ENV_OFFLINE };
      }
      if (!readEnvironmentScope(input.target.environmentId, AuthOrchestrationOperateScope)) {
        return { ok: false, message: DISPATCH_NO_PERMISSION };
      }
      const project = readProjects().find(
        (candidate) =>
          candidate.environmentId === input.target.environmentId &&
          candidate.id === input.target.projectId,
      );
      if (project === undefined || project.archivedAt !== null || project.isScratch === true) {
        return { ok: false, message: DISPATCH_PROJECT_MISSING };
      }
      const threadMode: FatiaoThreadMode = input.threadMode;
      let threadId: ThreadId;
      if (threadMode === "existing") {
        const existingThreadId = input.existingThreadId ?? card.threadBinding?.threadId;
        if (existingThreadId === undefined) {
          return { ok: false, message: DISPATCH_NO_THREAD };
        }
        if (!shellSupportsContinue(input.target.environmentId, existingThreadId)) {
          const shell = readThreadShell(
            scopeThreadRef(input.target.environmentId, existingThreadId),
          );
          return {
            ok: false,
            message: shell === null ? DISPATCH_EXISTING_MISSING : DISPATCH_EXISTING_BUSY,
          };
        }
        threadId = existingThreadId;
      } else {
        const free = allocateFreeThreadId();
        if (free === null) return { ok: false, message: DISPATCH_THREAD_ID_TAKEN };
        threadId = free;
      }
      const now = new Date().toISOString();
      const attemptId = randomUUID();
      const commandId = CommandId.make(randomUUID());
      const messageId = newMessageId();
      const preparedCard: FatiaoCard = {
        ...card,
        ...(input.intent === undefined ? {} : { intent: input.intent }),
        ...(input.adoptedPlan === undefined ? {} : { adoptedPlan: input.adoptedPlan }),
      };
      const prepared = prepareFatiaoDispatch({
        card: preparedCard,
        intent: preparedCard.intent ?? undefined,
        target: input.target,
        workspace: input.workspace,
        prompt,
        threadMode,
        threadId,
        messageId,
        commandId,
        attemptId,
        now,
        projectWorkspaceRoot: project.workspaceRoot,
        isGitRepo: input.isGitRepo,
        threadWorktreePath: input.existingThreadWorktreePath ?? null,
        threadBranch: input.existingThreadBranch ?? null,
        existingMessageCount: input.existingMessageCount,
      });
      if (!prepared.ok) return { ok: false, message: prepared.message };
      if (prepared.needsWorktreeApproval) {
        const approval = await ensureWorktreeLayoutApproved({
          environmentId: input.target.environmentId,
          projectId: input.target.projectId,
          projectTitle: input.target.projectTitle,
        });
        if (approval.status === "cancelled") {
          return { ok: false, message: WORKTREE_APPROVAL_CANCELLED };
        }
        if (approval.status === "blocked") {
          return { ok: false, message: approval.message };
        }
      }
      set((current) => ({ busy: { ...current.busy, [input.cardId]: true } }));
      const cardWithPending: FatiaoCard = {
        ...preparedCard,
        pendingDispatch: prepared.pending,
        target: input.target,
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const placeholder = await saveFatiaoCard({
        store: context.store,
        card: cardWithPending,
        expectedRevision: record.revision,
      });
      if (placeholder.status !== "saved") {
        const message = handleSaveFailure(input.cardId, cardWithPending, placeholder);
        set((current) => ({ busy: { ...current.busy, [input.cardId]: false } }));
        return { ok: false, stage: "placeholder", message };
      }
      const pendingRecord: FatiaoCardRecord = {
        card: cardWithPending,
        path: record.path,
        revision: placeholder.revision!,
      };
      putCardRecord(pendingRecord);
      const attemptWrite = await writeNewFatiaoAttempt({
        store: context.store,
        attempt: prepared.attempt,
        cardCreatedAt: card.createdAt,
      });
      if (attemptWrite.status !== "saved") {
        const rollbackCard: FatiaoCard = {
          ...card,
          updatedAt: new Date().toISOString(),
          version: nextCardVersion(cardWithPending),
        };
        const rollback = await saveFatiaoCard({
          store: context.store,
          card: rollbackCard,
          expectedRevision: placeholder.revision!,
        });
        if (rollback.status === "saved") {
          putCardRecord({
            card: rollbackCard,
            path: record.path,
            revision: rollback.revision!,
          });
        }
        set((current) => ({ busy: { ...current.busy, [input.cardId]: false } }));
        return {
          ok: false,
          stage: "attempt",
          message: attemptWrite.message ?? ATTEMPT_WRITE_BLOCKED_SEND,
        };
      }
      const sendResult = await sendPreparedAttempt({
        card: cardWithPending,
        cardRecord: pendingRecord,
        fileStore: context.store,
        pending: prepared.pending,
        attempt: prepared.attempt,
        startTurnInput: prepared.startTurnInput,
        attemptRevision: attemptWrite.revision!,
        explicitFailureCard: card,
      });
      set((current) => ({ busy: { ...current.busy, [input.cardId]: false } }));
      return sendResult;
    },

    acceptCard: async (input) => {
      const state = get();
      const record = state.cards[input.cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const card = record.card;
      const attempt = card.activeAttempt;
      if (attempt === null) return { ok: false, message: ACCEPT_RUN_MISSING_MESSAGE };
      if (card.pendingDispatch !== null || attempt.status === "unknown") {
        return { ok: false, message: ACCEPT_ACTIVE_MESSAGE };
      }
      if (card.decision !== null) return { ok: false, message: CARD_ACCEPTED };
      const binding = card.threadBinding;
      if (binding === null || binding.threadId !== attempt.threadId) {
        return { ok: false, message: ACCEPT_RUN_MISSING_MESSAGE };
      }
      const environment = readEnvironment(binding.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, message: OFFLINE };
      }
      if (!readEnvironmentScope(binding.environmentId, AuthOrchestrationReadScope)) {
        return { ok: false, message: NO_THREAD_READ_PERMISSION };
      }
      const projection = await readFatiaoThreadProjection(binding.environmentId, binding.threadId, [
        "runs",
        "runtimeRequests",
        "subagents",
        "plans",
        "messages",
      ]);
      if (projection.status === "error") {
        return { ok: false, message: projection.message };
      }
      if (projection.value.thread.projectId !== binding.projectId) {
        return { ok: false, message: THREAD_OWNER_MISMATCH_CHECK };
      }
      const runs = projection.value.runs;
      const boundRun = findRunForAttempt(runs, attempt);
      if (boundRun === undefined) {
        return { ok: false, message: ACCEPT_RUN_MISSING_MESSAGE };
      }
      if (boundRun.status !== "completed") {
        return { ok: false, message: ACCEPT_INCOMPLETE_MESSAGE };
      }
      const shellBlocked = (() => {
        const shell = fatiaoShellForCard(card);
        return shell !== null && shellNeedsUserOrBlocksCompletion(shell);
      })();
      if (
        activeRuns(runs).length > 0 ||
        projection.value.runtimeRequests.some((request) => request.status === "pending") ||
        projection.value.subagents.some((subagent) =>
          ["pending", "running", "waiting"].includes(subagent.status),
        ) ||
        projection.value.plans.some(
          (plan) => plan.kind === "proposed_plan" && plan.status === "active",
        ) ||
        shellBlocked
      ) {
        return { ok: false, message: ACCEPT_ACTIVE_MESSAGE };
      }
      const later = hasLaterRuns(runs, boundRun);
      if (later && input.allowLaterConversation !== true) {
        return {
          ok: false,
          needsConfirmation: true,
          laterRuns: runs.filter((run) => run.ordinal > boundRun.ordinal).length,
          message: ACCEPT_LATER_CONFIRM,
        };
      }
      const now = new Date().toISOString();
      const decision: FatiaoAcceptedDecision = {
        kind: "accepted",
        at: now,
        attemptId: attempt.id,
        round: attempt.round,
        threadId: attempt.threadId,
        runId: boundRun.id,
        scope: input.scope.trim(),
        delivery:
          findBoundAssistantText(projection.value.messages, attempt) ?? input.delivery.trim(),
        hadLaterConversation: later,
      };
      const nextCard: FatiaoCard = {
        ...card,
        decision,
        decisions: [...card.decisions, decision],
        activeAttempt: {
          ...attempt,
          runId: boundRun.id,
          needsReceiptBackfill: false,
          updatedAt: now,
        },
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const save = await (async () => {
        const currentState = get();
        const context = getReadyContextFromState(currentState);
        if (context === null) return null;
        return saveFatiaoCard({
          store: context.store,
          card: nextCard,
          expectedRevision: record.revision,
        });
      })();
      if (save === null) return { ok: false, message: storeNotReadyMessage(get()) };
      if (save.status === "saved") {
        putCardRecord({ card: nextCard, path: record.path, revision: save.revision! });
        set((current) => ({
          drafts: clearAcceptanceScopeInState(current, input.cardId),
        }));
        return { ok: true, decision };
      }
      return { ok: false, message: handleSaveFailure(input.cardId, nextCard, save) };
    },

    returnCard: async (input) => {
      const state = get();
      const context = getReadyContextFromState(state);
      if (context === null) return { ok: false, message: storeNotReadyMessage(state) };
      const record = state.cards[input.cardId];
      if (record === undefined) return { ok: false, message: CARD_MISSING_MESSAGE };
      const card = record.card;
      const note = input.note.trim();
      if (note.length === 0) return { ok: false, message: RETURN_NOTE_REQUIRED };
      const attempt = card.activeAttempt;
      if (attempt === null) return { ok: false, message: RETURN_RUN_MISSING_MESSAGE };
      if (attempt.status === "unknown" || attempt.status === "pending") {
        return { ok: false, message: UNKNOWN_DISPATCH_LOCK, outcomeUnknown: true };
      }
      const binding = card.threadBinding;
      if (binding === null || binding.threadId !== attempt.threadId) {
        return { ok: false, message: RETURN_RUN_MISSING_MESSAGE };
      }
      const environment = readEnvironment(binding.environmentId);
      if (environment === null || environment.connection.phase !== "connected") {
        return { ok: false, message: OFFLINE };
      }
      if (
        !readEnvironmentScope(binding.environmentId, AuthOrchestrationReadScope) ||
        !readEnvironmentScope(binding.environmentId, AuthOrchestrationOperateScope)
      ) {
        return { ok: false, message: NO_RETURN_PERMISSION };
      }
      if (!isResolvedTarget(card.target)) {
        return { ok: false, message: RETURN_NEEDS_TARGET_MESSAGE };
      }
      if (card.pendingDispatch !== null || card.decision !== null) {
        return { ok: false, message: RETURN_ACTIVE_MESSAGE };
      }
      const projection = await readFatiaoThreadProjection(binding.environmentId, binding.threadId, [
        "runs",
        "runtimeRequests",
        "subagents",
        "plans",
      ]);
      if (projection.status === "error") {
        return { ok: false, message: projection.message };
      }
      if (projection.value.thread.projectId !== binding.projectId) {
        return { ok: false, message: THREAD_OWNER_MISMATCH_CHECK };
      }
      const runs = projection.value.runs;
      const boundRun = findRunForAttempt(runs, attempt);
      if (boundRun === undefined) {
        return { ok: false, message: RETURN_RUN_MISSING_MESSAGE };
      }
      const shellBlocked = (() => {
        const shell = fatiaoShellForCard(card);
        return shell !== null && shellNeedsUserOrBlocksCompletion(shell);
      })();
      if (
        activeRuns(runs).length > 0 ||
        projection.value.runtimeRequests.some((request) => request.status === "pending") ||
        projection.value.subagents.some((subagent) =>
          ["pending", "running", "waiting"].includes(subagent.status),
        ) ||
        projection.value.plans.some(
          (plan) => plan.kind === "proposed_plan" && plan.status === "active",
        ) ||
        shellBlocked
      ) {
        return { ok: false, message: RETURN_ACTIVE_MESSAGE };
      }
      const later = hasLaterRuns(runs, boundRun);
      if (later && input.allowLaterConversation !== true) {
        return {
          ok: false,
          needsConfirmation: true,
          laterRuns: runs.filter((run) => run.ordinal > boundRun.ordinal).length,
          message: RETURN_LATER_CONFIRM,
        };
      }
      const now = new Date().toISOString();
      const attemptId = randomUUID();
      const commandId = CommandId.make(randomUUID());
      const messageId = newMessageId();
      const target = card.target;
      const prepared = prepareFatiaoDispatch({
        card,
        target,
        workspace: attempt.workspace ?? { mode: "local" },
        prompt: note,
        threadMode: "existing",
        threadId: binding.threadId,
        messageId,
        commandId,
        attemptId,
        now,
        projectWorkspaceRoot:
          readProjects().find(
            (candidate) =>
              candidate.environmentId === target.environmentId && candidate.id === target.projectId,
          )?.workspaceRoot ?? "",
        isGitRepo: undefined,
        existingMessageCount: runs.length,
      });
      if (!prepared.ok) return { ok: false, message: prepared.message };
      const returnedDecision: FatiaoDecision = {
        kind: "returned",
        at: now,
        attemptId: attempt.id,
        round: attempt.round,
        note,
      };
      const cardWithPending: FatiaoCard = {
        ...card,
        pendingDispatch: prepared.pending,
        decisions: [...card.decisions, returnedDecision],
        updatedAt: now,
        version: nextCardVersion(card),
      };
      const placeholder = await saveFatiaoCard({
        store: context.store,
        card: cardWithPending,
        expectedRevision: record.revision,
      });
      if (placeholder.status !== "saved") {
        return {
          ok: false,
          message: handleSaveFailure(input.cardId, cardWithPending, placeholder),
          stage: "placeholder",
        };
      }
      const pendingRecord: FatiaoCardRecord = {
        card: cardWithPending,
        path: record.path,
        revision: placeholder.revision!,
      };
      putCardRecord(pendingRecord);
      const attemptWrite = await writeNewFatiaoAttempt({
        store: context.store,
        attempt: prepared.attempt,
        cardCreatedAt: card.createdAt,
      });
      if (attemptWrite.status !== "saved") {
        const rollback: FatiaoCard = {
          ...card,
          updatedAt: new Date().toISOString(),
          version: nextCardVersion(cardWithPending),
        };
        const saved = await saveFatiaoCard({
          store: context.store,
          card: rollback,
          expectedRevision: placeholder.revision!,
        });
        if (saved.status === "saved") {
          putCardRecord({ card: rollback, path: record.path, revision: saved.revision! });
        }
        return {
          ok: false,
          stage: "attempt",
          message: attemptWrite.message ?? ATTEMPT_WRITE_BLOCKED_SEND,
        };
      }
      const sendResult = await sendPreparedAttempt({
        card: cardWithPending,
        cardRecord: pendingRecord,
        fileStore: context.store,
        pending: prepared.pending,
        attempt: prepared.attempt,
        startTurnInput: prepared.startTurnInput,
        attemptRevision: attemptWrite.revision!,
        onCardBeforeSend: cardWithPending,
        explicitFailureCard: card,
      });
      if (sendResult.ok) {
        set((current) => ({ drafts: clearDraftFieldInState(current, input.cardId, "returnNote") }));
        return {
          ok: true,
          threadId: sendResult.threadId ?? binding.threadId,
          runId: sendResult.runId ?? null,
        };
      }
      return {
        ok: false,
        message: sendResult.message ?? SEND_UNKNOWN_MESSAGE,
        outcomeUnknown: sendResult.outcomeUnknown,
        stage: sendResult.stage as FatiaoActionFailure["stage"],
      };
    },
  };
});

async function readFatiaoAttemptForUpdate(
  store: FatiaoFileStore,
  card: Pick<FatiaoCard, "id" | "createdAt">,
  attemptId: string,
): Promise<(FatiaoAttempt & { readonly revision: string }) | null> {
  const path = fatiaoAttemptPath(card.createdAt, card.id, attemptId);
  const read = await store.readFile(path, { allowMissing: true });
  if (read.status !== "ok" || read.truncated === true) return null;
  const attempt = parseFatiaoAttempt(read.contents ?? "");
  if (attempt === null) return null;
  return { ...attempt, revision: fileContentRevision(read.contents ?? "") };
}

function clearAcceptanceScopeInState(state: FatiaoStoreState, cardId: string) {
  const current = state.drafts[cardId];
  if (current === undefined || current.acceptanceScope === undefined) return state.drafts;
  const { acceptanceScope: _acceptanceScope, ...rest } = current;
  if (Object.values(rest).every((value) => value === undefined)) {
    const next = { ...state.drafts };
    delete next[cardId];
    return next;
  }
  return { ...state.drafts, [cardId]: rest };
}

export function fatiaoShellForCard(card: FatiaoCard) {
  const binding = card.pendingDispatch
    ? {
        environmentId: card.pendingDispatch.target.environmentId,
        threadId: card.pendingDispatch.threadId,
      }
    : card.activeAttempt
      ? {
          environmentId: card.activeAttempt.environmentId,
          threadId: card.activeAttempt.threadId,
        }
      : card.threadBinding
        ? {
            environmentId: card.threadBinding.environmentId,
            threadId: card.threadBinding.threadId,
          }
        : null;
  if (binding === null) return null;
  try {
    return appAtomRegistry.get(
      environmentThreadShells.quietThreadShellAtom(
        scopeThreadRef(binding.environmentId, binding.threadId),
      ),
    );
  } catch {
    return null;
  }
}
