import {
  COIL_STARTER_STICKER_IDS,
  isCoilMemeStickerId,
  type CoilMemeStickerId,
} from "./stickerCatalog";
import {
  COIL_STICKER_KEYS,
  DEFAULT_COIL_ORANGE_WALLET,
  DEFAULT_COIL_THEME_SETTINGS,
  isCoilStageSkin,
  isCoilStickerKey,
  type CoilCharacterId,
  type CoilDailyOranges,
  type CoilOrangeWallet,
  type CoilRoleNames,
  type CoilStickerCollection,
  type CoilStickerKey,
  type CoilStickerSlot,
  type CoilThemePackFile,
  type CoilThemeSettings,
} from "./types";

export const COIL_THEME_STORAGE_KEY = "t3code:coil:theme:v1";
export const COIL_ORANGES_STORAGE_KEY = "t3code:coil:oranges:v1";
export const COIL_ORANGE_WALLET_STORAGE_KEY = "t3code:coil:orange-wallet:v1";
export const COIL_STICKER_COLLECTION_STORAGE_KEY = "t3code:coil:sticker-collection:v1";
export const COIL_LAST_GREETING_STORAGE_KEY = "t3code:coil:last-greeting:v1";
export const COIL_CARD_STAMPS_STORAGE_KEY = "t3code:coil:card-stamps:v1";
export const COIL_CARD_STAMPS_MAX_ENTRIES = 500;
export const COIL_THEME_ASSETS_DB_NAME = "t3code:coil:theme-assets:v1";
export const COIL_THEME_ASSETS_STORE = "stickers";
export const COIL_STICKER_MAX_BYTES = 1_572_864;

const COIL_ROLE_NAME_MAX_LENGTH = 16;
const COIL_STICKER_MIME_TYPES = new Set(["image/png", "image/webp", "image/gif"]);
const COIL_STICKER_DATA_URL_PATTERN = /^data:image\/(png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/u;

export interface StoredCoilStickerRow {
  readonly key: CoilStickerKey;
  readonly dataUrl: string;
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clampRoleName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, COIL_ROLE_NAME_MAX_LENGTH);
}

export function normalizeCoilRoleNames(value: unknown): CoilRoleNames {
  const record = isRecord(value) ? value : {};
  return {
    lulu: clampRoleName(record.lulu, DEFAULT_COIL_THEME_SETTINGS.customRoleNames.lulu),
    lumei: clampRoleName(record.lumei, DEFAULT_COIL_THEME_SETTINGS.customRoleNames.lumei),
  };
}

export function normalizeCoilThemeSettings(value: unknown): CoilThemeSettings {
  if (!isRecord(value)) return DEFAULT_COIL_THEME_SETTINGS;
  return {
    themeId: value.themeId === "lulu-lumei" ? "lulu-lumei" : "minimal",
    roleId: value.roleId === "lulu" ? "lulu" : "lumei",
    quietMode: value.quietMode === true,
    customRoleNames: normalizeCoilRoleNames(value.customRoleNames),
    stageCollapsed: value.stageCollapsed === true,
    stageAlwaysAnimate: value.stageAlwaysAnimate === true,
    autoNagOverdue: value.autoNagOverdue !== false,
    stageSkin: isCoilStageSkin(value.stageSkin) ? value.stageSkin : "tangerine",
  };
}

export function readCoilThemeSettings(
  storage: Storage | null = safeLocalStorage(),
): CoilThemeSettings {
  if (storage === null) return DEFAULT_COIL_THEME_SETTINGS;
  try {
    const raw = storage.getItem(COIL_THEME_STORAGE_KEY);
    if (raw === null) return DEFAULT_COIL_THEME_SETTINGS;
    return normalizeCoilThemeSettings(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_COIL_THEME_SETTINGS;
  }
}

export function writeCoilThemeSettings(
  settings: CoilThemeSettings,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_THEME_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or disabled; the in-memory theme still works for this session.
  }
}

export type CoilCardStamps = Readonly<Record<string, CoilMemeStickerId>>;

