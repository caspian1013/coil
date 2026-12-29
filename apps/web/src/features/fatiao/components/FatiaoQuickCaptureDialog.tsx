import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { useGT, useMessages, T } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  CornerDownLeftIcon,
  FileTextIcon,
  LockIcon,
  PlusIcon,
  SunIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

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
import { Input } from "../../../components/ui/input";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { Textarea } from "../../../components/ui/textarea";
import { toastManager } from "../../../components/ui/toast";
import { stackedThreadToast } from "../../../components/ui/toastHelpers";
import { useThreadRouteRef } from "../../../hooks/useThreadRouteTarget";
import { useProjects, useThreadShell } from "../../../state/entities";
import { textDirection } from "../../../textDirection";
import {
  FATIAO_UNASSIGNED_PROJECT_KEY,
  buildFatiaoProjectOptions,
  fatiaoTargetKey,
  type FatiaoProjectOption,
} from "../projectOptions";
import {
  closeFatiaoQuickCapture,
  openFatiaoQuickCapture,
  useFatiaoQuickCaptureStore,
} from "../quickCaptureStore";
import { useFatiaoStore } from "../store";
import { coilQuickPlaceholder, resolveCoilCompanion } from "../themes/copy";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { useCoilThemeStore } from "../themes/themeStore";
import { useLocalTodayIso } from "../useLocalToday";

const OPEN_OVERLAY_SELECTOR =
  '[data-slot="dialog-popup"], [data-slot="sheet-popup"], [data-slot="menu-popup"], [data-slot="select-popup"]';

function hasOpenOverlay(): boolean {
  return document.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

function useFatiaoQuickCaptureShortcut(): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the global quick capture shortcut while the bridge is mounted
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "j") return;
      if (useFatiaoQuickCaptureStore.getState().open || hasOpenOverlay()) return;
      event.preventDefault();
      openFatiaoQuickCapture();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}

