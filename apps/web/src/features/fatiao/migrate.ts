import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import {
  createFatiaoCard,
  fatiaoAttemptPath,
  fatiaoCardPath,
  listFatiaoAttempts,
  normalizeFatiaoCard,
  planFatiaoImport,
  scanFatiaoData,
  serializeFatiaoAttempt,
  serializeFatiaoCard,
  writeNewFatiaoAttempt,
  FATIAO_SCHEMA_VERSION,
  type FatiaoAttempt,
  type FatiaoExportBundle,
  type FatiaoFileStore,
} from "@t3tools/shared/fatiaoStorage";

const DATA_DIR_MISSING = "数据目录文件夹已不存在";
const WRONG_OWNER = "该文件夹属于其他 Coil 数据目录，请重新选择";
const MIGRATION_CONFLICTS = "本机存储已有同 ID 但内容不同的卡片，请先导出或清理本机数据后再迁移";
const MIGRATION_SOURCE_ISSUES = "源数据目录有无法读取的文件，请先处理后再迁移";
const MIGRATION_FAILED = "迁移到本机存储失败";
const MIGRATION_VERIFY_FAILED = "迁移校验未通过，已保留文件目录模式";

export type FatiaoMigrationResult =
  | { readonly ok: true; readonly cardCount: number; readonly attemptCount: number }
  | { readonly ok: false; readonly message: string };

export interface MigrateFatiaoStoreInput {
  readonly sourceStore: FatiaoFileStore;
  readonly sourceOwner: {
    readonly environmentId: EnvironmentId;
    readonly projectId: ProjectId;
    readonly workspaceRoot: string;
  } | null;
  readonly localStore: FatiaoFileStore;
}

export async function migrateFatiaoStore(
  input: MigrateFatiaoStoreInput,
): Promise<FatiaoMigrationResult> {
  try {
    const sourceScan = await scanFatiaoData({
      store: input.sourceStore,
      ...(input.sourceOwner === null ? {} : { expectedOwner: input.sourceOwner }),
    });
    if (sourceScan.directoryState === "missing_root") {
      return { ok: false, message: DATA_DIR_MISSING };
    }
    if (sourceScan.wrongOwner !== null) return { ok: false, message: WRONG_OWNER };
    if (sourceScan.accessError !== null) {
      return { ok: false, message: sourceScan.accessError.message };
    }
    if (sourceScan.issues.length > 0) {
      return { ok: false, message: MIGRATION_SOURCE_ISSUES };
    }

    const sourceAttempts: FatiaoAttempt[] = [];
    for (const record of sourceScan.cards) {
      const list = await listFatiaoAttempts({
        store: input.sourceStore,
        card: { id: record.card.id, createdAt: record.card.createdAt },
      });
      if (list.status !== "ok") return { ok: false, message: list.message };
      for (const attemptRecord of list.attempts) sourceAttempts.push(attemptRecord.attempt);
    }

    const bundle: FatiaoExportBundle = {
      kind: "fatiao-export",
      schemaVersion: FATIAO_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      cards: sourceScan.cards.map((record) => normalizeFatiaoCard(record.card)),
      attempts: sourceAttempts,
    };

    const localScan = await scanFatiaoData({ store: input.localStore });
    if (localScan.accessError !== null) {
      return { ok: false, message: localScan.accessError.message };
    }
    const localAttempts: FatiaoAttempt[] = [];
    for (const record of localScan.cards) {
      const list = await listFatiaoAttempts({
        store: input.localStore,
        card: { id: record.card.id, createdAt: record.card.createdAt },
      });
      if (list.status !== "ok") return { ok: false, message: list.message };
      for (const attemptRecord of list.attempts) localAttempts.push(attemptRecord.attempt);
    }

    const plan = planFatiaoImport(
      { cards: localScan.cards.map((record) => record.card), attempts: localAttempts },
      bundle,
    );
    if (plan.conflicts.length > 0) {
      return { ok: false, message: MIGRATION_CONFLICTS };
    }

    const cardCreatedAtById = new Map<string, string>();
    for (const card of bundle.cards) cardCreatedAtById.set(card.id, card.createdAt);
    for (const card of plan.newCards) {
      const saved = await createFatiaoCard({
        store: input.localStore,
        card: normalizeFatiaoCard(card),
      });
      if (saved.status !== "saved") {
        return { ok: false, message: saved.message ?? MIGRATION_FAILED };
      }
    }
    for (const attempt of plan.newAttempts) {
      const cardCreatedAt = cardCreatedAtById.get(attempt.cardId);
      if (cardCreatedAt === undefined) continue;
      const saved = await writeNewFatiaoAttempt({
        store: input.localStore,
        attempt,
        cardCreatedAt,
      });
      if (saved.status !== "saved" && saved.status !== "conflict") {
        return { ok: false, message: saved.message ?? MIGRATION_FAILED };
      }
    }

    const verifyScan = await scanFatiaoData({ store: input.localStore });
    if (verifyScan.accessError !== null) {
      return { ok: false, message: verifyScan.accessError.message };
    }
    if (verifyScan.cards.length !== localScan.cards.length + plan.newCards.length) {
      return { ok: false, message: MIGRATION_VERIFY_FAILED };
    }
    const verifyCards = new Set(verifyScan.cards.map((record) => record.card.id));
    for (const card of bundle.cards) {
      const expected = normalizeFatiaoCard(card);
      if (!verifyCards.has(expected.id)) {
        return { ok: false, message: MIGRATION_VERIFY_FAILED };
      }
      const expectedContents = serializeFatiaoCard(expected);
      const read = await input.localStore.readFile(
        fatiaoCardPath(expected.createdAt, expected.id),
        { allowMissing: true },
      );
      if (
        read.status !== "ok" ||
        read.contents !== expectedContents ||
        read.revision !== fileContentRevision(expectedContents)
      ) {
        return { ok: false, message: MIGRATION_VERIFY_FAILED };
      }
    }
    for (const attempt of bundle.attempts) {
      const cardCreatedAt = cardCreatedAtById.get(attempt.cardId);
      if (cardCreatedAt === undefined) {
        return { ok: false, message: MIGRATION_VERIFY_FAILED };
      }
      const expectedContents = serializeFatiaoAttempt(attempt);
      const read = await input.localStore.readFile(
        fatiaoAttemptPath(cardCreatedAt, attempt.cardId, attempt.id),
        { allowMissing: true },
      );
      if (
        read.status !== "ok" ||
        read.contents !== expectedContents ||
        read.revision !== fileContentRevision(expectedContents)
      ) {
        return { ok: false, message: MIGRATION_VERIFY_FAILED };
      }
    }
    return {
      ok: true,
      cardCount: bundle.cards.length,
      attemptCount: bundle.attempts.length,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : MIGRATION_FAILED,
    };
  }
}