export function normalizeCoilCardStamps(value: unknown): CoilCardStamps {
  if (!isRecord(value)) return {};
  const stamps: Record<string, CoilMemeStickerId> = {};
  let count = 0;
  for (const [cardId, stickerId] of Object.entries(value)) {
    if (count >= COIL_CARD_STAMPS_MAX_ENTRIES) break;
    if (cardId.length === 0 || typeof stickerId !== "string" || !isCoilMemeStickerId(stickerId)) {
      continue;
    }
    stamps[cardId] = stickerId;
    count += 1;
  }
  return stamps;
}

export function readCoilCardStamps(storage: Storage | null = safeLocalStorage()): CoilCardStamps {
  if (storage === null) return {};
  try {
    const raw = storage.getItem(COIL_CARD_STAMPS_STORAGE_KEY);
    if (raw === null) return {};
    return normalizeCoilCardStamps(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function writeCoilCardStamps(
  stamps: CoilCardStamps,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_CARD_STAMPS_STORAGE_KEY, JSON.stringify(stamps));
  } catch {
    // Storage can be full or disabled; stamps still work for this session.
  }
}

export function normalizeCoilDailyOranges(
  value: unknown,
  todayIso: string | null,
): CoilDailyOranges {
  const record = isRecord(value) ? value : {};
  const date = typeof record.date === "string" ? record.date : (todayIso ?? "");
  const rawCount =
    typeof record.count === "number" && Number.isFinite(record.count) ? record.count : 0;
  const count = Math.max(0, Math.floor(rawCount));
  if (todayIso !== null && date !== todayIso) {
    return { date: todayIso, count: 0 };
  }
  return { date, count };
}

export function readCoilDailyOranges(
  todayIso: string | null = null,
  storage: Storage | null = safeLocalStorage(),
): CoilDailyOranges {
  if (storage === null) return { date: todayIso ?? "", count: 0 };
  try {
    const raw = storage.getItem(COIL_ORANGES_STORAGE_KEY);
    if (raw === null) return { date: todayIso ?? "", count: 0 };
    return normalizeCoilDailyOranges(JSON.parse(raw) as unknown, todayIso);
  } catch {
    return { date: todayIso ?? "", count: 0 };
  }
}

export function writeCoilDailyOranges(
  oranges: CoilDailyOranges,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_ORANGES_STORAGE_KEY, JSON.stringify(oranges));
  } catch {
    // Storage can be full or disabled; the daily counter still works for this session.
  }
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function normalizeCoilOrangeWallet(value: unknown): CoilOrangeWallet {
  const record = isRecord(value) ? value : {};
  return {
    balance: nonNegativeInt(record.balance),
    lifetimeEarned: nonNegativeInt(record.lifetimeEarned),
    fedCount: nonNegativeInt(record.fedCount),
    streakDays: nonNegativeInt(record.streakDays),
    lastActiveDate:
      typeof record.lastActiveDate === "string" && record.lastActiveDate.length > 0
        ? record.lastActiveDate
        : null,
  };
}

export function readCoilOrangeWallet(
  storage: Storage | null = safeLocalStorage(),
): CoilOrangeWallet {
  if (storage === null) return DEFAULT_COIL_ORANGE_WALLET;
  try {
    const raw = storage.getItem(COIL_ORANGE_WALLET_STORAGE_KEY);
    if (raw === null) {
      const legacy = readCoilDailyOranges(null, storage);
      if (legacy.count > 0) {
        return {
          ...DEFAULT_COIL_ORANGE_WALLET,
          balance: legacy.count,
          lifetimeEarned: legacy.count,
        };
      }
      return DEFAULT_COIL_ORANGE_WALLET;
    }
    return normalizeCoilOrangeWallet(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_COIL_ORANGE_WALLET;
  }
}

export function writeCoilOrangeWallet(
  wallet: CoilOrangeWallet,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_ORANGE_WALLET_STORAGE_KEY, JSON.stringify(wallet));
  } catch {
    // Storage can be full or disabled; the wallet still works for this session.
  }
}

const COIL_STARTER_STICKER_ID_SET: ReadonlySet<string> = new Set(COIL_STARTER_STICKER_IDS);

