import type { FatiaoIntent } from "@t3tools/shared/fatiaoStorage";

export const FATIAO_INTENTS: ReadonlyArray<FatiaoIntent> = ["research", "plan", "implement"];

export const INTENT_INSTRUCTIONS: Readonly<Record<FatiaoIntent, string>> = {
  research: "请先调查或复现问题，并给出可复核的依据（命令、输出、文件或链接），暂缓修改。",
  plan: "请给出可供决策的方案、取舍选项和成本，等我确认后再实施。",
  implement: "请按目标实现，并附可复核的验证结果和未证实项。",
};

export const FATIAO_DATA_DIR_STORAGE_KEY = "t3code:fatiao:data-dir:v1";
export const FATIAO_PREFS_STORAGE_KEY = "t3code:fatiao:prefs:v1";
export const FATIAO_VIEW_CACHE_STORAGE_KEY = "t3code:fatiao:view-cache:v1";
export const FATIAO_STORAGE_MODE_KEY = "t3code:fatiao:storage-mode:v1";
export const FATIAO_STORAGE_SCOPE_KEY = "t3code:fatiao:storage-scope:v1";
export const FATIAO_IDB_PREFIX = "t3code:fatiao:idb:v1:";
