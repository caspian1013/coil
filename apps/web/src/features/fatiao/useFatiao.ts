import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  createInboxReturnTracker,
  isThreadWorking,
} from "@t3tools/client-runtime/state/thread-inbox";
import type { FatiaoCard } from "@t3tools/shared/fatiaoStorage";
import * as Atom from "effect/reactivity/Atom";
import { createElement, useEffect, useRef, useSyncExternalStore } from "react";

import { environmentCatalog } from "../../connection/catalog";
import { localEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { environmentShell } from "../../state/shell";
import { environmentThreadShells } from "../../state/threads";
import { useConnectedEnvironmentIds, useEnvironmentConnected } from "../../state/environments";
import { FatiaoQuickCaptureDialog } from "./components/FatiaoQuickCaptureDialog";
import { createFatiaoCrossTabSync, fatiaoSyncChannelName, fatiaoTabSyncOriginId } from "./idbStore";
import {
  computeFatiaoCardStatus,
  isFatiaoEndedGroup,
  isFatiaoMineGroup,
  type FatiaoCardStatus,
  type FatiaoComputedGroup,
} from "./status";
import { useFatiaoStore } from "./store";
import { useCoilThemeStore } from "./themes/themeStore";

const fatiaoReturns = createInboxReturnTracker();

const fatiaoShellStatusByEnvironmentAtom = Atom.make((get) => {
  const statuses = new Map<EnvironmentId, string>();
  for (const environmentId of get(environmentCatalog.catalogValueAtom).entries.keys()) {
    statuses.set(environmentId, get(environmentShell.statusAtom(environmentId)));
  }
  return statuses;
}).pipe(Atom.withLabel("web-fatiao-shell-status-by-environment"));

export interface FatiaoCardStatuses {
  readonly statuses: ReadonlyMap<string, FatiaoCardStatus>;
  readonly shellsByCardId: ReadonlyMap<string, EnvironmentThreadShell>;
}

function fallbackCachedGroup(group: FatiaoComputedGroup | undefined): FatiaoComputedGroup | null {
  if (group === "working" || group === "action" || group === "review" || group === "abnormal") {
    return group;
  }
  return null;
}

function cardShellRef(card: FatiaoCard): {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
} | null {
  if (card.activeAttempt !== null) {
    return {
      environmentId: card.activeAttempt.environmentId,
      threadId: card.activeAttempt.threadId,
    };
  }
  return null;
}

function computeAllFatiaoStatuses(input: {
  readonly cards: Readonly<Record<string, { readonly card: FatiaoCard }>>;
  readonly shellsByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  readonly connectedEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly shellStatusByEnvironment: ReadonlyMap<EnvironmentId, string>;
  readonly viewCache: Readonly<Record<string, FatiaoComputedGroup>>;
  readonly threadChecks: Readonly<Record<string, { readonly status: string }>>;
  readonly trackerVersion: number;
}): FatiaoCardStatuses {
  const statuses = new Map<string, FatiaoCardStatus>();
  const shellsByCardId = new Map<string, EnvironmentThreadShell>();
  const attemptShells: EnvironmentThreadShell[] = [];
  const seenShellKeys = new Set<string>();
  const cardEntries: Array<{
    readonly card: FatiaoCard;
    readonly ref: ReturnType<typeof cardShellRef>;
  }> = [];
  for (const record of Object.values(input.cards)) {
    const card = record.card;
    if (card.deletedAt !== null) continue;
    const ref = cardShellRef(card);
    cardEntries.push({ card, ref });
    if (ref !== null) {
      const key = `${ref.environmentId}\u0000${ref.threadId}`;
      const shell = input.shellsByKey.get(key) ?? null;
      if (shell !== null) {
        shellsByCardId.set(card.id, shell);
        if (!seenShellKeys.has(key)) {
          seenShellKeys.add(key);
          attemptShells.push(shell);
        }
      }
    }
  }
  const observation =
    input.trackerVersion < 0
      ? { isWorking: isThreadWorking }
      : fatiaoReturns.observe(attemptShells);
  for (const { card, ref } of cardEntries) {
    const environmentId = ref?.environmentId ?? card.threadBinding?.environmentId ?? null;
    const shell = ref === null ? null : (shellsByCardId.get(card.id) ?? null);
    const status = computeFatiaoCardStatus(card, {
      environmentConnected:
        environmentId === null || input.connectedEnvironmentIds.has(environmentId),
      shellLive:
        environmentId === null || input.shellStatusByEnvironment.get(environmentId) === "live",
      shell,
      isWorking: observation.isWorking,
      cachedGroup: fallbackCachedGroup(input.viewCache[card.id]),
      threadConfirmedMissing: input.threadChecks[card.id]?.status === "missing",
    });
    statuses.set(card.id, status);
  }
  return { statuses, shellsByCardId };
}

export function useFatiaoCardStatuses(): FatiaoCardStatuses {
  const cards = useFatiaoStore((state) => state.cards);
  const viewCache = useFatiaoStore((state) => state.viewCache);
  const threadChecks = useFatiaoStore((state) => state.threadChecks);
  const rememberViewGroups = useFatiaoStore((state) => state.rememberViewGroups);
  const shells = useAtomValue(environmentThreadShells.quietThreadShellsAtom);
  const shellStatusByEnvironment = useAtomValue(fatiaoShellStatusByEnvironmentAtom);
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const trackerVersion = useSyncExternalStore(
    fatiaoReturns.subscribe,
    fatiaoReturns.getSnapshot,
    fatiaoReturns.getSnapshot,
  );
  const shellsByKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of shells) {
    shellsByKey.set(`${shell.environmentId}\u0000${shell.id}`, shell);
  }
  const result = computeAllFatiaoStatuses({
    cards,
    shellsByKey,
    connectedEnvironmentIds: new Set(connectedEnvironmentIds),
    shellStatusByEnvironment,
    viewCache,
    threadChecks,
    trackerVersion,
  });
  const definitive: Record<string, FatiaoComputedGroup> = {};
  for (const [cardId, status] of result.statuses) {
    if (status.hint === "offline" || status.hint === "syncing") {
      continue;
    }
    if (status.hint === "missing_thread" && threadChecks[cardId]?.status !== "missing") {
      continue;
    }
    if (isFatiaoEndedGroup(status.group)) continue;
    definitive[cardId] = status.group;
  }
  const definitiveKey = JSON.stringify(definitive);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- caches the last definitive Fatiao lane per card for offline display
  useEffect(() => {
    rememberViewGroups(JSON.parse(definitiveKey) as Record<string, FatiaoComputedGroup>);
  }, [definitiveKey, rememberViewGroups]);
  return result;
}