export function normalizeCoilStickerCollection(value: unknown): CoilStickerCollection {
  const record = isRecord(value) ? value : {};
  const unlockedIds: CoilMemeStickerId[] = [...COIL_STARTER_STICKER_IDS];
  const rawIds = Array.isArray(record.unlockedIds) ? record.unlockedIds : [];
  for (const entry of rawIds) {
    if (
      typeof entry === "string" &&
      isCoilMemeStickerId(entry) &&
      !COIL_STARTER_STICKER_ID_SET.has(entry) &&
      !unlockedIds.includes(entry)
    ) {
      unlockedIds.push(entry);
    }
  }
  return { unlockedIds, freeUnlockAll: record.freeUnlockAll === true };
}

function defaultCoilStickerCollection(): CoilStickerCollection {
  return { unlockedIds: [...COIL_STARTER_STICKER_IDS], freeUnlockAll: false };
}

export function readCoilStickerCollection(
  storage: Storage | null = safeLocalStorage(),
): CoilStickerCollection {
  if (storage === null) return defaultCoilStickerCollection();
  try {
    const raw = storage.getItem(COIL_STICKER_COLLECTION_STORAGE_KEY);
    if (raw === null) return defaultCoilStickerCollection();
    return normalizeCoilStickerCollection(JSON.parse(raw) as unknown);
  } catch {
    return defaultCoilStickerCollection();
  }
}

export function writeCoilStickerCollection(
  collection: CoilStickerCollection,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_STICKER_COLLECTION_STORAGE_KEY, JSON.stringify(collection));
  } catch {
    // Storage can be full or disabled; unlocked stickers still work for this session.
  }
}

export function readCoilLastGreetingDate(
  storage: Storage | null = safeLocalStorage(),
): string | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(COIL_LAST_GREETING_STORAGE_KEY);
    return raw === null || raw.length === 0 ? null : raw;
  } catch {
    return null;
  }
}

export function writeCoilLastGreetingDate(
  isoDate: string,
  storage: Storage | null = safeLocalStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(COIL_LAST_GREETING_STORAGE_KEY, isoDate);
  } catch {
    // Storage can be full or disabled; the greeting still resolves for this session.
  }
}

