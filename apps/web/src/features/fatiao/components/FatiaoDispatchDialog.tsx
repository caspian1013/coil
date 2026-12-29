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
  FatiaoAdoptedPlan,
  FatiaoCard,
  FatiaoIntent,
  FatiaoResolvedTarget,
  FatiaoWorkspacePlan,
} from "@t3tools/shared/fatiaoStorage";
import { useGT, useMessages, T, Var } from "gt-react";
import { ChevronDownIcon, FileTextIcon, PlayIcon, SearchIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "../../../components/ui/collapsible";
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
import { Switch } from "../../../components/ui/switch";
import { Textarea } from "../../../components/ui/textarea";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { useNewThreadHandler } from "../../../hooks/useHandleNewThread";
import { useWorktreeRepositoryChoices } from "../../../hooks/useWorktreeRepositoryChoices";
import { cn } from "../../../lib/utils";
import {
  getDefaultProviderInstanceModel,
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
  type ProviderInstanceEntry,
} from "../../../providerInstances";
import { useEnvironmentProviders, useEnvironments } from "../../../state/environments";
import { useProjects, useServerConfigs, useThreadShell } from "../../../state/entities";
import { useEnvironmentQuery } from "../../../state/query";
import { useEnvironmentScope } from "../../../state/session";
import { environmentThreadShells } from "../../../state/threads";
import { vcsEnvironment } from "../../../state/vcs";
import { textDirection } from "../../../textDirection";
import { useWorktreeBaseBranch } from "../../../worktreeRepositoryChoiceStore";
import { buildDefaultDispatchPrompt } from "../prompt";
import { coilAgentAssistCta, resolveCoilCompanion } from "../themes/copy";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { useCoilThemeStore } from "../themes/themeStore";
import { fatiaoProjectColorClass } from "../projectOptions";
import { useFatiaoStore, type FatiaoDispatchCardInput, type FatiaoDispatchResult } from "../store";

const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];

function projectTargetKey(environmentId: string, projectId: string): string {
  return JSON.stringify([environmentId, projectId]);
}

function parseProjectTargetKey(
  key: string,
): { readonly environmentId: EnvironmentId; readonly projectId: ProjectId } | null {
  try {
    const parsed: unknown = JSON.parse(key);
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") {
      return null;
    }
    return {
      environmentId: parsed[0] as EnvironmentId,
      projectId: parsed[1] as ProjectId,
    };
  } catch {
    return null;
  }
}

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

function runtimeModeSummary(mode: RuntimeMode, gt: ReturnType<typeof useGT>): string {
  switch (mode) {
    case "approval-required":
      return gt`每步需审批`;
    case "auto-accept-edits":
      return gt`自动接受编辑`;
    case "auto":
      return gt`自动`;
    case "full-access":
      return gt`完全访问`;
  }
}

export interface FatiaoDispatchDialogProps {
  readonly cardId: string;
  readonly initialIntent?: FatiaoIntent | undefined;
  readonly adoptedPlan?: FatiaoAdoptedPlan | null | undefined;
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
  const m = useMessages();
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;
  const { cardId, onClose, onFinished, card } = props;
  const adoptedPlan = props.adoptedPlan ?? card.adoptedPlan ?? null;
  const dataConfig = useFatiaoStore((state) => state.config);
  const savedPromptDraft = useFatiaoStore((state) => state.drafts[cardId]?.dispatchPrompt);
  const setDispatchPromptDraft = useFatiaoStore((state) => state.setDispatchPromptDraft);
  const clearDispatchPromptDraft = useFatiaoStore((state) => state.clearDispatchPromptDraft);
  const markPendingDraft = useFatiaoStore((state) => state.markPendingDraft);
  const saveCardEdits = useFatiaoStore((state) => state.saveCardEdits);
  const handleNewThread = useNewThreadHandler();
  const { environments: environmentList } = useEnvironments();
  const projects = useProjects();
  const serverConfigs = useServerConfigs();
  const providersByEnv = useEnvironmentProviders();

