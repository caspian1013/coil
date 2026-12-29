import { useAtomValue } from "@effect/atom-react";
import type { FatiaoScanIssue } from "@t3tools/shared/fatiaoStorage";
import { useGT, T } from "gt-react";
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  DatabaseIcon,
  FolderOpenIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "../../../components/ui/collapsible";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Spinner } from "../../../components/ui/spinner";
import { toastManager } from "../../../components/ui/toast";
import { stackedThreadToast } from "../../../components/ui/toastHelpers";
import { cn } from "../../../lib/utils";
import { useEnvironment } from "../../../state/environments";
import { useProjects } from "../../../state/entities";
import { localEnvironmentIdAtom } from "../../../state/primaryEnvironment";
import { useFatiaoStore } from "../store";

const CARD_ISSUE_PATH = /^fatiao\/cards\/(\d{4}-\d{2})\/([^/]+)\.json$/;

function projectKey(environmentId: string, projectId: string): string {
  return JSON.stringify([environmentId, projectId]);
}

function issueTitle(reason: FatiaoScanIssue["reason"]) {
  switch (reason) {
    case "corrupt_json":
    case "invalid_card":
      return <T>卡片文件损坏或格式不兼容</T>;
    case "truncated":
      return <T>文件被截断</T>;
    case "read_failed":
      return <T>读取失败</T>;
    case "binary":
      return <T>二进制文件无法按卡片读取</T>;
    case "directory_truncated":
      return <T>目录列表被截断</T>;
    case "access_failed":
      return <T>目录访问失败</T>;
  }
}