export function previousIsoDate(isoDate: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(isoDate);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function stickerDataUrlBytes(dataUrl: string): number | null {
  const match = COIL_STICKER_DATA_URL_PATTERN.exec(dataUrl);
  if (match === null) return null;
  const payload = match[2] ?? "";
  const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((payload.length * 3) / 4) - padding;
  return bytes > 0 ? bytes : null;
}

export function isValidCoilStickerDataUrl(dataUrl: string): boolean {
  const bytes = stickerDataUrlBytes(dataUrl);
  return bytes !== null && bytes <= COIL_STICKER_MAX_BYTES;
}

export function isSupportedCoilStickerFile(file: {
  readonly type: string;
  readonly size: number;
}): boolean {
  return (
    COIL_STICKER_MIME_TYPES.has(file.type) && file.size > 0 && file.size <= COIL_STICKER_MAX_BYTES
  );
}

export function readCoilStickerFileAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    if (!isSupportedCoilStickerFile(file) || typeof FileReader === "undefined") {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      resolve(typeof result === "string" && isValidCoilStickerDataUrl(result) ? result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

const CHARACTER_KEYWORDS: Readonly<Record<CoilCharacterId, ReadonlyArray<string>>> = {
  lulu: ["lulu", "噜噜"],
  lumei: ["lumei", "lu-mei", "噜妹"],
};

const COUPLE_KEYWORDS: ReadonlyArray<string> = [
  "couple",
  "pair",
  "together",
  "both",
  "双人",
  "合体",
  "一起",
  "贴贴",
];

const SLOT_KEYWORDS: Readonly<Record<CoilStickerSlot, ReadonlyArray<string>>> = {
  idle: ["idle", "standby", "default", "待命", "待机", "发呆", "空闲"],
  listen: ["listen", "listening", "倾听", "听"],
  noted: ["noted", "note", "notes", "record", "记好", "记下", "记录", "笔记"],
  working: ["working", "work", "busy", "coding", "工作", "干活", "搬砖"],
  waiting: ["waiting", "wait", "等待", "等你", "蹲"],
  celebrate: [
    "celebrate",
    "celebration",
    "cheer",
    "happy",
    "夸夸",
    "庆祝",
    "开心",
    "撒花",
    "完成",
    "搞定",
  ],
  nap: ["nap", "sleep", "sleepy", "rest", "睡觉", "打盹", "休息", "泡澡", "泡汤", "温泉", "睡"],
  secret: ["secret", "shh", "shush", "quiet", "保密", "悄悄", "嘘", "安静"],
};

function stripFilenameExtension(filename: string): string {
  return filename.replace(/\.(?:png|webp|gif|jpe?g|avif|svg)$/iu, "");
}

function normalizeStickerFilename(filename: string): string {
  const base = filename.split(/[\\/]/u).pop() ?? filename;
  return stripFilenameExtension(base)
    .toLocaleLowerCase()
    .replace(/[\s_.·]+/gu, "-");
}

function includesAsciiKeyword(haystack: string, keyword: string): boolean {
  return new RegExp(`(?:^|[^a-z])${keyword}(?:$|[^a-z])`, "u").test(haystack);
}

function includesKeyword(haystack: string, keyword: string): boolean {
  return /^[a-z0-9-]+$/u.test(keyword)
    ? includesAsciiKeyword(haystack, keyword)
    : haystack.includes(keyword);
}

function matchSlot(normalized: string): CoilStickerSlot | null {
  for (const [slot, keywords] of Object.entries(SLOT_KEYWORDS) as Array<
    [CoilStickerSlot, ReadonlyArray<string>]
  >) {
    if (keywords.some((keyword) => includesKeyword(normalized, keyword))) return slot;
  }
  return null;
}

export function matchStickerKeyFromFilename(filename: string): CoilStickerKey | null {
  const normalized = normalizeStickerFilename(filename);
  if (normalized.length === 0) return null;
  const hasLulu = CHARACTER_KEYWORDS.lulu.some((keyword) => includesKeyword(normalized, keyword));
  const hasLumei = CHARACTER_KEYWORDS.lumei.some((keyword) => includesKeyword(normalized, keyword));
  const isCouple =
    COUPLE_KEYWORDS.some((keyword) => includesKeyword(normalized, keyword)) ||
    (hasLulu && hasLumei);
  const slot = matchSlot(normalized);
  if (isCouple) {
    if (slot === null || slot === "nap") return "couple:nap";
    return null;
  }
  if (!hasLumei && !hasLulu) return null;
  if (slot === null) return null;
  const character: CoilCharacterId = hasLumei ? "lumei" : "lulu";
  return `${character}:${slot}`;
}

export type CoilThemePackError =
  | "invalid_json"
  | "not_theme_pack"
  | "unsupported_version"
  | "invalid_settings"
  | "invalid_stickers";

export type CoilThemePackParseResult =
  | { readonly ok: true; readonly pack: CoilThemePackFile }
  | { readonly ok: false; readonly error: CoilThemePackError };

export function serializeCoilThemePack(input: {
  readonly settings: CoilThemeSettings;
  readonly stickers: Readonly<Partial<Record<CoilStickerKey, string>>>;
  readonly exportedAt?: string;
}): string {
  const stickers: Partial<Record<CoilStickerKey, string>> = {};
  for (const key of COIL_STICKER_KEYS) {
    const dataUrl = input.stickers[key];
    if (typeof dataUrl === "string" && isValidCoilStickerDataUrl(dataUrl)) {
      stickers[key] = dataUrl;
    }
  }
  const pack: CoilThemePackFile = {
    kind: "coil-theme-pack",
    schemaVersion: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    settings: normalizeCoilThemeSettings(input.settings),
    stickers,
  };
  return JSON.stringify(pack, null, 2);
}

export function parseCoilThemePack(rawJson: string): CoilThemePackParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return { ok: false, error: "invalid_json" };
  }
  if (!isRecord(parsed)) return { ok: false, error: "not_theme_pack" };
  if (parsed.kind !== "coil-theme-pack") return { ok: false, error: "not_theme_pack" };
  if (parsed.schemaVersion !== 1) return { ok: false, error: "unsupported_version" };
  if (!isRecord(parsed.settings)) return { ok: false, error: "invalid_settings" };
  const settings = parsed.settings;
  if (settings.themeId !== "minimal" && settings.themeId !== "lulu-lumei") {
    return { ok: false, error: "invalid_settings" };
  }
  if (settings.roleId !== "lumei" && settings.roleId !== "lulu") {
    return { ok: false, error: "invalid_settings" };
  }
  if (typeof settings.quietMode !== "boolean") return { ok: false, error: "invalid_settings" };
  if (
    !isRecord(settings.customRoleNames) ||
    typeof settings.customRoleNames.lulu !== "string" ||
    typeof settings.customRoleNames.lumei !== "string"
  ) {
    return { ok: false, error: "invalid_settings" };
  }
  if (!isRecord(parsed.stickers)) return { ok: false, error: "invalid_stickers" };
  const stickers: Partial<Record<CoilStickerKey, string>> = {};
  for (const [key, value] of Object.entries(parsed.stickers)) {
    if (!isCoilStickerKey(key) || typeof value !== "string" || !isValidCoilStickerDataUrl(value)) {
      return { ok: false, error: "invalid_stickers" };
    }
    stickers[key] = value;
  }
  const exportedAt =
    typeof parsed.exportedAt === "string" && parsed.exportedAt.length > 0
      ? parsed.exportedAt
      : new Date().toISOString();
  return {
    ok: true,
    pack: {
      kind: "coil-theme-pack",
      schemaVersion: 1,
      exportedAt,
      settings: normalizeCoilThemeSettings(settings),
      stickers,
    },
  };
}

let assetsDbPromise: Promise<IDBDatabase | null> | null = null;

function openCoilThemeAssetsDb(): Promise<IDBDatabase | null> {
  if (assetsDbPromise !== null) return assetsDbPromise;
  if (typeof indexedDB === "undefined") {
    assetsDbPromise = Promise.resolve(null);
    return assetsDbPromise;
  }
  const opening = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(COIL_THEME_ASSETS_DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(COIL_THEME_ASSETS_STORE)) {
        db.createObjectStore(COIL_THEME_ASSETS_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  assetsDbPromise = opening;
  return opening;
}

function runStickerTransaction(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void,
): Promise<boolean> {
  return openCoilThemeAssetsDb().then((db) => {
    if (db === null) return false;
    return new Promise<boolean>((resolve) => {
      let transaction: IDBTransaction;
      try {
        transaction = db.transaction(COIL_THEME_ASSETS_STORE, mode);
      } catch {
        resolve(false);
        return;
      }
      transaction.oncomplete = () => resolve(true);
      transaction.onabort = () => resolve(false);
      transaction.onerror = () => resolve(false);
      try {
        run(transaction.objectStore(COIL_THEME_ASSETS_STORE));
      } catch {
        try {
          transaction.abort();
        } catch {
          // The transaction is already finished.
        }
        resolve(false);
      }
    });
  });
}

export async function readAllCoilStickerOverrides(): Promise<
  Partial<Record<CoilStickerKey, string>>
> {
  const db = await openCoilThemeAssetsDb();
  if (db === null) return {};
  return new Promise((resolve) => {
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(COIL_THEME_ASSETS_STORE, "readonly");
    } catch {
      resolve({});
      return;
    }
    const request = transaction.objectStore(COIL_THEME_ASSETS_STORE).getAll();
    request.onsuccess = () => {
      const rows: unknown[] = Array.isArray(request.result) ? request.result : [];
      const stickers: Partial<Record<CoilStickerKey, string>> = {};
      for (const row of rows) {
        if (!isRecord(row)) continue;
        const key = row.key;
        const dataUrl = row.dataUrl;
        if (
          typeof key === "string" &&
          isCoilStickerKey(key) &&
          typeof dataUrl === "string" &&
          isValidCoilStickerDataUrl(dataUrl)
        ) {
          stickers[key] = dataUrl;
        }
      }
      resolve(stickers);
    };
    request.onerror = () => resolve({});
  });
}

export function saveCoilStickerOverride(key: CoilStickerKey, dataUrl: string): Promise<boolean> {
  if (!isValidCoilStickerDataUrl(dataUrl)) return Promise.resolve(false);
  return runStickerTransaction("readwrite", (store) => {
    store.put({ key, dataUrl } satisfies StoredCoilStickerRow);
  });
}

export function deleteCoilStickerOverride(key: CoilStickerKey): Promise<boolean> {
  return runStickerTransaction("readwrite", (store) => {
    store.delete(key);
  });
}

export function clearAllCoilStickerOverrides(): Promise<boolean> {
  return runStickerTransaction("readwrite", (store) => {
    store.clear();
  });
}