  const connectedEnvironmentIds = new Set(
    environmentList
      .filter((environment) => environment.connection.phase === "connected")
      .map((environment) => environment.environmentId),
  );
  const targetProjects = projects.filter(
    (project) =>
      project.archivedAt === null &&
      project.isScratch !== true &&
      connectedEnvironmentIds.has(project.environmentId) &&
      !(
        dataConfig !== null &&
        project.environmentId === dataConfig.environmentId &&
        project.id === dataConfig.projectId
      ),
  );
  const localConnected = environmentList.find(
    (environment) => environment.connection.phase === "connected",
  );
  const cardProject = card.project ?? null;
  const cardProjectTarget =
    cardProject === null
      ? undefined
      : targetProjects.find(
          (project) =>
            project.environmentId === cardProject.environmentId &&
            project.id === cardProject.projectId,
        );
  const bindingProjectTarget =
    card.threadBinding === null
      ? undefined
      : targetProjects.find(
          (project) =>
            project.environmentId === card.threadBinding!.environmentId &&
            project.id === card.threadBinding!.projectId,
        );
  const fallbackTargetProject =
    cardProjectTarget ??
    bindingProjectTarget ??
    targetProjects.find((project) => project.environmentId === localConnected?.environmentId) ??
    targetProjects[0] ??
    null;

  const [selectedTargetKey, setSelectedTargetKey] = useState<string | null>(
    fallbackTargetProject === null
      ? null
      : projectTargetKey(fallbackTargetProject.environmentId, fallbackTargetProject.id),
  );
  const [intent, setIntent] = useState<FatiaoIntent>(
    () => props.initialIntent ?? card.intent ?? "research",
  );
  const [modelOverride, setModelOverride] = useState<ModelSelection | null>(null);
  const [runtimeOverride, setRuntimeOverride] = useState<RuntimeMode | null>(null);
  const [workspaceModeOverride, setWorkspaceModeOverride] = useState<"local" | "worktree" | null>(
    null,
  );
  const [baseBranchOverride, setBaseBranchOverride] = useState<string | undefined>(undefined);
  const [startFromOriginOverride, setStartFromOriginOverride] = useState<boolean | null>(null);
  const [chosenRepoPaths, setChosenRepoPaths] = useState<ReadonlyArray<string> | undefined>(
    undefined,
  );
  const [threadMode, setThreadMode] = useState<"new" | "existing">("new");
  const [selectedSourceRefIds, setSelectedSourceRefIds] = useState<ReadonlyArray<string>>([]);
  const [promptDraft, setPromptDraft] = useState<string | null>(() => savedPromptDraft ?? null);
  const [acceptanceValue, setAcceptanceValue] = useState(() => card.acceptance);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedProject =
    targetProjects.find(
      (project) => projectTargetKey(project.environmentId, project.id) === selectedTargetKey,
    ) ?? null;
  const selectedEnvId = selectedProject?.environmentId ?? null;
  const selectedProjectId = selectedProject?.id ?? null;
  const selectedEnv =
    environmentList.find((environment) => environment.environmentId === selectedEnvId) ?? null;
  const envConnected = selectedEnv?.connection.phase === "connected";
  const canOperate = useEnvironmentScope(selectedEnvId, AuthOrchestrationOperateScope);
  const projectValid = selectedProject !== null && selectedEnvId !== null;
  const serverConfig = selectedEnvId === null ? undefined : serverConfigs.get(selectedEnvId);
  const settings = serverConfig?.settings ?? DEFAULT_SERVER_SETTINGS;
  const providers = selectedEnvId === null ? [] : (providersByEnv.get(selectedEnvId) ?? []);
  const projectSettings = resolveProjectSettings(
    settings,
    selectedProject?.id ?? null,
    selectedProject ?? undefined,
  );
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
  const bindingRef =
    binding === null ? null : scopeThreadRef(binding.environmentId, binding.threadId);
  const bindingShell = useThreadShell(bindingRef);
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

  const cardForPrompt = { ...card, acceptance: acceptanceValue };
  const effectivePrompt =
    promptDraft ??
    buildDefaultDispatchPrompt({
      card: cardForPrompt,
      intent,
      selectedSourceRefIds,
      adoptedPlan,
    });

