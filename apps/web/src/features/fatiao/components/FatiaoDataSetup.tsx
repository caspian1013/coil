import { useAtomValue } from "@effect/atom-react";
import { useGT, T } from "gt-react";
import { DatabaseIcon, FolderOpenIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Spinner } from "../../../components/ui/spinner";
import { useEnvironment } from "../../../state/environments";
import { useProjects } from "../../../state/entities";
import { localEnvironmentIdAtom } from "../../../state/primaryEnvironment";
import { useFatiaoStore } from "../store";
import type { FatiaoScanIssue } from "@t3tools/shared/fatiaoStorage";

const CARD_ISSUE_PATH = /^fatiao\/cards\/(\d{4}-\d{2})\/([^/]+)\.json$/;
const ISSUE_NOT_RESTORABLE = "该问题文件不能自动恢复，请先在磁盘上修复或移走它。";
const BACKUP_RESTORED = "已从备份恢复卡片。";
const BACKUP_RESTORE_FAILED = "恢复失败";

function projectKey(environmentId: string, projectId: string): string {
  return JSON.stringify([environmentId, projectId]);
}

function issueTitle(reason: FatiaoScanIssue["reason"]): React.ReactNode {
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

export function FatiaoDataSetup() {
  const gt = useGT();
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const environment = useEnvironment(localEnvironmentId);
  const projects = useProjects();
  const config = useFatiaoStore((state) => state.config);
  const configStatus = useFatiaoStore((state) => state.configStatus);
  const configError = useFatiaoStore((state) => state.configError);
  const directoryState = useFatiaoStore((state) => state.directoryState);
  const issues = useFatiaoStore((state) => state.issues);
  const metaIssue = useFatiaoStore((state) => state.metaIssue);
  const truncated = useFatiaoStore((state) => state.truncated);
  const pendingQuickInput = useFatiaoStore((state) => state.pendingQuickInput);
  const pendingCaptures = useFatiaoStore((state) => state.pendingCaptures);
  const setConfig = useFatiaoStore((state) => state.setConfig);
  const refresh = useFatiaoStore((state) => state.refresh);
  const savePendingCapture = useFatiaoStore((state) => state.savePendingCapture);
  const removePendingCapture = useFatiaoStore((state) => state.removePendingCapture);
  const restoreQuarantinedBackup = useFatiaoStore((state) => state.restoreQuarantinedBackup);
  const previewQuarantinedBackup = useFatiaoStore((state) => state.previewQuarantinedBackup);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupPreview, setBackupPreview] = useState<{
    readonly path: string;
    readonly preview: string;
  } | null>(null);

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
  const showForm =
    choosing ||
    config === null ||
    configStatus === "need_reselect" ||
    configStatus === "no_permission" ||
    configStatus === "offline" ||
    configStatus === "error";

  const applyConfig = async () => {
    if (selectedProject === null || localEnvironmentId === null) return;
    setBusy(true);
    setNotice(null);
    await setConfig({
      environmentId: localEnvironmentId,
      projectId: selectedProject.id,
      workspaceRoot: selectedProject.workspaceRoot,
    });
    setBusy(false);
    setChoosing(false);
  };

  const handleRestore = async (issue: FatiaoScanIssue) => {
    const match = CARD_ISSUE_PATH.exec(issue.path);
    if (match === null) {
      setNotice(ISSUE_NOT_RESTORABLE);
      return;
    }
    setBusy(true);
    const result = await restoreQuarantinedBackup({
      cardId: match[2]!,
      monthKey: match[1]!,
    });
    setBusy(false);
    if (result.ok) setBackupPreview(null);
    setNotice(result.ok ? BACKUP_RESTORED : (result.message ?? BACKUP_RESTORE_FAILED));
  };

  const handlePreviewBackup = async (issue: FatiaoScanIssue) => {
    const match = CARD_ISSUE_PATH.exec(issue.path);
    if (match === null) {
      setNotice(ISSUE_NOT_RESTORABLE);
      return;
    }
    setBusy(true);
    const result = await previewQuarantinedBackup({
      cardId: match[2]!,
      monthKey: match[1]!,
    });
    setBusy(false);
    if (!result.ok || result.preview === undefined) {
      setNotice(result.message ?? BACKUP_RESTORE_FAILED);
      return;
    }
    setBackupPreview({ path: issue.path, preview: result.preview });
  };

  const configuredProject =
    config === null
      ? null
      : (localProjects.find(
          (project) =>
            project.environmentId === config.environmentId && project.id === config.projectId,
        ) ?? null);

  return (
    <div className="flex flex-col gap-3">
      {config !== null && !showForm ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
          <DatabaseIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
          <span className="font-medium">
            <T>发条数据目录</T>
          </span>
          {configuredProject ? (
            <span className="font-medium">{configuredProject.title}</span>
          ) : null}
          <code dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground">
            {config.workspaceRoot}
          </code>
          {configStatus === "validating" ? <Spinner size="sm" /> : null}
          <Button
            type="button"
            size="compact"
            variant="ghost-muted"
            onClick={() => void refresh()}
            disabled={configStatus === "validating"}
          >
            <RefreshCwIcon aria-hidden />
            <T>刷新</T>
          </Button>
          <Button
            type="button"
            size="compact"
            variant="ghost-muted"
            onClick={() => setChoosing(true)}
          >
            <FolderOpenIcon aria-hidden />
            <T>更换数据目录</T>
          </Button>
        </div>
      ) : null}

      {showForm ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2">
            <DatabaseIcon aria-hidden className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">
              <T>选择发条数据目录</T>
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <T>
              选择一个本机已登记的项目作为发条专用目录。卡片、备份和轮次记录只保存在这里；该目录会自动从派发目标中排除。
            </T>
          </p>
          {configError !== null ? (
            <Alert variant="warning" size="compact">
              <AlertTitle>
                <T>需要重新选择数据目录</T>
              </AlertTitle>
              <AlertDescription>{configError}</AlertDescription>
            </Alert>
          ) : null}
          {localEnvironmentId === null || environment === null ? (
            <Alert variant="error" size="compact">
              <AlertTitle>
                <T>未找到本机环境</T>
              </AlertTitle>
              <AlertDescription>
                <T>请先连接本机 T3 服务，再选择发条数据目录。</T>
              </AlertDescription>
            </Alert>
          ) : localProjects.length === 0 ? (
            <Alert variant="warning" size="compact">
              <AlertTitle>
                <T>还没有可用的本机项目</T>
              </AlertTitle>
              <AlertDescription>
                <T>请先在 T3 中添加一个普通项目，再回来选择为发条数据目录。</T>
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
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void applyConfig()}
                  disabled={
                    busy ||
                    selectedProject === null ||
                    configStatus === "validating" ||
                    environment.connection.phase !== "connected"
                  }
                >
                  {busy || configStatus === "validating" ? <Spinner size="sm" /> : null}
                  <T>设为发条目录</T>
                </Button>
                {config !== null ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setChoosing(false)}
                    disabled={busy}
                  >
                    <T>取消</T>
                  </Button>
                ) : null}
              </div>
            </>
          )}
          {pendingQuickInput.length > 0 && configStatus !== "ready" ? (
            <Alert variant="info" size="compact">
              <AlertTitle>
                <T>已保留输入</T>
              </AlertTitle>
              <AlertDescription>{pendingQuickInput}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}

      {notice !== null ? (
        <Alert variant="info" size="compact">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      {configStatus === "ready" ? (
        <div className="flex flex-col gap-2">
          {directoryState === "uninitialized" || directoryState === "cards_missing" ? (
            <p className="text-xs text-muted-foreground">
              <T>数据目录已就绪；写入第一张卡片时会自动创建所需的文件夹。</T>
            </p>
          ) : directoryState === "empty" ? (
            <p className="text-xs text-muted-foreground">
              <T>数据目录已就绪，目前没有卡片。</T>
            </p>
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
          {issues.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-warning-foreground">
                <T>已隔离的数据问题</T>
              </h3>
              {issues.map((issue) => (
                <div
                  key={`${issue.path}:${issue.reason}`}
                  className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning-surface p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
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
                              onClick={() => void handleRestore(issue)}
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
                            onClick={() => void handlePreviewBackup(issue)}
                          >
                            <T>预览备份</T>
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {pendingCaptures.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <h3 className="text-xs font-semibold">
            <T>待保存摘录</T>
          </h3>
          {pendingCaptures.map((ref) => (
            <div key={ref.id} className="flex flex-col gap-2 rounded-md bg-muted/60 p-2 text-xs">
              <p className="line-clamp-3">{ref.citation.text}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="compact"
                  disabled={configStatus !== "ready" || busy}
                  onClick={() => {
                    setBusy(true);
                    void savePendingCapture(ref).then((result) => {
                      setBusy(false);
                      if (!result.ok) setNotice(result.message ?? null);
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
    </div>
  );
}