export function FatiaoStorageSection() {
  const gt = useGT();
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const environment = useEnvironment(localEnvironmentId);
  const projects = useProjects();
  const config = useFatiaoStore((state) => state.config);
  const storageMode = useFatiaoStore((state) => state.storageMode);
  const configStatus = useFatiaoStore((state) => state.configStatus);
  const configError = useFatiaoStore((state) => state.configError);
  const pendingCaptures = useFatiaoStore((state) => state.pendingCaptures);
  const setConfig = useFatiaoStore((state) => state.setConfig);
  const refresh = useFatiaoStore((state) => state.refresh);
  const migrateFileDirToLocal = useFatiaoStore((state) => state.migrateFileDirToLocal);
  const savePendingCapture = useFatiaoStore((state) => state.savePendingCapture);
  const removePendingCapture = useFatiaoStore((state) => state.removePendingCapture);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  const localProjects = projects.filter(
    (project) =>
      project.environmentId === localEnvironmentId &&
      project.archivedAt === null &&
      project.isScratch !== true,
  );
  const configuredKey = config === null ? null : projectKey(config.environmentId, config.projectId);
  const selectedProject =
    localProjects.find(
      (project) => projectKey(project.environmentId, project.id) === (selectedKey ?? configuredKey),
    ) ??
    localProjects[0] ??
    null;
  const effectiveSelectedKey =
    selectedProject === null ? "" : projectKey(selectedProject.environmentId, selectedProject.id);
  const configuredProject =
    config === null
      ? null
      : (localProjects.find(
          (project) =>
            project.environmentId === config.environmentId && project.id === config.projectId,
        ) ?? null);
  const storageNeedsAttention =
    storageMode === "file_dir" &&
    (config === null ||
      configStatus === "error" ||
      configStatus === "need_reselect" ||
      configStatus === "no_permission" ||
      configStatus === "offline");
  const advancedOpen = showAdvanced || storageNeedsAttention;

  const applyConfig = () => {
    if (selectedProject === null || localEnvironmentId === null || busy) return;
    setBusy(true);
    setNotice(null);
    void setConfig({
      environmentId: localEnvironmentId,
      projectId: selectedProject.id,
      workspaceRoot: selectedProject.workspaceRoot,
    }).then(() => {
      setBusy(false);
      setShowAdvanced(false);
    });
  };

  const handleMigrate = () => {
    if (migrating || config === null) return;
    setMigrating(true);
    setMigrationNotice(null);
    void migrateFileDirToLocal().then((result) => {
      setMigrating(false);
      if (!result.ok) {
        setMigrationNotice(result.message);
        return;
      }
      const description = gt`已迁移 ${{ cards: result.cardCount }} 张卡片、${{ attempts: result.attemptCount }} 条执行记录`;
      setMigrationNotice(description);
      toastManager.add(
        stackedThreadToast({
          type: "success",
          title: gt`已迁移到本机存储`,
          description,
        }),
      );
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">
        <T>存储方式</T>
      </h3>

      {storageMode === "local" ? (
        <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/20 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <DatabaseIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="font-medium">
              <T>保存在此设备（本地自动存储，零配置）</T>
            </span>
            {configStatus === "validating" ? <Spinner size="xs" /> : null}
          </div>
          <p className="text-muted-foreground">
            <T>数据保存在当前浏览器的隔离存储中，仅在此设备可见。请定期导出备份。</T>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="compact"
              variant="ghost-muted"
              disabled={configStatus === "validating"}
              onClick={() => void refresh()}
            >
              <RefreshCwIcon aria-hidden />
              <T>立即刷新</T>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/20 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <FolderOpenIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="font-medium">
              <T>兼容文件目录</T>
            </span>
            {config !== null ? (
              <code dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground">
                {config.workspaceRoot}
              </code>
            ) : null}
            {configStatus === "validating" ? <Spinner size="xs" /> : null}
          </div>
          <p className="text-muted-foreground">
            <T>
              继续使用旧版数据目录。迁移会把卡片、决定与轮次安全复制到本机存储，并在核对后切换。
            </T>
          </p>
          {configError !== null ? (
            <Alert variant="warning" size="compact">
              <AlertDescription>{configError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="compact"
              disabled={migrating || config === null || configStatus === "validating"}
              onClick={handleMigrate}
            >
              {migrating ? <Spinner size="xs" /> : <DatabaseIcon aria-hidden />}
              <T>安全迁移到本机存储</T>
            </Button>
            <Button
              type="button"
              size="compact"
              variant="ghost-muted"
              disabled={configStatus === "validating"}
              onClick={() => void refresh()}
            >
              <RefreshCwIcon aria-hidden />
              <T>立即刷新</T>
            </Button>
          </div>
          {migrationNotice !== null ? (
            <p className="text-muted-foreground">{migrationNotice}</p>
          ) : null}
        </div>
      )}

      {migrationNotice !== null && storageMode === "local" ? (
        <p className="text-2xs text-muted-foreground">{migrationNotice}</p>
      ) : null}

      <Collapsible open={advancedOpen} onOpenChange={setShowAdvanced}>
        <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3.5 shrink-0 transition-transform", advancedOpen && "rotate-180")}
          />
          <T>高级：使用兼容文件目录</T>
          {configuredProject !== null ? (
            <span className="min-w-0 truncate text-2xs font-normal text-muted-foreground">
              · {configuredProject.title}
            </span>
          ) : null}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="mt-2 flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/15 p-3 text-xs">
            {configError !== null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>{configError}</AlertDescription>
              </Alert>
            ) : null}
            {localEnvironmentId === null || environment === null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>
                  <T>请先连接本机 T3 服务，再选择 Coil 数据目录。</T>
                </AlertDescription>
              </Alert>
            ) : localProjects.length === 0 ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>
                  <T>请先在 T3 中添加一个普通项目，再回来选择为 Coil 数据目录。</T>
                </AlertDescription>
              </Alert>
            ) : (
              <>
                <Select
                  value={effectiveSelectedKey}
                  onValueChange={(value) => {
                    if (value !== null) setSelectedKey(value);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={gt`选择数据项目`}>
                    <SelectValue>{selectedProject?.title ?? gt`选择项目`}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {localProjects.map((project) => (
                      <SelectItem
                        key={projectKey(project.environmentId, project.id)}
                        value={projectKey(project.environmentId, project.id)}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">{project.title}</span>
                          <span
                            dir="ltr"
                            className="truncate font-mono text-2xs text-muted-foreground"
                          >
                            {project.workspaceRoot}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {selectedProject !== null ? (
                  <p
                    className="break-all rounded-md bg-muted px-2 py-1.5 font-mono text-2xs text-muted-foreground"
                    dir="ltr"
                  >
                    {selectedProject.workspaceRoot}
                  </p>
                ) : null}
                <p className="text-muted-foreground">
                  <T>
                    选择一个本机已登记的项目作为 Coil
                    专用目录。卡片、备份和轮次记录只保存在这里；该目录会自动从派发目标中排除。
                  </T>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="compact"
                    disabled={
                      busy ||
                      selectedProject === null ||
                      configStatus === "validating" ||
                      environment.connection.phase !== "connected"
                    }
                    onClick={applyConfig}
                  >
                    {busy || configStatus === "validating" ? <Spinner size="xs" /> : null}
                    <T>设为 Coil 目录</T>
                  </Button>
                  {config !== null ? (
                    <span className="text-2xs text-muted-foreground">
                      <T>当前目录：</T>
                      <code dir="ltr">{config.workspaceRoot}</code>
                    </span>
                  ) : null}
                </div>
              </>
            )}
            {notice !== null ? (
              <Alert variant="info" size="compact">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        </CollapsiblePanel>
      </Collapsible>

      {pendingCaptures.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-xl border border-border/60 bg-card p-3">
          <h4 className="text-xs font-semibold">
            <T>待保存摘录</T>
          </h4>
          {pendingCaptures.map((ref) => (
            <div key={ref.id} className="flex flex-col gap-2 rounded-md bg-muted/40 p-2 text-xs">
              <p className="line-clamp-3" dir="auto">
                {ref.citation.text}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="compact"
                  disabled={configStatus !== "ready" || busy}
                  onClick={() => {
                    setBusy(true);
                    setNotice(null);
                    void savePendingCapture(ref).then((result) => {
                      setBusy(false);
                      if (!result.ok) {
                        setNotice(result.message ?? gt`保存摘录失败`);
                      }
                    });
                  }}
                >
                  <T>保存为卡片</T>
                </Button>
                <Button
                  type="button"
                  size="compact"
                  variant="ghost-muted"
                  disabled={busy}
                  onClick={() => removePendingCapture(ref.id)}
                >
                  <Trash2Icon aria-hidden />
                  <T>丢弃</T>
                </Button>
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </section>
  );
}

export function FatiaoQuarantinedDataSection() {
  const gt = useGT();
  const issues = useFatiaoStore((state) => state.issues);
  const metaIssue = useFatiaoStore((state) => state.metaIssue);
  const truncated = useFatiaoStore((state) => state.truncated);
  const restoreQuarantinedBackup = useFatiaoStore((state) => state.restoreQuarantinedBackup);
  const previewQuarantinedBackup = useFatiaoStore((state) => state.previewQuarantinedBackup);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [backupPreview, setBackupPreview] = useState<{
    readonly path: string;
    readonly preview: string;
  } | null>(null);

  if (issues.length === 0 && metaIssue === null && !truncated) return null;

  const handlePreviewBackup = (issue: FatiaoScanIssue) => {
    const match = CARD_ISSUE_PATH.exec(issue.path);
    if (match === null) {
      setNotice(gt`该问题文件不能自动恢复，请先在磁盘上修复或移走它。`);
      return;
    }
    setBusy(true);
    void previewQuarantinedBackup({ cardId: match[2]!, monthKey: match[1]! }).then((result) => {
      setBusy(false);
      if (!result.ok || result.preview === undefined) {
        setNotice(result.message ?? gt`恢复失败`);
        return;
      }
      setBackupPreview({ path: issue.path, preview: result.preview });
    });
  };

  const handleRestore = (issue: FatiaoScanIssue) => {
    const match = CARD_ISSUE_PATH.exec(issue.path);
    if (match === null) {
      setNotice(gt`该问题文件不能自动恢复，请先在磁盘上修复或移走它。`);
      return;
    }
    setBusy(true);
    void restoreQuarantinedBackup({ cardId: match[2]!, monthKey: match[1]! }).then((result) => {
      setBusy(false);
      if (result.ok) setBackupPreview(null);
      setNotice(result.ok ? gt`已从备份恢复卡片。` : (result.message ?? gt`恢复失败`));
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">
        <T>已隔离数据恢复</T>
      </h3>
      {notice !== null ? (
        <Alert variant="info" size="compact">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {truncated ? (
        <Alert variant="warning" size="compact">
          <AlertDescription>
            <T>目录列表被截断，部分卡片可能没有显示，请整理目录后刷新。</T>
          </AlertDescription>
        </Alert>
      ) : null}
      {metaIssue !== null ? (
        <Alert variant="error" size="compact">
          <AlertTitle>
            <T>数据目录标记损坏</T>
          </AlertTitle>
          <AlertDescription>
            <span className="block">{metaIssue.message}</span>
            {metaIssue.preview ? (
              <pre
                dir="ltr"
                className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-2xs"
              >
                {metaIssue.preview}
              </pre>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {issues.map((issue) => (
        <div
          key={`${issue.path}:${issue.reason}`}
          className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning-surface/40 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangleIcon aria-hidden className="size-3.5 shrink-0 text-warning-foreground" />
            <span className="font-semibold text-warning-foreground">
              {issueTitle(issue.reason)}
            </span>
            <code dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground">
              {issue.path}
            </code>
          </div>
          <p className="text-muted-foreground">{issue.message}</p>
          {issue.preview ? (
            <pre
              dir="ltr"
              className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-2xs"
            >
              {issue.preview}
            </pre>
          ) : null}
          {CARD_ISSUE_PATH.test(issue.path) &&
          (issue.reason === "corrupt_json" ||
            issue.reason === "invalid_card" ||
            issue.reason === "read_failed") ? (
            <div className="flex flex-col gap-2">
              {backupPreview?.path === issue.path ? (
                <div className="flex flex-col gap-1">
                  <span className="font-medium">
                    <T>备份预览（确认后才会恢复）</T>
                  </span>
                  <pre
                    dir="ltr"
                    className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-2xs"
                  >
                    {backupPreview.preview}
                  </pre>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {backupPreview?.path === issue.path ? (
                  <>
                    <Button
                      type="button"
                      size="compact"
                      disabled={busy}
                      onClick={() => handleRestore(issue)}
                    >
                      <T>确认从备份恢复</T>
                    </Button>
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={busy}
                      onClick={() => setBackupPreview(null)}
                    >
                      <T>取消</T>
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handlePreviewBackup(issue)}
                  >
                    <T>预览备份</T>
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}
