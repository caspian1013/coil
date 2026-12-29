import type { FatiaoExportBundle, FatiaoImportPlan } from "@t3tools/shared/fatiaoStorage";
import { useGT, T, Var } from "gt-react";
import { DownloadIcon, FileJsonIcon, RotateCcwIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";

import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Spinner } from "../../../components/ui/spinner";
import { toastManager } from "../../../components/ui/toast";
import { stackedThreadToast } from "../../../components/ui/toastHelpers";
import { useClientSettings } from "../../../hooks/useSettings";
import { textDirection } from "../../../textDirection";
import { formatShortTimestamp } from "../../../timestampFormat";
import { useFatiaoStore, type FatiaoImportStrategy } from "../store";
import { CoilThemeSettingsSection } from "../themes/CoilThemeSettingsSection";
import { useCoilThemeStore } from "../themes/themeStore";
import { useLocalTodayIso } from "../useLocalToday";
import { FatiaoQuarantinedDataSection, FatiaoStorageSection } from "./FatiaoDataSetup";

interface ImportPreviewState {
  readonly raw: string;
  readonly fileName: string;
  readonly plan: FatiaoImportPlan;
  readonly bundle: FatiaoExportBundle;
}

function downloadBackup(json: string, fileName: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export interface FatiaoSettingsDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function FatiaoSettingsDialog(props: FatiaoSettingsDialogProps) {
  const gt = useGT();
  const todayIso = useLocalTodayIso();
  const coilThemeId = useCoilThemeStore((state) => state.settings.themeId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const cards = useFatiaoStore((state) => state.cards);
  const issues = useFatiaoStore((state) => state.issues);
  const metaIssue = useFatiaoStore((state) => state.metaIssue);
  const truncated = useFatiaoStore((state) => state.truncated);
  const exportFatiaoBundle = useFatiaoStore((state) => state.exportFatiaoBundle);
  const previewImportBundle = useFatiaoStore((state) => state.previewImportBundle);
  const importFatiaoBundle = useFatiaoStore((state) => state.importFatiaoBundle);
  const restoreDeletedCard = useFatiaoStore((state) => state.restoreDeletedCard);

  const [exportBusy, setExportBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewState | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const deletedCards = Object.values(cards)
    .map((record) => record.card)
    .filter((card) => card.deletedAt !== null)
    .sort((left, right) => (right.deletedAt ?? "").localeCompare(left.deletedAt ?? ""));
  const hasQuarantinedData = issues.length > 0 || metaIssue !== null || truncated;

  const handleExport = () => {
    if (exportBusy) return;
    setExportBusy(true);
    setNotice(null);
    void exportFatiaoBundle().then((result) => {
      setExportBusy(false);
      if (!result.ok) {
        setNotice(result.message);
        return;
      }
      downloadBackup(result.json, `coil-backup-${todayIso}.json`);
      const description = gt`包含 ${{ cards: result.cardCount }} 张卡片、${{ attempts: result.attemptCount }} 条执行记录`;
      setNotice(description);
      toastManager.add(
        stackedThreadToast({
          type: "success",
          title: gt`已导出备份`,
          description,
        }),
      );
    });
  };

  const handleFileSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    setImportError(null);
    setImportBusy(true);
    setImportPreview(null);
    void file
      .text()
      .then((raw) =>
        previewImportBundle(raw).then((result) => {
          setImportBusy(false);
          if (!result.ok) {
            setImportError(result.message);
            return;
          }
          setImportPreview({
            raw,
            fileName: file.name,
            plan: result.plan,
            bundle: result.bundle,
          });
        }),
      )
      .catch(() => {
        setImportBusy(false);
        setImportError(gt`无法读取备份文件`);
      });
  };

  const commitImport = (strategy: FatiaoImportStrategy) => {
    if (importPreview === null || importBusy) return;
    setImportBusy(true);
    setImportError(null);
    void importFatiaoBundle(importPreview.raw, strategy).then((result) => {
      setImportBusy(false);
      if (!result.ok) {
        setImportError(result.message);
        return;
      }
      setImportPreview(null);
      const description = gt`新增 ${{ cards: result.importedCards }} 张卡片、覆盖 ${{ overwritten: result.overwrittenCards }} 张、去重跳过 ${{ identical: result.identicalCards }} 张、跳过冲突 ${{ skipped: result.skippedConflicts }} 张`;
      setNotice(description);
      toastManager.add(
        stackedThreadToast({
          type: "success",
          title: gt`备份已导入`,
          description,
        }),
      );
    });
  };

  const handleRestore = (cardId: string) => {
    if (restoringId !== null) return;
    setRestoringId(cardId);
    setNotice(null);
    void restoreDeletedCard(cardId).then((result) => {
      setRestoringId(null);
      if (!result.ok) {
        setNotice(result.message ?? gt`恢复失败`);
        return;
      }
      setNotice(gt`已恢复事项`);
    });
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup
        className="sm:w-[min(44rem,92vw)] sm:max-w-[44rem]"
        data-coil-theme={coilThemeId}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <FileJsonIcon aria-hidden className="size-4 text-primary" />
              <T>存储与备份</T>
            </span>
          </DialogTitle>
          <DialogDescription>
            <T>管理 Coil 的保存位置、备份恢复与回收站。</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-5">
            <CoilThemeSettingsSection />

            <div className="h-px bg-border/60" />

            <FatiaoStorageSection />

            <div className="h-px bg-border/60" />

            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold">
                  <T>导出与导入备份</T>
                </h3>
                <p className="text-xs text-muted-foreground">
                  <T>备份包含事项、决定、轮次和来源引用，不包含凭据或完整聊天记录。</T>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exportBusy}
                  onClick={handleExport}
                >
                  {exportBusy ? <Spinner size="xs" /> : <DownloadIcon aria-hidden />}
                  <T>导出 JSON 备份</T>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {importBusy ? <Spinner size="xs" /> : <UploadIcon aria-hidden />}
                  <T>导入 / 恢复备份</T>
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  aria-label={gt`选择备份文件`}
                  onChange={handleFileSelected}
                />
              </div>

              {notice !== null ? (
                <Alert variant="info" size="compact">
                  <AlertDescription>{notice}</AlertDescription>
                </Alert>
              ) : null}
              {importError !== null ? (
                <Alert variant="error" size="compact">
                  <AlertDescription>{importError}</AlertDescription>
                </Alert>
              ) : null}

              {importPreview !== null ? (
                <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/20 p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <FileJsonIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 truncate font-medium" dir="ltr">
                      {importPreview.fileName}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    <T>
                      新增 <Var>{importPreview.plan.newCards.length}</Var> 张卡片 · 去重跳过{" "}
                      <Var>{importPreview.plan.identicalCardIds.length}</Var> 张 · 冲突{" "}
                      <Var>{importPreview.plan.conflicts.length}</Var> 张
                    </T>
                  </p>
                  {importPreview.plan.newAttempts.length > 0 ||
                  importPreview.plan.identicalAttemptIds.length > 0 ? (
                    <p className="text-2xs text-muted-foreground">
                      <T>
                        执行记录：新增 <Var>{importPreview.plan.newAttempts.length}</Var> 条 ·
                        去重跳过 <Var>{importPreview.plan.identicalAttemptIds.length}</Var> 条
                      </T>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {importPreview.plan.conflicts.length > 0 ? (
                      <>
                        <Button
                          type="button"
                          size="compact"
                          variant="outline"
                          disabled={importBusy}
                          onClick={() => commitImport("skip_conflicts")}
                        >
                          <T>跳过冲突并导入</T>
                        </Button>
                        <Button
                          type="button"
                          size="compact"
                          disabled={importBusy}
                          onClick={() => commitImport("overwrite_conflicts")}
                        >
                          <T>覆盖冲突并导入</T>
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="compact"
                        disabled={importBusy}
                        onClick={() => commitImport("skip_conflicts")}
                      >
                        <T>确认导入</T>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={importBusy}
                      onClick={() => setImportPreview(null)}
                    >
                      <T>取消</T>
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>

            {hasQuarantinedData ? (
              <>
                <div className="h-px bg-border/60" />
                <FatiaoQuarantinedDataSection />
              </>
            ) : null}

            <div className="h-px bg-border/60" />

            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Trash2Icon aria-hidden className="size-3.5 text-muted-foreground" />
                <h3 className="text-sm font-semibold">
                  <T>回收站（已删除事项）</T>
                </h3>
                {deletedCards.length > 0 ? (
                  <span className="text-2xs tabular-nums text-muted-foreground">
                    {deletedCards.length}
                  </span>
                ) : null}
              </div>
              {deletedCards.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  <T>回收站是空的。</T>
                </p>
              ) : (
                <div className="flex max-h-56 flex-col divide-y divide-border/50 overflow-y-auto rounded-xl border border-border/60 bg-card">
                  {deletedCards.map((card) => (
                    <div key={card.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                      <span
                        className="min-w-0 flex-1 truncate text-foreground"
                        dir={textDirection(card.title) ?? "auto"}
                      >
                        {card.title}
                      </span>
                      {card.deletedAt !== null ? (
                        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                          {formatShortTimestamp(card.deletedAt, timestampFormat)}
                        </span>
                      ) : null}
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost-muted"
                        disabled={restoringId === card.id}
                        onClick={() => handleRestore(card.id)}
                      >
                        {restoringId === card.id ? (
                          <Spinner size="xs" />
                        ) : (
                          <RotateCcwIcon aria-hidden />
                        )}
                        <T>恢复</T>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={props.onClose}>
            <T>关闭</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