function ProjectDot({ colorClassName }: { readonly colorClassName: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2 shrink-0 rounded-full bg-current ${colorClassName}`}
    />
  );
}

function findThreadProject(
  projects: ReadonlyArray<EnvironmentProject>,
  threadShell: EnvironmentThreadShell | null,
): EnvironmentProject | null {
  if (threadShell === null) return null;
  return (
    projects.find(
      (project) =>
        project.environmentId === threadShell.environmentId && project.id === threadShell.projectId,
    ) ?? null
  );
}

export function FatiaoQuickCaptureDialog() {
  const open = useFatiaoQuickCaptureStore((state) => state.open);
  useFatiaoQuickCaptureShortcut();
  if (!open) return null;
  return <FatiaoQuickCaptureDialogContent />;
}

function FatiaoQuickCaptureDialogContent() {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const formId = useId();
  const todayIso = useLocalTodayIso();
  const projects = useProjects();
  const threadRef = useThreadRouteRef();
  const threadShell = useThreadShell(threadRef);
  const config = useFatiaoStore((state) => state.config);
  const captureQuickIdea = useFatiaoStore((state) => state.captureQuickIdea);
  const setPendingQuickInput = useFatiaoStore((state) => state.setPendingQuickInput);
  const saveCardEdits = useFatiaoStore((state) => state.saveCardEdits);
  const setCardManualOnly = useFatiaoStore((state) => state.setCardManualOnly);
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const triggerCoilBubble = useCoilThemeStore((state) => state.triggerBubble);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;

  const projectOptions = buildFatiaoProjectOptions({
    projects,
    config,
    includeUnassigned: true,
  });
  const threadProject = findThreadProject(projects, threadShell);
  const autoProjectKey =
    threadProject === null
      ? FATIAO_UNASSIGNED_PROJECT_KEY
      : fatiaoTargetKey({
          environmentId: threadProject.environmentId,
          projectId: threadProject.id,
        });
  const [manualProjectKey, setManualProjectKey] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [today, setToday] = useState(false);
  const [manualOnly, setManualOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const coilAvatarSlot = title.trim().length > 0 ? "listen" : "idle";
  const coilPlaceholder = coilActive ? coilQuickPlaceholder(coilSettings, m) : gt`随手记一件事…`;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses the quick capture title when the dialog opens
  useEffect(() => {
    titleInputRef.current?.focus();
  }, []);

  const selectedProjectKey =
    manualProjectKey ??
    (projectOptions.some((option) => option.key === autoProjectKey)
      ? autoProjectKey
      : FATIAO_UNASSIGNED_PROJECT_KEY);
  const selectedProject =
    projectOptions.find((option) => option.key === selectedProjectKey) ??
    projectOptions.find((option) => option.isUnassigned) ??
    projectOptions[0];
  const selectedLabel = selectedProject?.label ?? "";
  const unassignedOption = projectOptions.find((option) => option.isUnassigned) ?? null;
  const assignedOptions = projectOptions.filter((option) => !option.isUnassigned);

  const submit = () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0 || busy || selectedProject === undefined) return;
    setBusy(true);
    setError(null);
    void captureQuickIdea({
      text: trimmedTitle,
      project: selectedProject.ref,
      plannedDate: today ? todayIso : null,
    }).then((result) => {
      const createdId = result.createdIds[0];
      if (!result.ok || createdId === undefined) {
        setBusy(false);
        setPendingQuickInput(trimmedTitle);
        setError(result.message ?? gt`还没有记下`);
        return;
      }
      const failures: string[] = [];
      const afterCreate = async () => {
        if (note.trim().length > 0) {
          const bodyResult = await saveCardEdits(
            createdId,
            { body: note.trim() },
            { clearEditDraft: true },
          );
          if (!bodyResult.ok) failures.push(bodyResult.message ?? gt`补充说明未能保存`);
        }
        if (manualOnly) {
          const manualResult = await setCardManualOnly(createdId, true);
          if (!manualResult.ok) {
            failures.push(manualResult.message ?? gt`仅自己处理设置未能保存`);
          }
        }
        if (coilActive) triggerCoilBubble("noted");
        setBusy(false);
        closeFatiaoQuickCapture();
        let toastId: ReturnType<typeof toastManager.add> | undefined;
        toastId = toastManager.add(
          stackedThreadToast({
            type: failures.length > 0 ? "warning" : "success",
            title: gt`已记下`,
            description:
              failures.length > 0
                ? gt`部分设置未保存：${{ error: failures[0] ?? "" }}`
                : trimmedTitle,
            timeout: 8_000,
            actionProps: {
              children: gt`去 Coil 查看`,
              onClick: () => {
                void navigate({ to: "/spring", search: { view: "tasks" } });
                if (toastId !== undefined) toastManager.close(toastId);
              },
            },
          }),
        );
      };
      void afterCreate();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) closeFatiaoQuickCapture();
      }}
    >
      <DialogPopup
        className="sm:w-[min(34rem,92vw)] sm:max-w-lg"
        data-coil-theme={coilSettings.themeId}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="flex w-full items-center gap-2 pe-8">
              <PlusIcon aria-hidden className="size-4 text-primary" />
              <T>随手记一条</T>
              {coilActive ? (
                <>
                  <span className="flex-1" />
                  <CoilCompanionAvatar
                    character={coilCompanion.companionCharacter}
                    slot={coilAvatarSlot}
                    size={36}
                    label={gt`戳一下搭档`}
                    onClick={() => triggerCoilBubble("poke")}
                  />
                </>
              ) : null}
            </span>
          </DialogTitle>
          <DialogDescription>
            <T>不用离开当前对话，先记下来稍后整理。</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <form
            id={formId}
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Input
              ref={titleInputRef}
              autoFocus
              size="lg"
              value={title}
              maxLength={180}
              placeholder={coilPlaceholder}
              aria-label={coilActive ? coilPlaceholder : gt`随手记一件事`}
              autoComplete="off"
              onChange={(event) => {
                setTitle(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && event.shiftKey) {
                  event.preventDefault();
                  setNoteOpen(true);
                  return;
                }
                if (
                  event.key === "Enter" &&
                  (event.nativeEvent.isComposing || event.keyCode === 229)
                ) {
                  event.preventDefault();
                }
              }}
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="compact"
                variant="ghost-muted"
                aria-expanded={noteOpen}
                onClick={() => setNoteOpen((open) => !open)}
              >
                <FileTextIcon aria-hidden />
                {noteOpen ? <T>收起补充说明</T> : <T>添加补充说明</T>}
              </Button>
              <span className="hidden text-2xs text-muted-foreground sm:inline">
                <T>Shift+Enter 展开说明</T>
              </span>
            </div>
            {noteOpen ? (
              <Textarea
                size="sm"
                rows={3}
                autoFocus
                value={note}
                placeholder={gt`添加补充说明…`}
                aria-label={gt`补充说明`}
                onChange={(event) => setNote(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey) &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
            ) : null}
            {error !== null ? (
              <Alert variant="warning" size="compact">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </form>
        </DialogPanel>
        <DialogFooter>
          <div className="flex w-full flex-wrap items-center gap-1.5">
            <Menu>
              <MenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={gt`归属项目`}
                    className="inline-flex h-7 max-w-44 items-center gap-1.5 rounded-full border border-border/60 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  />
                }
              >
                {selectedProject === undefined ? (
                  <T>未分配</T>
                ) : selectedProject.isUnassigned ? (
                  <>
                    <ProjectDot colorClassName={selectedProject.colorClassName} />
                    <span>
                      <T>未分配</T>
                    </span>
                  </>
                ) : (
                  <>
                    <ProjectDot colorClassName={selectedProject.colorClassName} />
                    <span className="truncate" dir={textDirection(selectedLabel) ?? "auto"}>
                      {selectedLabel}
                    </span>
                  </>
                )}
                <ChevronDownIcon aria-hidden className="size-3 shrink-0 opacity-60" />
              </MenuTrigger>
              <MenuPopup align="start" side="top" width="content">
                {unassignedOption !== null ? (
                  <MenuItem
                    onClick={() => {
                      setManualProjectKey(unassignedOption.key);
                    }}
                  >
                    <ProjectDot colorClassName={unassignedOption.colorClassName} />
                    <MenuItemLabel>
                      <T>未分配</T>
                    </MenuItemLabel>
                    {selectedProject?.key === unassignedOption.key ? (
                      <CheckIcon aria-hidden className="ms-auto size-3.5" />
                    ) : null}
                  </MenuItem>
                ) : null}
                {assignedOptions.length > 0 && unassignedOption !== null ? <MenuSeparator /> : null}
                {assignedOptions.map((option: FatiaoProjectOption) => (
                  <MenuItem
                    key={option.key}
                    onClick={() => {
                      setManualProjectKey(option.key);
                    }}
                  >
                    <ProjectDot colorClassName={option.colorClassName} />
                    <MenuItemLabel dir={textDirection(option.label) ?? "auto"}>
                      {option.label}
                    </MenuItemLabel>
                    {selectedProject?.key === option.key ? (
                      <CheckIcon aria-hidden className="ms-auto size-3.5" />
                    ) : null}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
            <button
              type="button"
              aria-pressed={today}
              onClick={() => setToday((value) => !value)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                today
                  ? "border-warning/30 bg-warning/15 text-warning-foreground"
                  : "border-border/60 text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              }`}
            >
              <SunIcon aria-hidden className="size-3.5" />
              <T>今天</T>
            </button>
            <button
              type="button"
              aria-pressed={manualOnly}
              onClick={() => setManualOnly((value) => !value)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                manualOnly
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-border/60 text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              }`}
            >
              <LockIcon aria-hidden className="size-3.5" />
              <T>仅自己处理</T>
            </button>
            <span className="flex-1" />
            <Button
              type="submit"
              form={formId}
              size="sm"
              disabled={busy || title.trim().length === 0}
            >
              <T>记下</T>
              <CornerDownLeftIcon aria-hidden />
            </Button>
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
