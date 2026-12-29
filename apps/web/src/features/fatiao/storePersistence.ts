import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

import { resolveStorage } from "../../lib/storage";
import {
  FATIAO_DATA_DIR_STORAGE_KEY,
  FATIAO_PREFS_STORAGE_KEY,
  FATIAO_STORAGE_SCOPE_KEY,
  FATIAO_STORAGE_MODE_KEY,
} from "./constants";
import type { FatiaoComputedGroup } from "./status";

export interface FatiaoConfig {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
}

export type FatiaoStorageMode = "local" | "file_dir";

export interface FatiaoPrefs {
  readonly layout: "grid" | "list";
  readonly viewCache: Readonly<Record<string, FatiaoComputedGroup>>;
}

const GROUPS = new Set<string>([
  "todo",
  "in_progress",
  "working",
  "action",
  "review",
  "abnormal",
  "completed",
  "cancelled",
]);

const LEGACY_GROUPS: Readonly<Record<string, FatiaoComputedGroup>> = {
  idea: "todo",
  ready: "todo",
  done: "completed",
};

function normalizeStoredGroup(value: string): FatiaoComputedGroup | null {
  if (GROUPS.has(value)) return value as FatiaoComputedGroup;
  return LEGACY_GROUPS[value] ?? null;
}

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

export function readStoredFatiaoStorageMode(): FatiaoStorageMode {
  const value = readJson(FATIAO_STORAGE_MODE_KEY);
  if (value === "local" || value === "file_dir") return value;
  return readStoredFatiaoConfig() !== null ? "file_dir" : "local";
}

export function writeStoredFatiaoStorageMode(mode: FatiaoStorageMode): void {
  writeJson(FATIAO_STORAGE_MODE_KEY, mode);
}

export function readStoredFatiaoStorageScopeKey(): string | null {
  const value = readJson(FATIAO_STORAGE_SCOPE_KEY);
  if (typeof value !== "string") return null;
  const scopeKey = value.trim();
  if (scopeKey.length === 0 || scopeKey === "default") return null;
  return scopeKey;
}

export function writeStoredFatiaoStorageScopeKey(scopeKey: string): void {
  const normalized = scopeKey.trim();
  if (normalized.length === 0 || normalized === "default") return;
  writeJson(FATIAO_STORAGE_SCOPE_KEY, normalized);
}

export function readStoredFatiaoPrefs(): FatiaoPrefs {
  const value = readJson(FATIAO_PREFS_STORAGE_KEY);
  const layout = isRecord(value) && value.layout === "grid" ? "grid" : "list";
  const viewCache: Record<string, FatiaoComputedGroup> = {};
  if (isRecord(value) && isRecord(value.viewCache)) {
    for (const [cardId, group] of Object.entries(value.viewCache)) {
      if (typeof group !== "string") continue;
      const normalized = normalizeStoredGroup(group);
      if (normalized !== null) viewCache[cardId] = normalized;
    }
  }
  return { layout, viewCache };
}

export function writeStoredFatiaoPrefs(prefs: FatiaoPrefs): void {
  writeJson(FATIAO_PREFS_STORAGE_KEY, prefs);
}
