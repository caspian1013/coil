import type { CoilMemeStickerId } from "./stickerCatalog";

export type CoilThemeId = "minimal" | "lulu-lumei";

export type CoilRoleId = "lumei" | "lulu";

export type CoilStageSkin = "tangerine" | "sakura" | "pool" | "midnight";

export type CoilStickerSlot =
  | "idle"
  | "listen"
  | "noted"
  | "working"
  | "waiting"
  | "celebrate"
  | "nap"
  | "secret";

export type CoilCharacterId = "lulu" | "lumei";

export type CoilStickerKey = `${CoilCharacterId}:${CoilStickerSlot}` | "couple:nap";

export interface CoilRoleNames {
  readonly lulu: string;
  readonly lumei: string;
}

export interface CoilThemeSettings {
  readonly themeId: CoilThemeId;
  readonly roleId: CoilRoleId;
  readonly quietMode: boolean;
  readonly customRoleNames: CoilRoleNames;
  readonly stageCollapsed?: boolean;
  readonly stageAlwaysAnimate?: boolean;
  readonly autoNagOverdue?: boolean;
  readonly stageSkin?: CoilStageSkin;
}

export interface CoilDailyOranges {
  readonly date: string;
  readonly count: number;
}

export interface CoilOrangeWallet {
  readonly balance: number;
  readonly lifetimeEarned: number;
  readonly fedCount: number;
  readonly streakDays: number;
  readonly lastActiveDate: string | null;
}

export interface CoilStickerCollection {
  readonly unlockedIds: ReadonlyArray<CoilMemeStickerId>;
  readonly freeUnlockAll: boolean;
}

export interface CoilThemePackFile {
  readonly kind: "coil-theme-pack";
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly settings: CoilThemeSettings;
  readonly stickers: Readonly<Partial<Record<CoilStickerKey, string>>>;
}

export const COIL_STAGE_SKINS: ReadonlyArray<CoilStageSkin> = [
  "tangerine",
  "sakura",
  "pool",
  "midnight",
];

export const COIL_CHARACTER_IDS: ReadonlyArray<CoilCharacterId> = ["lulu", "lumei"];

export const COIL_STICKER_SLOTS: ReadonlyArray<CoilStickerSlot> = [
  "idle",
  "listen",
  "noted",
  "working",
  "waiting",
  "celebrate",
  "nap",
  "secret",
];

export const COIL_STICKER_KEYS: ReadonlyArray<CoilStickerKey> = [
  ...COIL_CHARACTER_IDS.flatMap((character) =>
    COIL_STICKER_SLOTS.map((slot) => `${character}:${slot}` as const),
  ),
  "couple:nap",
];

export const DEFAULT_COIL_ROLE_NAMES: CoilRoleNames = {
  lulu: "噜噜",
  lumei: "噜妹",
};

export const DEFAULT_COIL_THEME_SETTINGS: CoilThemeSettings = {
  themeId: "minimal",
  roleId: "lumei",
  quietMode: false,
  customRoleNames: DEFAULT_COIL_ROLE_NAMES,
  stageCollapsed: false,
  stageAlwaysAnimate: false,
  autoNagOverdue: true,
  stageSkin: "tangerine",
};

export const DEFAULT_COIL_ORANGE_WALLET: CoilOrangeWallet = {
  balance: 0,
  lifetimeEarned: 0,
  fedCount: 0,
  streakDays: 0,
  lastActiveDate: null,
};

export function isCoilStageSkin(value: unknown): value is CoilStageSkin {
  return value === "tangerine" || value === "sakura" || value === "pool" || value === "midnight";
}

export function isCoilStickerKey(value: string): value is CoilStickerKey {
  return (COIL_STICKER_KEYS as ReadonlyArray<string>).includes(value);
}

export function coilStickerKey(character: CoilCharacterId, slot: CoilStickerSlot): CoilStickerKey {
  return `${character}:${slot}`;
}
