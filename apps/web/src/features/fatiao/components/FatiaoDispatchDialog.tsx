import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { resolveWorktreeRepositorySelection } from "@t3tools/client-runtime/state/thread-repositories";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  DEFAULT_RUNTIME_MODE,
  type ProviderInteractionMode,
  type RuntimeMode,
} from "@t3tools/contracts/providerPolicy";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { backgroundWorkNeedsUserAction } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import type {
  FatiaoCard,
  FatiaoIntent,
  FatiaoResolvedTarget,
  FatiaoTarget,
  FatiaoWorkspacePlan,
} from "@t3tools/shared/fatiaoStorage";
import { useGT, T, Var } from "gt-react";
import { useState, type ReactNode } from "react";
import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Textarea } from "../../../components/ui/textarea";
import { useEnvironmentQuery } from "../../../state/query";
import { vcsEnvironment } from "../../../state/vcs";
import { useEnvironmentProviders, useEnvironments } from "../../../state/environments";
import { useProjects, useServerConfigs, useThreadShell } from "../../../state/entities";
import { useEnvironmentScope } from "../../../state/session";
import { environmentThreadShells } from "../../../state/threads";
import { useNewThreadHandler } from "../../../hooks/useHandleNewThread";
import { useWorktreeRepositoryChoices } from "../../../hooks/useWorktreeRepositoryChoices";
import { useWorktreeBaseBranch } from "../../../worktreeRepositoryChoiceStore";
import {
  getDefaultProviderInstanceModel,
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
  type ProviderInstanceEntry,
} from "../../../providerInstances";
import { useFatiaoStore } from "../store";
import { buildDefaultDispatchPrompt } from "../prompt";
import type { FatiaoDispatchCardInput, FatiaoDispatchResult } from "../store";

const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];

const PREFILL_FAILED = "未能创建预填草稿";
const DISPATCH_FAILED = "派发失败";
const INVALID_PREFILL_INPUT = "请先选择有效的机器、项目和发送内容";

function runtimeModeLabel(mode: RuntimeMode): ReactNode {
  switch (mode) {
    case "approval-required":
      return <T>每步需审批</T>;
    case "auto-accept-edits":
      return <T>自动接受编辑</T>;
    case "auto":
      return <T>自动</T>;
    case "full-access":
      return <T>完全访问</T>;
  }
}

function intentLabel(intent: FatiaoIntent): ReactNode {
  switch (intent) {
    case "research":
      return <T>先调研</T>;
    case "plan":
      return <T>做方案</T>;
    case "implement":
      return <T>直接实现</T>;
  }
}

function isResolvedTargetShape(target: FatiaoTarget | null): target is FatiaoResolvedTarget {
  return (
    target !== null &&
    target.modelSelection !== undefined &&
    target.runtimeMode !== undefined &&
    target.interactionMode !== undefined &&
    typeof target.projectTitle === "string"
  );
}

interface FatiaoDispatchDialogProps {
  readonly cardId: string;
  readonly onClose: () => void;
  readonly onFinished: (result: FatiaoDispatchResult) => void;
}

export function FatiaoDispatchDialog(props: FatiaoDispatchDialogProps) {
  const card = useFatiaoStore((state) => state.cards[props.cardId]?.card ?? null);
  if (card === null) return null;
  return <FatiaoDispatchDialogContent key={props.cardId} {...props} card={card} />;
}

