import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createMemoryStorage } from "../../lib/storage";
import {
  FATIAO_DATA_DIR_STORAGE_KEY,
  FATIAO_PREFS_STORAGE_KEY,
  FATIAO_STORAGE_SCOPE_KEY,
  FATIAO_STORAGE_MODE_KEY,
} from "./constants";
import {
  readStoredFatiaoPrefs,
  readStoredFatiaoStorageScopeKey,
  readStoredFatiaoStorageMode,
  writeStoredFatiaoConfig,
  writeStoredFatiaoPrefs,
  writeStoredFatiaoStorageScopeKey,
  writeStoredFatiaoStorageMode,
} from "./storePersistence";

let storage = createMemoryStorage();

beforeEach(() => {
  storage = createMemoryStorage();
  vi.stubGlobal("window", { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Fatiao storage persistence", () => {
  it("defaults layout to list and accepts grid", () => {
    expect(readStoredFatiaoPrefs().layout).toBe("list");
    writeStoredFatiaoPrefs({ layout: "grid", viewCache: {} });
    expect(readStoredFatiaoPrefs().layout).toBe("grid");
  });

  it("keeps legacy view cache groups readable under the new names", () => {
    storage.setItem(
      FATIAO_PREFS_STORAGE_KEY,
      JSON.stringify({
        layout: "grid",
        viewCache: {
          "card-a": "idea",
          "card-b": "ready",
          "card-c": "done",
          "card-d": "review",
          "card-e": "unknown-group",
        },
      }),
    );
    expect(readStoredFatiaoPrefs().viewCache).toEqual({
      "card-a": "todo",
      "card-b": "todo",
      "card-c": "completed",
      "card-d": "review",
    });
  });

  it("defaults new users to local storage and legacy configs to file_dir", () => {
    expect(readStoredFatiaoStorageMode()).toBe("local");

    writeStoredFatiaoConfig({
      environmentId: EnvironmentId.make("env-1"),
      projectId: ProjectId.make("project-1"),
      workspaceRoot: "/workspace",
    });
    expect(readStoredFatiaoStorageMode()).toBe("file_dir");

    writeStoredFatiaoStorageMode("local");
    expect(readStoredFatiaoStorageMode()).toBe("local");
    expect(storage.getItem(FATIAO_STORAGE_MODE_KEY)).toBe('"local"');

    storage.setItem(FATIAO_DATA_DIR_STORAGE_KEY, "null");
    storage.removeItem(FATIAO_STORAGE_MODE_KEY);
    expect(readStoredFatiaoStorageMode()).toBe("local");
  });

  it("persists only non-default resolved storage scopes", () => {
    expect(readStoredFatiaoStorageScopeKey()).toBeNull();

    writeStoredFatiaoStorageScopeKey("default");
    expect(readStoredFatiaoStorageScopeKey()).toBeNull();
    expect(storage.getItem(FATIAO_STORAGE_SCOPE_KEY)).toBeNull();

    writeStoredFatiaoStorageScopeKey("env-local-1");
    expect(readStoredFatiaoStorageScopeKey()).toBe("env-local-1");
    expect(storage.getItem(FATIAO_STORAGE_SCOPE_KEY)).toBe('"env-local-1"');
  });
});