export function useFatiaoMineCount(): number {
  const cards = useFatiaoStore((state) => state.cards);
  const { statuses } = useFatiaoCardStatuses();
  let count = 0;
  for (const record of Object.values(cards)) {
    if (record.card.deletedAt !== null) continue;
    const status = statuses.get(record.card.id);
    if (status !== undefined && isFatiaoMineGroup(status.group)) count += 1;
  }
  return count;
}

export function FatiaoBridge() {
  const config = useFatiaoStore((state) => state.config);
  const storageMode = useFatiaoStore((state) => state.storageMode);
  const storageScopeKey = useFatiaoStore((state) => state.storageScopeKey);
  const load = useFatiaoStore((state) => state.load);
  const setStorageScopeKey = useFatiaoStore((state) => state.setStorageScopeKey);
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const environmentConnected = useEnvironmentConnected(config?.environmentId ?? null);
  const hasUnsaved = useFatiaoStore((state) => {
    if (Object.keys(state.conflicts).length > 0) return true;
    if (state.pendingQuickInput.length > 0 || state.pendingCaptures.length > 0) return true;
    return Object.values(state.drafts).some(
      (draft) =>
        draft.edit !== undefined ||
        draft.dispatchPrompt !== undefined ||
        draft.returnNote !== undefined ||
        draft.acceptanceScope !== undefined,
    );
  });
  const lastLoadKeyRef = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the user's custom Coil theme stickers from IndexedDB once when the bridge mounts
  useEffect(() => {
    void useCoilThemeStore.getState().loadCustomStickers();
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scopes local storage to the primary/local environment once it is known
  useEffect(() => {
    if (localEnvironmentId === null) return;
    if (localEnvironmentId !== storageScopeKey) void setStorageScopeKey(localEnvironmentId);
  }, [localEnvironmentId, storageScopeKey, setStorageScopeKey]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the active Fatiao backend on mount and refreshes when another tab changes local storage
  useEffect(() => {
    if (storageMode === "local") {
      const key = `local\u0000${storageScopeKey}`;
      if (lastLoadKeyRef.current !== key) {
        lastLoadKeyRef.current = key;
        void load({ refreshListCache: true });
      }
      const sync = createFatiaoCrossTabSync(
        fatiaoSyncChannelName(storageScopeKey),
        () => {
          void load({ refreshListCache: true });
        },
        { originId: fatiaoTabSyncOriginId() },
      );
      return () => sync.close();
    }
    if (config === null) {
      lastLoadKeyRef.current = null;
      return;
    }
    const key = `file_dir\u0000${config.environmentId}\u0000${config.projectId}\u0000${config.workspaceRoot}\u0000${environmentConnected ? "connected" : "offline"}`;
    if (lastLoadKeyRef.current === key) return;
    lastLoadKeyRef.current = key;
    void load({ refreshListCache: true });
  }, [config, environmentConnected, load, storageMode, storageScopeKey]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- warns before refresh when in-memory Fatiao drafts or conflicts are unsaved
  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsaved]);
  return createElement(FatiaoQuickCaptureDialog);
}
