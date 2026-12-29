import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

import { resolveStorage } from "../../lib/storage";
import { FATIAO_DATA_DIR_STORAGE_KEY, FATIAO_PREFS_STORAGE_KEY } from "./constants";
import type { FatiaoComputedGroup } from "./status";

export interface FatiaoConfig {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
}

export interface FatiaoPrefs {
  readonly layout: "grid" | "list";
  readonly viewCache: Readonly<Record<string, FatiaoComputedGroup>>;
}

const GROUPS = new Set<FatiaoComputedGroup>([
  "idea",
  "ready",
  "working",
  "action",
  "review",
  "abnormal",
  "done",
]);

function storage() {
  return resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined);
}

function readJson(key: string): unknown {
  try {
    const raw = storage().getItem(key);
    if (typeof raw !== "string") return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) {
      storage().removeItem(key);
      return;
    }
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private windows; in-memory state still works.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readStoredFatiaoConfig(): FatiaoConfig | null {
  const value = readJson(FATIAO_DATA_DIR_STORAGE_KEY);
  if (!isRecord(value)) return null;
  if (
    typeof value.environmentId !== "string" ||
    value.environmentId.length === 0 ||
    typeof value.projectId !== "string" ||
    value.projectId.length === 0 ||
    typeof value.workspaceRoot !== "string" ||
    value.workspaceRoot.length === 0
  ) {
    return null;
  }
  return {
    environmentId: value.environmentId as EnvironmentId,
    projectId: value.projectId as ProjectId,
    workspaceRoot: value.workspaceRoot,
  };
}

export function writeStoredFatiaoConfig(config: FatiaoConfig | null): void {
  writeJson(FATIAO_DATA_DIR_STORAGE_KEY, config);
}

export function readStoredFatiaoPrefs(): FatiaoPrefs {
  const value = readJson(FATIAO_PREFS_STORAGE_KEY);
  const layout = isRecord(value) && value.layout === "list" ? "list" : "grid";
  const viewCache: Record<string, FatiaoComputedGroup> = {};
  if (isRecord(value) && isRecord(value.viewCache)) {
    for (const [cardId, group] of Object.entries(value.viewCache)) {
      if (typeof group === "string" && GROUPS.has(group as FatiaoComputedGroup)) {
        viewCache[cardId] = group as FatiaoComputedGroup;
      }
    }
  }
  return { layout, viewCache };
}

export function writeStoredFatiaoPrefs(prefs: FatiaoPrefs): void {
  writeJson(FATIAO_PREFS_STORAGE_KEY, prefs);
}