function FatiaoDispatchDialogContent(
  props: FatiaoDispatchDialogProps & { readonly card: FatiaoCard },
) {
  const gt = useGT();
  const { cardId, onClose, onFinished } = props;
  const card = props.card;
  const dataConfig = useFatiaoStore((state) => state.config);
  const savedPromptDraft = useFatiaoStore((state) => state.drafts[cardId]?.dispatchPrompt);
  const setDispatchPromptDraft = useFatiaoStore((state) => state.setDispatchPromptDraft);
  const clearDispatchPromptDraft = useFatiaoStore((state) => state.clearDispatchPromptDraft);
  const markPendingDraft = useFatiaoStore((state) => state.markPendingDraft);
  const handleNewThread = useNewThreadHandler();
  const { environments: environmentList } = useEnvironments();
  const projects = useProjects();
  const serverConfigs = useServerConfigs();
  const providersByEnv = useEnvironmentProviders();

  const initialTarget =
    card.pendingDispatch?.target ?? (isResolvedTargetShape(card.target) ? card.target : null);
  const initialProjectTarget = card.target;
  const localConnected = environmentList.find((env) => env.connection.phase === "connected");
  const [selectedEnvId, setSelectedEnvId] = useState<EnvironmentId | null>(() => {
    if (initialTarget !== null) {
      return environmentList.some((env) => env.environmentId === initialTarget.environmentId)
        ? initialTarget.environmentId
        : null;
    }
    return localConnected?.environmentId ?? environmentList[0]?.environmentId ?? null;
  });
  const [selectedProjectId, setSelectedProjectId] = useState<ProjectId | null>(() => {
    if (initialTarget !== null) return initialTarget.projectId;
    if (initialProjectTarget !== null) return initialProjectTarget.projectId;
    return null;
  });
  const [intent, setIntent] = useState<FatiaoIntent>(() => card.intent);
  const [modelOverride, setModelOverride] = useState<ModelSelection | null>(
    () => initialTarget?.modelSelection ?? null,
  );
  const [runtimeOverride, setRuntimeOverride] = useState<RuntimeMode | null>(
    () => initialTarget?.runtimeMode ?? null,
  );
  const [workspaceModeOverride, setWorkspaceModeOverride] = useState<"local" | "worktree" | null>(
    null,
  );
  const [baseBranchOverride, setBaseBranchOverride] = useState<string | undefined>(undefined);
  const [startFromOriginOverride, setStartFromOriginOverride] = useState<boolean | null>(null);
  const [chosenRepoPaths, setChosenRepoPaths] = useState<ReadonlyArray<string> | undefined>(
    undefined,
  );
  const [threadMode, setThreadMode] = useState<"new" | "existing">(() =>
    card.threadBinding !== null ? "existing" : "new",
  );
  const [selectedSourceRefIds, setSelectedSourceRefIds] = useState<ReadonlyArray<string>>([]);
  const [promptDraft, setPromptDraft] = useState<string | null>(() => savedPromptDraft ?? null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedEnv = environmentList.find((env) => env.environmentId === selectedEnvId) ?? null;
  const envConnected = selectedEnv?.connection.phase === "connected";
  const canOperate = useEnvironmentScope(selectedEnvId, AuthOrchestrationOperateScope);
  const projectList = projects.filter(
    (project) =>
      project.environmentId === selectedEnvId &&
      project.archivedAt === null &&
      project.isScratch !== true &&
      !(
        dataConfig !== null &&
        project.environmentId === dataConfig.environmentId &&
        project.id === dataConfig.projectId
      ),
  );
  const selectedProject =
    projects.find(
      (project) => project.environmentId === selectedEnvId && project.id === selectedProjectId,
    ) ?? null;
  const projectIsDataDir =
    dataConfig !== null &&
    selectedProject !== null &&
    selectedProject.environmentId === dataConfig.environmentId &&
    selectedProject.id === dataConfig.projectId;
  const projectValid =
    selectedProject !== null &&
    selectedProject.archivedAt === null &&
    selectedProject.isScratch !== true &&
    !projectIsDataDir &&
    selectedProject.environmentId === selectedEnvId;

  const serverConfig = selectedEnvId === null ? undefined : serverConfigs.get(selectedEnvId);
  const settings = serverConfig?.settings ?? DEFAULT_SERVER_SETTINGS;
  const providers = selectedEnvId === null ? [] : (providersByEnv.get(selectedEnvId) ?? []);
  const projectSettings = selectedProject
    ? resolveProjectSettings(settings, selectedProject.id, selectedProject)
    : resolveProjectSettings(settings, null);
  const providerEntriesRaw = providerInstanceEntriesFor(
    providers,
    settings,
    selectedProject?.id ?? null,
  );
  const providerEntries = providerEntriesRaw.filter((entry) => entry.enabled && entry.isAvailable);
  const projectDefaultModel = selectedProject
    ? resolveProjectDefaultProviderModelSelection(providers, settings, selectedProject.id)
    : null;
  const requestedModel = modelOverride ?? projectDefaultModel;
  const selectedProviderEntry: ProviderInstanceEntry | undefined =
    requestedModel === null
      ? undefined
      : providerEntries.find((entry) => entry.instanceId === requestedModel.instanceId);
  const selectedModel =
    requestedModel === null || selectedProviderEntry === undefined
      ? undefined
      : selectedProviderEntry.models.find((model) => model.slug === requestedModel.model);
  const modelValid =
    requestedModel !== null && selectedProviderEntry !== undefined && selectedModel !== undefined;

  const supportedRuntimeModes: ReadonlyArray<RuntimeMode> =
    selectedProviderEntry?.snapshot.supportedRuntimeModes &&
    selectedProviderEntry.snapshot.supportedRuntimeModes.length > 0
      ? selectedProviderEntry.snapshot.supportedRuntimeModes
      : RUNTIME_MODES;
  const projectDefaultRuntime = projectSettings.settings.defaultRuntimeMode ?? DEFAULT_RUNTIME_MODE;
  const runtimeMode: RuntimeMode =
    runtimeOverride !== null && supportedRuntimeModes.includes(runtimeOverride)
      ? runtimeOverride
      : supportedRuntimeModes.includes(projectDefaultRuntime)
        ? projectDefaultRuntime
        : (supportedRuntimeModes[0] ?? DEFAULT_RUNTIME_MODE);
  const interactionMode: ProviderInteractionMode = "default";

  const gitStatusAtom =
    selectedEnvId !== null && selectedProject !== null
      ? vcsEnvironment.status({
          environmentId: selectedEnvId,
          input: { cwd: selectedProject.workspaceRoot },
        })
      : null;
  const gitQuery = useEnvironmentQuery(gitStatusAtom);
  const gitIsRepo = gitQuery.data?.isRepo;
  const worktreeChoices = useWorktreeRepositoryChoices(selectedProject);
  const rememberedBaseBranch = useWorktreeBaseBranch(selectedProject);
  const worktreeAvailable = gitIsRepo === true || worktreeChoices.tracksGitRepositories === true;
  const defaultWorkspaceMode = worktreeAvailable && intent === "implement" ? "worktree" : "local";
  const workspaceMode =
    workspaceModeOverride === "worktree" && !worktreeAvailable
      ? "local"
      : (workspaceModeOverride ?? defaultWorkspaceMode);
  const defaultBaseBranch =
    gitIsRepo === true ? rememberedBaseBranch || gitQuery.data?.refName || "" : "";
  const baseBranch = baseBranchOverride !== undefined ? baseBranchOverride : defaultBaseBranch;
  const startFromOrigin =
    startFromOriginOverride ?? projectSettings.settings.newWorktreesStartFromOrigin;
  const repoSelection = resolveWorktreeRepositorySelection({
    choices: worktreeChoices.choices,
    chosen: chosenRepoPaths,
  });
  const needsWorktreeBase =
    workspaceMode === "worktree" && gitIsRepo === true && baseBranch.trim().length === 0;
  const needsRepoChoice =
    workspaceMode === "worktree" && worktreeChoices.choices !== null && repoSelection.needsChoice;

  const binding = card.threadBinding;
  const bindingShell = useThreadShell(
    binding === null ? null : scopeThreadRef(binding.environmentId, binding.threadId),
  );
  const shells = useAtomValue(environmentThreadShells.quietThreadShellsAtom);
  const sameTargetThread =
    binding !== null &&
    binding.environmentId === selectedEnvId &&
    binding.projectId === selectedProjectId;
  const canContinueExisting =
    sameTargetThread &&
    bindingShell !== null &&
    bindingShell.deletedAt === null &&
    !isThreadWorking(bindingShell) &&
    !bindingShell.hasPendingApprovals &&
    !bindingShell.hasPendingUserInput &&
    bindingShell.pendingSubagentRequest == null &&
    (bindingShell.pendingGuestMessageCount ?? 0) === 0 &&
    !backgroundWorkNeedsUserAction(bindingShell.pendingBackgroundTasks) &&
    !bindingShell.hasActionableProposedPlan;
  const effectiveThreadMode = threadMode === "existing" && canContinueExisting ? "existing" : "new";
  const existingWorkspacePlan: FatiaoWorkspacePlan | null =
    effectiveThreadMode === "existing" && bindingShell !== null
      ? bindingShell.worktreePath !== null
        ? {
            mode: "worktree",
            worktreePath: bindingShell.worktreePath,
            branch: bindingShell.branch,
          }
        : { mode: "local", branch: bindingShell.branch }
      : null;
  const effectiveWorkspaceMode = existingWorkspacePlan?.mode ?? workspaceMode;

  const effectivePrompt =
    promptDraft ??
    buildDefaultDispatchPrompt({
      card,
      intent,
      selectedSourceRefIds,
    });

  let invalidReason: string | null = null;
  if (selectedEnvId === null || selectedEnv === null) {
    invalidReason = "请选择目标机器";
  } else if (!envConnected) {
    invalidReason = "目标机器离线，请重新选择";
  } else if (!canOperate) {
    invalidReason = "当前连接没有派发权限";
  } else if (selectedProject === null) {
    invalidReason = "请选择目标项目";
  } else if (projectIsDataDir) {
    invalidReason = "专用数据目录不能作为派发目标，请重新选择项目";
  } else if (!projectValid) {
    invalidReason = "目标项目已不存在或已归档，请重新选择";
  } else if (!modelValid) {
    invalidReason = "当前模型不可用，请重新选择模型";
  } else if (existingWorkspacePlan === null && needsWorktreeBase) {
    invalidReason = "Git 项目必须选择有效基线分支";
  } else if (existingWorkspacePlan === null && needsRepoChoice) {
    invalidReason = "项目仓库较多，请选择要带入独立工作区的仓库";
  } else if (effectivePrompt.trim().length === 0) {
    invalidReason = "请填写发送内容";
  }

  const resolvedTarget: FatiaoResolvedTarget | null =
    projectValid &&
    selectedEnvId !== null &&
    selectedProject !== null &&
    requestedModel !== null &&
    modelValid
      ? {
          environmentId: selectedEnvId,
          projectId: selectedProject.id,
          projectTitle: selectedProject.title,
          modelSelection: requestedModel,
          runtimeMode,
          interactionMode,
        }
      : null;

  const workspacePlan: FatiaoWorkspacePlan =
    workspaceMode === "worktree"
      ? {
          mode: "worktree",
          ...(gitIsRepo === true
            ? { baseBranch: baseBranch.trim() || null }
            : {
                baseBranch: null,
                plainProjectBaseBranch: baseBranch.trim() || null,
              }),
          startFromOrigin,
          ...(repoSelection.strategyRepositories !== undefined
            ? { worktreeRepositories: repoSelection.strategyRepositories }
            : {}),
        }
      : { mode: "local" };
  const dispatchWorkspacePlan = existingWorkspacePlan ?? workspacePlan;

  const activeSameProjectThreads =
    selectedEnvId === null || selectedProject === null
      ? 0
      : shells.filter(
          (shell) =>
            shell.environmentId === selectedEnvId &&
            shell.projectId === selectedProject.id &&
            isThreadWorking(shell),
        ).length;

  const originalEnvAvailable =
    initialTarget === null ||
    environmentList.some((env) => env.environmentId === initialTarget.environmentId);
  const originalProjectAvailable =
    initialTarget === null ||
    projects.some(
      (project) =>
        project.environmentId === initialTarget.environmentId &&
        project.id === initialTarget.projectId &&
        project.archivedAt === null &&
        project.isScratch !== true &&
        !(
          dataConfig !== null &&
          project.environmentId === dataConfig.environmentId &&
          project.id === dataConfig.projectId
        ),
    );
  const originalModelAvailable = initialTarget?.modelSelection === undefined || modelValid;
  const reselectNotice = !originalEnvAvailable
    ? "原目标机器已不存在，请重新选择机器和项目。"
    : initialTarget !== null &&
        environmentList.find((env) => env.environmentId === initialTarget.environmentId)?.connection
          .phase !== "connected"
      ? "原目标机器当前离线，卡片已保留，请重新选择机器。"
      : !originalProjectAvailable
        ? "原目标项目已失效，卡片已保留，请重新选择项目。"
        : !originalModelAvailable
          ? "原目标模型不可用，卡片已保留，请重新选择模型。"
          : null;

  const handleEnvChange = (value: string | null) => {
    if (value === null) return;
    setSelectedEnvId(value as EnvironmentId);
    setSelectedProjectId(null);
    setModelOverride(null);
    setRuntimeOverride(null);
    setWorkspaceModeOverride(null);
    setBaseBranchOverride(undefined);
    setStartFromOriginOverride(null);
    setChosenRepoPaths(undefined);
    setThreadMode("new");
    setErrorMessage(null);
  };
  const handleProjectChange = (value: string | null) => {
    if (value === null) return;
    setSelectedProjectId(value as ProjectId);
    setModelOverride(null);
    setRuntimeOverride(null);
    setWorkspaceModeOverride(null);
    setBaseBranchOverride(undefined);
    setStartFromOriginOverride(null);
    setChosenRepoPaths(undefined);
    setThreadMode("new");
    setErrorMessage(null);
  };
  const handleInstanceChange = (value: string | null) => {
    if (value === null) return;
    const entry = providerEntries.find((candidate) => candidate.instanceId === value);
    if (entry === undefined) return;
    const model = getDefaultProviderInstanceModel(providers, entry.instanceId);
    if (model === undefined) return;
    setModelOverride({ instanceId: entry.instanceId, model });
  };
  const handleModelChange = (value: string | null) => {
    if (value === null || selectedProviderEntry === undefined) return;
    setModelOverride({ instanceId: selectedProviderEntry.instanceId, model: value });
  };

  const prefillDraft = async () => {
    if (
      selectedEnvId === null ||
      selectedProject === null ||
      !projectValid ||
      effectivePrompt.trim().length === 0
    ) {
      setErrorMessage(INVALID_PREFILL_INPUT);
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const opened = await handleNewThread(scopeProjectRef(selectedEnvId, selectedProject.id), {
        prompt: effectivePrompt,
        envMode: workspaceMode,
        branch: workspaceMode === "worktree" ? baseBranch.trim() || null : null,
        startFromOrigin: workspaceMode === "worktree" ? startFromOrigin : false,
      });
      if (opened === null) {
        setErrorMessage(PREFILL_FAILED);
        setBusy(false);
        return;
      }
      const saved = await markPendingDraft(card.id, {
        environmentId: selectedEnvId,
        projectId: selectedProject.id,
        threadId: opened.threadId,
        draftId: opened.draftId,
        prompt: effectivePrompt,
        createdAt: new Date().toISOString(),
      });
      if (!saved.ok) {
        setErrorMessage(saved.message ?? PREFILL_FAILED);
        setBusy(false);
        return;
      }
      setBusy(false);
      onClose();
    } catch {
      setBusy(false);
      setErrorMessage(PREFILL_FAILED);
    }
  };

  const confirmDispatch = async () => {
    if (invalidReason !== null || resolvedTarget === null) {
      setErrorMessage(invalidReason ?? PREFILL_FAILED);
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    const input: FatiaoDispatchCardInput = {
      cardId: card.id,
      target: resolvedTarget,
      workspace: dispatchWorkspacePlan,
      intent,
      prompt: effectivePrompt.trim(),
      threadMode: effectiveThreadMode,
      isGitRepo: gitIsRepo,
      replaceActiveAttempt: card.activeAttempt !== null,
      ...(effectiveThreadMode === "existing" && binding !== null
        ? {
            existingThreadId: binding.threadId,
            existingThreadWorktreePath: bindingShell?.worktreePath ?? null,
            existingThreadBranch: bindingShell?.branch ?? null,
            existingMessageCount: Math.max(1, bindingShell?.itemCount ?? 1),
          }
        : {}),
    };
    const result = await useFatiaoStore.getState().dispatchCard(input);
    setBusy(false);
    if (
      result.ok ||
      result.outcomeUnknown === true ||
      result.stage === "card_update" ||
      result.stage === "attempt_update"
    ) {
      onClose();
      onFinished(result);
      return;
    }
    setErrorMessage(result.message ?? DISPATCH_FAILED);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogPopup className="sm:w-[min(46rem,92vw)] sm:max-w-[46rem]">
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <T>准备派发</T>
            </span>
          </DialogTitle>
          <DialogDescription>{card.title}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            {reselectNotice !== null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>{reselectNotice}</AlertDescription>
              </Alert>
            ) : null}
            {errorMessage !== null || invalidReason !== null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>{errorMessage ?? invalidReason}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-medium">
                <T>目标机器</T>
                <Select value={selectedEnvId ?? ""} onValueChange={handleEnvChange}>
                  <SelectTrigger className="w-full" aria-label={gt`目标机器`}>
                    <SelectValue>
                      {selectedEnv === null
                        ? gt`选择机器`
                        : `${selectedEnv.label}${selectedEnv.connection.phase === "connected" ? "" : gt`（离线）`}`}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {environmentList.map((env) => (
                      <SelectItem key={env.environmentId} value={env.environmentId}>
                        {env.label}
                        {env.connection.phase === "connected" ? null : (
                          <span className="text-xs text-warning-foreground">
                            <T>离线</T>
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">
                <T>目标项目</T>
                <Select value={selectedProjectId ?? ""} onValueChange={handleProjectChange}>
                  <SelectTrigger className="w-full" aria-label={gt`目标项目`}>
                    <SelectValue>{selectedProject?.title ?? gt`选择项目`}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {projectList.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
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
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1.5 text-xs font-medium">
                <T>Agent</T>
                <Select
                  value={selectedProviderEntry?.instanceId ?? ""}
                  onValueChange={handleInstanceChange}
                >
                  <SelectTrigger className="w-full" aria-label={gt`Agent`}>
                    <SelectValue>
                      {selectedProviderEntry?.displayName ??
                        (requestedModel === null ? gt`无可用 Agent` : requestedModel.instanceId)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {providerEntries.map((entry) => (
                      <SelectItem key={entry.instanceId} value={entry.instanceId}>
                        {entry.displayName}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">
                <T>模型</T>
                <Select
                  value={selectedModel?.slug ?? ""}
                  onValueChange={handleModelChange}
                  disabled={selectedProviderEntry === undefined}
                >
                  <SelectTrigger className="w-full" aria-label={gt`模型`}>
                    <SelectValue>
                      {selectedModel
                        ? (selectedModel.shortName ?? selectedModel.name)
                        : (requestedModel?.model ?? gt`选择模型`)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {selectedProviderEntry?.models.map((model) => (
                      <SelectItem key={model.slug} value={model.slug}>
                        {model.shortName ?? model.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">
                <T>权限</T>
                <Select
                  value={runtimeMode}
                  onValueChange={(value) => {
                    if (value !== null) setRuntimeOverride(value as RuntimeMode);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={gt`权限`}>
                    <SelectValue>{runtimeModeLabel(runtimeMode)}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {supportedRuntimeModes.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {runtimeModeLabel(mode)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </label>
            </div>
            <p className="-mt-2 text-2xs text-muted-foreground">
              <T>权限由 T3 运行时落实；这里的值会随任务保存并传给本轮线程。</T>
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1.5 text-xs font-medium">
                <T>任务类型</T>
                <Select
                  value={intent}
                  onValueChange={(value) => {
                    if (value !== null) setIntent(value as FatiaoIntent);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={gt`任务类型`}>
                    <SelectValue>{intentLabel(intent)}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    <SelectItem value="research">{intentLabel("research")}</SelectItem>
                    <SelectItem value="plan">{intentLabel("plan")}</SelectItem>
                    <SelectItem value="implement">{intentLabel("implement")}</SelectItem>
                  </SelectPopup>
                </Select>
              </label>
              {existingWorkspacePlan !== null ? (
                <div className="grid gap-1.5 text-xs font-medium">
                  <span>
                    <T>工作区</T>
                  </span>
                  <span className="flex h-9 items-center rounded-md border border-border px-3 text-xs font-normal text-muted-foreground">
                    {existingWorkspacePlan.mode === "worktree" ? (
                      <T>继续原线程 Worktree</T>
                    ) : (
                      <T>继续原线程当前目录</T>
                    )}
                  </span>
                </div>
              ) : (
                <label className="grid gap-1.5 text-xs font-medium">
                  <T>工作区</T>
                  <Select
                    value={workspaceMode}
                    onValueChange={(value) => {
                      if (value === "local" || value === "worktree") {
                        setWorkspaceModeOverride(value);
                      }
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label={gt`工作区`}>
                      <SelectValue>
                        {workspaceMode === "worktree" ? <T>独立 Worktree</T> : <T>当前目录</T>}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup alignItemWithTrigger={false}>
                      <SelectItem value="local">
                        <T>当前目录</T>
                      </SelectItem>
                      {worktreeAvailable ? (
                        <SelectItem value="worktree">
                          <T>独立 Worktree</T>
                        </SelectItem>
                      ) : null}
                    </SelectPopup>
                  </Select>
                </label>
              )}
              {sameTargetThread ? (
                <label className="grid gap-1.5 text-xs font-medium">
                  <T>线程</T>
                  <Select
                    value={effectiveThreadMode}
                    onValueChange={(value) => {
                      if (value === "new" || value === "existing") {
                        setThreadMode(value);
                      }
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label={gt`线程`}>
                      <SelectValue>
                        {effectiveThreadMode === "existing" ? <T>继续原线程</T> : <T>新建线程</T>}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup alignItemWithTrigger={false}>
                      <SelectItem value="new">
                        <T>新建线程</T>
                      </SelectItem>
                      {canContinueExisting ? (
                        <SelectItem value="existing">
                          <T>继续原线程</T>
                        </SelectItem>
                      ) : null}
                    </SelectPopup>
                  </Select>
                </label>
              ) : null}
            </div>

            {sameTargetThread && binding !== null && !canContinueExisting ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>
                  <T>
                    原线程正在执行、已删除、有待决请求或尚未同步快照；本次将新建线程，避免并发写入。
                  </T>
                </AlertDescription>
              </Alert>
            ) : null}
            {effectiveThreadMode === "existing" && bindingShell?.worktreePath ? (
              <p className="break-all text-2xs text-muted-foreground">
                <T>继续原线程的工作区：</T>
                <code dir="ltr">{bindingShell.worktreePath}</code>
              </p>
            ) : null}

            {activeSameProjectThreads > 0 ? (
              <p className="text-2xs text-warning-foreground">
                {effectiveWorkspaceMode === "worktree" ? (
                  <T>
                    该项目有 <Var>{activeSameProjectThreads}</Var> 条进行中的线程；独立 Worktree
                    可隔离写入。
                  </T>
                ) : (
                  <T>
                    该项目有 <Var>{activeSameProjectThreads}</Var>{" "}
                    条进行中的线程；同目录并行写入会相互影响。
                  </T>
                )}
              </p>
            ) : null}

            {existingWorkspacePlan === null && workspaceMode === "worktree" ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <label className="grid gap-1.5 text-xs font-medium">
                  <T>基线分支</T>
                  <Input
                    value={baseBranch}
                    onChange={(event) => setBaseBranchOverride(event.target.value)}
                    placeholder={
                      gitIsRepo === true
                        ? gt`例如 main（Git 项目必填）`
                        : gt`留空则每个仓库使用默认分支`
                    }
                  />
                </label>
                {gitQuery.data?.hasWorkingTreeChanges === true ? (
                  <p className="text-2xs text-warning-foreground">
                    <T>当前目录有未提交改动；独立 Worktree 从所选基线新建，不会带上这些改动。</T>
                  </p>
                ) : null}
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={startFromOrigin}
                    onCheckedChange={(checked) => setStartFromOriginOverride(checked)}
                  />
                  <T>从远端拉取所选基线（startFromOrigin）</T>
                </label>
                {worktreeChoices.choices !== null && worktreeChoices.choices.length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium">
                      <T>带入的仓库</T>
                    </span>
                    {worktreeChoices.choices.map((choice) => {
                      const checked = repoSelection.selected.includes(choice.repositoryPath);
                      return (
                        <label
                          key={choice.repositoryPath}
                          className="flex items-center gap-2 text-xs"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(nextChecked) => {
                              const next = nextChecked
                                ? [...repoSelection.selected, choice.repositoryPath]
                                : repoSelection.selected.filter(
                                    (path) => path !== choice.repositoryPath,
                                  );
                              setChosenRepoPaths(next);
                            }}
                          />
                          <span className="truncate">{choice.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : existingWorkspacePlan === null ? (
              <p className="text-2xs text-muted-foreground">
                {gitIsRepo === false && !worktreeChoices.tracksGitRepositories ? (
                  <T>普通文件夹，仅提供当前目录；同目录里的并行任务会共享工作区写入。</T>
                ) : gitQuery.data?.hasWorkingTreeChanges === true ? (
                  <T>直接使用当前目录；该目录有未提交改动，将随本轮一起可见。</T>
                ) : (
                  <T>直接使用当前目录；同目录里的并行任务会共享工作区写入。</T>
                )}
              </p>
            ) : null}

            {card.sourceRefs.length > 0 ? (
              <div className="flex flex-col gap-1.5 rounded-lg border border-border p-3">
                <span className="text-xs font-medium">
                  <T>引用摘录</T>
                </span>
                {card.sourceRefs.map((ref) => {
                  const checked = selectedSourceRefIds.includes(ref.id);
                  return (
                    <label key={ref.id} className="flex items-start gap-2 text-xs">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(nextChecked) => {
                          setSelectedSourceRefIds((current) =>
                            nextChecked
                              ? [...current, ref.id]
                              : current.filter((id) => id !== ref.id),
                          );
                        }}
                      />
                      <span className="line-clamp-2 min-w-0 text-muted-foreground">
                        {ref.citation.comment?.trim() || ref.citation.text}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : null}

            <label className="grid gap-1.5 text-xs font-medium">
              <span className="flex items-center justify-between gap-2">
                <T>实际发送内容</T>
                {promptDraft !== null ? (
                  <Button
                    type="button"
                    size="compact"
                    variant="ghost-muted"
                    onClick={() => {
                      setPromptDraft(null);
                      clearDispatchPromptDraft(card.id);
                    }}
                  >
                    <T>恢复默认内容</T>
                  </Button>
                ) : null}
              </span>
              <Textarea
                rows={8}
                value={effectivePrompt}
                onChange={(event) => {
                  setPromptDraft(event.target.value);
                  setDispatchPromptDraft(card.id, event.target.value);
                }}
                placeholder={gt`写下要发给 Agent 的完整内容`}
              />
            </label>

            <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3 text-xs">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                <span>
                  <T>目标</T>：{selectedEnv?.label ?? gt`未选择`} ·{" "}
                  {selectedProject?.title ?? gt`未选择`} ·{" "}
                  {selectedProviderEntry?.displayName ?? gt`未选择`} /{" "}
                  {selectedModel?.shortName ??
                    selectedModel?.name ??
                    requestedModel?.model ??
                    gt`未选择`}
                </span>
                <span>
                  <T>权限</T>：{runtimeModeLabel(runtimeMode)}
                </span>
                <span>
                  <T>工作区</T>：
                  {existingWorkspacePlan !== null ? (
                    <>
                      {existingWorkspacePlan.mode === "worktree" ? (
                        <T>继续原线程 Worktree</T>
                      ) : (
                        <T>继续原线程当前目录</T>
                      )}
                      {existingWorkspacePlan.branch ? ` · ${existingWorkspacePlan.branch}` : ""}
                      {existingWorkspacePlan.worktreePath
                        ? ` · ${existingWorkspacePlan.worktreePath}`
                        : ""}
                    </>
                  ) : effectiveWorkspaceMode === "worktree" ? (
                    <>
                      <T>独立 Worktree</T>
                      {baseBranch.trim() ? ` · ${baseBranch.trim()}` : ""}
                      {startFromOrigin ? " · " : ""}
                      {startFromOrigin ? <T>从远端拉取</T> : null}
                    </>
                  ) : (
                    <T>当前目录</T>
                  )}
                </span>
                <span>
                  <T>线程</T>：
                  {effectiveThreadMode === "existing" ? (
                    <>
                      <T>继续原线程</T> {binding?.threadId}
                    </>
                  ) : (
                    <T>新建线程</T>
                  )}
                </span>
              </div>
              <pre
                dir="auto"
                className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-card p-2 font-sans text-xs text-foreground"
              >
                {effectivePrompt}
              </pre>
              <p className="text-2xs text-muted-foreground">
                <T>预填草稿会新建或复用空草稿，不会覆盖已有内容的原草稿；真实发送后再核对关联。</T>
              </p>
            </div>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void prefillDraft()}
          >
            <T>预填 T3 草稿（待发送）</T>
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <T>取消</T>
          </Button>
          <Button
            type="button"
            disabled={busy || invalidReason !== null || resolvedTarget === null}
            onClick={() => void confirmDispatch()}
          >
            <T>确认派发</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