  let invalidReason: string | null = null;
  if (targetProjects.length === 0) {
    invalidReason = gt`没有已连接的项目，请先在 T3 中连接机器和项目`;
  } else if (selectedProject === null || selectedEnvId === null || selectedEnv === null) {
    invalidReason = gt`请选择执行目标项目`;
  } else if (!envConnected) {
    invalidReason = gt`目标机器离线，请重新选择`;
  } else if (!canOperate) {
    invalidReason = gt`当前连接没有派发权限`;
  } else if (!projectValid) {
    invalidReason = gt`目标项目已不存在或已归档，请重新选择`;
  } else if (!modelValid) {
    invalidReason = gt`当前模型不可用，请重新选择模型`;
  } else if (existingWorkspacePlan === null && needsWorktreeBase) {
    invalidReason = gt`Git 项目必须选择有效基线分支`;
  } else if (existingWorkspacePlan === null && needsRepoChoice) {
    invalidReason = gt`项目仓库较多，请选择要带入独立工作区的仓库`;
  } else if (effectivePrompt.trim().length === 0) {
    invalidReason = gt`请填写发送内容`;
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

  const ownerTitle =
    cardProject === null
      ? gt`未分配`
      : (projects.find(
          (project) =>
            project.environmentId === cardProject.environmentId &&
            project.id === cardProject.projectId,
        )?.title ??
        cardProject.projectTitle ??
        String(cardProject.projectId));
  const targetDiffers =
    selectedProject !== null &&
    (cardProject === null ||
      cardProject.environmentId !== selectedProject.environmentId ||
      cardProject.projectId !== selectedProject.id);
  const modelSummary =
    modelOverride === null
      ? gt`继承项目默认`
      : `${selectedProviderEntry?.displayName ?? requestedModel?.instanceId ?? ""} / ${
          selectedModel?.shortName ?? selectedModel?.name ?? requestedModel?.model ?? ""
        }`;
  const runtimeSummary = runtimeModeSummary(runtimeMode, gt);
  const workspaceSummary =
    existingWorkspacePlan !== null
      ? existingWorkspacePlan.mode === "worktree"
        ? gt`继续原线程 Worktree`
        : gt`继续原线程当前目录`
      : effectiveWorkspaceMode === "worktree"
        ? gt`独立 Worktree`
        : gt`当前目录`;
  const threadSummary = effectiveThreadMode === "existing" ? gt`继续原线程` : gt`新建线程`;
  const hasAdvancedOverrides =
    modelOverride !== null ||
    runtimeOverride !== null ||
    workspaceModeOverride !== null ||
    baseBranchOverride !== undefined ||
    startFromOriginOverride !== null ||
    threadMode !== "new";

  const handleTargetChange = (value: string | null) => {
    if (value === null) return;
    const parsed = parseProjectTargetKey(value);
    if (parsed === null) return;
    setSelectedTargetKey(projectTargetKey(parsed.environmentId, parsed.projectId));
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
  const resetAdvanced = () => {
    setModelOverride(null);
    setRuntimeOverride(null);
    setWorkspaceModeOverride(null);
    setBaseBranchOverride(undefined);
    setStartFromOriginOverride(null);
    setChosenRepoPaths(undefined);
    setThreadMode("new");
  };

  const prefillDraft = () => {
    if (
      selectedEnvId === null ||
      selectedProject === null ||
      !projectValid ||
      effectivePrompt.trim().length === 0
    ) {
      setErrorMessage(gt`请先选择有效的机器、项目和发送内容`);
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    void handleNewThread(scopeProjectRef(selectedEnvId, selectedProject.id), {
      prompt: effectivePrompt,
      envMode: workspaceMode,
      branch: workspaceMode === "worktree" ? baseBranch.trim() || null : null,
      startFromOrigin: workspaceMode === "worktree" ? startFromOrigin : false,
    })
      .then((opened) => {
        if (opened === null) {
          setErrorMessage(gt`未能创建预填草稿`);
          setBusy(false);
          return;
        }
        return markPendingDraft(card.id, {
          environmentId: selectedEnvId,
          projectId: selectedProject.id,
          threadId: opened.threadId,
          draftId: opened.draftId,
          prompt: effectivePrompt,
          createdAt: new Date().toISOString(),
        }).then((saved) => {
          setBusy(false);
          if (!saved.ok) {
            setErrorMessage(saved.message ?? gt`未能创建预填草稿`);
            return;
          }
          onClose();
        });
      })
      .catch(() => {
        setBusy(false);
        setErrorMessage(gt`未能创建预填草稿`);
      });
  };

  const confirmDispatch = () => {
    if (invalidReason !== null || resolvedTarget === null) {
      setErrorMessage(invalidReason ?? gt`派发失败`);
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    const acceptanceChanged = acceptanceValue.trim() !== card.acceptance.trim();
    const saveAcceptance = acceptanceChanged
      ? saveCardEdits(
          card.id,
          { acceptance: acceptanceValue.trim() },
          { clearEditDraft: false },
        ).then((saved) => {
          if (!saved.ok) {
            setErrorMessage(saved.message ?? gt`保存失败`);
            return false;
          }
          return true;
        })
      : Promise.resolve(true);
    void saveAcceptance.then((canDispatch) => {
      if (!canDispatch) {
        setBusy(false);
        return;
      }
      const input: FatiaoDispatchCardInput = {
        cardId: card.id,
        target: resolvedTarget,
        workspace: dispatchWorkspacePlan,
        intent,
        ...(adoptedPlan === null ? {} : { adoptedPlan }),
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
      void useFatiaoStore
        .getState()
        .dispatchCard(input)
        .then((result) => {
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
          setErrorMessage(result.message ?? gt`派发失败`);
        });
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogPopup
        className="sm:w-[min(44rem,92vw)] sm:max-w-[44rem]"
        data-coil-theme={coilSettings.themeId}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              {coilActive ? (
                <CoilCompanionAvatar
                  character={coilCompanion.companionCharacter}
                  slot="idle"
                  size={28}
                />
              ) : (
                <PlayIcon aria-hidden className="size-4 text-primary" />
              )}
              {coilActive ? coilAgentAssistCta(coilSettings, m) : <T>准备派发</T>}
            </span>
          </DialogTitle>
          <DialogDescription dir={textDirection(card.title) ?? "auto"}>
            {card.title}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            {errorMessage !== null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : invalidReason !== null ? (
              <Alert variant="info" size="compact">
                <AlertDescription>{invalidReason}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">
                <T>这次想让 Agent 做什么</T>
              </span>
              <ToggleGroup
                aria-label={gt`任务意图`}
                value={[intent]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "research" || value === "plan" || value === "implement") {
                    setIntent(value);
                  }
                }}
              >
                <Toggle value="research">
                  <SearchIcon aria-hidden />
                  <T>先调研</T>
                </Toggle>
                <Toggle value="plan">
                  <FileTextIcon aria-hidden />
                  <T>出方案</T>
                </Toggle>
                <Toggle value="implement">
                  <PlayIcon aria-hidden />
                  <T>直接做</T>
                </Toggle>
              </ToggleGroup>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">
                <T>执行目标</T>
              </span>
              <Select value={selectedTargetKey ?? ""} onValueChange={handleTargetChange}>
                <SelectTrigger className="w-full" aria-label={gt`执行目标项目`}>
                  <SelectValue>
                    {selectedProject === null ? (
                      gt`选择已连接的项目`
                    ) : (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden
                          className={cn(
                            "inline-block size-2 shrink-0 rounded-full bg-current",
                            fatiaoProjectColorClass(selectedProject.title, selectedProject),
                          )}
                        />
                        <span className="truncate">{selectedProject.title}</span>
                        <span className="truncate text-2xs text-muted-foreground">
                          · {selectedEnv?.label ?? selectedProject.environmentId}
                        </span>
                      </span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {targetProjects.map((project) => {
                    const environment = environmentList.find(
                      (candidate) => candidate.environmentId === project.environmentId,
                    );
                    return (
                      <SelectItem
                        key={projectTargetKey(project.environmentId, project.id)}
                        value={projectTargetKey(project.environmentId, project.id)}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <span
                              aria-hidden
                              className={cn(
                                "inline-block size-2 shrink-0 rounded-full bg-current",
                                fatiaoProjectColorClass(project.title, project),
                              )}
                            />
                            <span className="truncate font-medium">{project.title}</span>
                          </span>
                          <span dir="ltr" className="truncate text-2xs text-muted-foreground">
                            {environment?.label ?? project.environmentId} · {project.workspaceRoot}
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectPopup>
              </Select>
              {targetProjects.length === 0 ? (
                <p className="text-2xs text-warning-foreground">
                  <T>没有已连接的项目，请先在 T3 中连接机器和项目。</T>
                </p>
              ) : null}
              {targetDiffers && selectedProject !== null ? (
                <p className="rounded-md bg-muted/40 px-2.5 py-1.5 text-2xs text-muted-foreground">
                  <T>
                    归属项目：<Var>{ownerTitle}</Var> · 本轮执行目标：
                    <Var>{selectedProject.title}</Var>
                  </T>
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
              <span>
                <T>
                  模型：<Var>{modelSummary}</Var>
                </T>
              </span>
              <span>
                <T>
                  权限：<Var>{runtimeSummary}</Var>
                </T>
              </span>
              <span>
                <T>
                  工作区：<Var>{workspaceSummary}</Var>
                </T>
              </span>
              <span>
                <T>
                  线程：<Var>{threadSummary}</Var>
                </T>
              </span>
            </div>

            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <ChevronDownIcon
                  aria-hidden
                  className={cn(
                    "size-3.5 shrink-0 transition-transform",
                    advancedOpen && "rotate-180",
                  )}
                />
                <T>高级设置</T>
                <span className="flex-1" />
                {hasAdvancedOverrides ? (
                  <span className="text-2xs font-normal text-primary">
                    <T>已自定义</T>
                  </span>
                ) : (
                  <span className="text-2xs font-normal text-muted-foreground">
                    <T>模型、权限、工作区、原线程</T>
                  </span>
                )}
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <div className="mt-2 flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/15 p-3">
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
                              (requestedModel === null
                                ? gt`无可用 Agent`
                                : requestedModel.instanceId)}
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
                  <p className="text-2xs text-muted-foreground">
                    <T>权限由 T3 运行时落实；这里的值会随任务保存并传给本轮线程。</T>
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {existingWorkspacePlan !== null ? (
                      <div className="grid gap-1.5 text-xs font-medium">
                        <span>
                          <T>工作区</T>
                        </span>
                        <span className="flex h-8 items-center rounded-md border border-border px-3 text-xs font-normal text-muted-foreground">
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
                              {workspaceMode === "worktree" ? (
                                <T>独立 Worktree</T>
                              ) : (
                                <T>当前目录</T>
                              )}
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
                      <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-card px-3 py-2 text-xs">
                        <span className="flex flex-col gap-0.5">
                          <span className="font-medium">
                            <T>继续原线程</T>
                          </span>
                          <span className="text-2xs text-muted-foreground">
                            {canContinueExisting ? (
                              <T>复用原线程继续本轮</T>
                            ) : (
                              <T>原线程不可用或仍在执行，本次将新建线程。</T>
                            )}
                          </span>
                        </span>
                        <Switch
                          checked={effectiveThreadMode === "existing"}
                          disabled={!canContinueExisting}
                          onCheckedChange={(checked) => setThreadMode(checked ? "existing" : "new")}
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-card px-3 py-2 text-xs">
                        <span className="flex flex-col gap-0.5">
                          <span className="font-medium">
                            <T>线程</T>
                          </span>
                          <span className="text-2xs text-muted-foreground">
                            <T>新建线程</T>
                          </span>
                        </span>
                      </div>
                    )}
                  </div>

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
                          该项目有 <Var>{activeSameProjectThreads}</Var> 条进行中的线程；独立
                          Worktree 可隔离写入。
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
                    <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-card p-3">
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
                          <T>
                            当前目录有未提交改动；独立 Worktree 从所选基线新建，不会带上这些改动。
                          </T>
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

                  {hasAdvancedOverrides ? (
                    <div>
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost-muted"
                        onClick={resetAdvanced}
                      >
                        <T>恢复继承默认</T>
                      </Button>
                    </div>
                  ) : null}
                </div>
              </CollapsiblePanel>
            </Collapsible>

            {card.sourceRefs.length > 0 ? (
              <div className="flex flex-col gap-1.5 rounded-lg border border-border/60 bg-muted/15 p-3">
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
                      <span
                        className="line-clamp-2 min-w-0 text-muted-foreground"
                        dir={
                          textDirection(ref.citation.comment?.trim() || ref.citation.text) ?? "auto"
                        }
                      >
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
                placeholder={gt`写下要发给 Agent 的完整内容`}
                aria-label={gt`实际发送内容`}
                onChange={(event) => {
                  setPromptDraft(event.target.value);
                  setDispatchPromptDraft(card.id, event.target.value);
                }}
              />
            </label>

            {intent === "implement" ? (
              <label className="grid gap-1.5 text-xs font-medium">
                <T>验收标准</T>
                <Textarea
                  rows={2}
                  value={acceptanceValue}
                  placeholder={gt`写清怎样算完成（可选）`}
                  aria-label={gt`验收标准`}
                  onChange={(event) => setAcceptanceValue(event.target.value)}
                />
              </label>
            ) : (
              <details className="rounded-lg border border-border/60 bg-card p-3 text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <T>验收标准（可选）</T>
                </summary>
                <div className="mt-2">
                  <Textarea
                    rows={2}
                    value={acceptanceValue}
                    placeholder={gt`写清怎样算完成（可选）`}
                    aria-label={gt`验收标准`}
                    onChange={(event) => setAcceptanceValue(event.target.value)}
                  />
                </div>
              </details>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <p className="min-w-0 flex-1 text-2xs text-muted-foreground">
            <T>确认派发前不会调用任何模型</T>
          </p>
          <Button type="button" variant="ghost-muted" disabled={busy} onClick={prefillDraft}>
            <T>预填草稿（待发送）</T>
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <T>取消</T>
          </Button>
          <Button
            type="button"
            disabled={busy || invalidReason !== null || resolvedTarget === null}
            onClick={confirmDispatch}
          >
            <T>确认派发</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
