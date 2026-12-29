import { create } from "zustand";

import { coilBubbleText, resolveCoilCompanion, type CoilBubbleEvent } from "./copy";
import {
  COIL_MEME_STICKER_IDS,
  isCoilMemeStickerId,
  isStickerUnlocked,
  type CoilMemeStickerId,
} from "./stickerCatalog";
import {
  clearAllCoilStickerOverrides,
  COIL_CARD_STAMPS_MAX_ENTRIES,
  deleteCoilStickerOverride,
  isValidCoilStickerDataUrl,
  parseCoilThemePack,
  previousIsoDate,
  readAllCoilStickerOverrides,
  readCoilCardStamps,
  readCoilDailyOranges,
  readCoilOrangeWallet,
  readCoilStickerCollection,
  readCoilThemeSettings,
  saveCoilStickerOverride,
  serializeCoilThemePack,
  writeCoilCardStamps,
  writeCoilDailyOranges,
  writeCoilOrangeWallet,
  writeCoilStickerCollection,
  writeCoilThemeSettings,
  type CoilCardStamps,
  type CoilThemePackError,
} from "./themePersistence";
import {
  COIL_STICKER_KEYS,
  type CoilCharacterId,
  type CoilDailyOranges,
  type CoilOrangeWallet,
  type CoilRoleId,
  type CoilRoleNames,
  type CoilStageSkin,
  type CoilStickerCollection,
  type CoilStickerKey,
  type CoilStickerSlot,
  type CoilThemeId,
  type CoilThemePackFile,
  type CoilThemeSettings,
} from "./types";

export { isStickerUnlocked };

export const COIL_FEED_ORANGE_COST = 1;
export const COIL_BLIND_BOX_ORANGE_COST = 2;
export const COIL_BUBBLE_DURATION_MS = 2_800;
export const COIL_REACTION_BUBBLE_DURATION_MS = 3_200;
const COIL_ROLE_NAME_MAX_LENGTH = 16;

export interface CoilBubble {
  readonly id: number;
  readonly text: string;
  readonly slot: CoilStickerSlot;
  readonly character: CoilCharacterId;
  readonly stickerId?: CoilMemeStickerId;
}

export interface CoilReactionBubbleInput {
  readonly text: string;
  readonly stickerId: CoilMemeStickerId;
  readonly force?: boolean;
}

export type CoilThemePackImportResult =
  | { readonly ok: true; readonly pack: CoilThemePackFile }
  | { readonly ok: false; readonly error: CoilThemePackError };

export type CoilFeedPartnerResult =
  | { readonly ok: true; readonly balance: number; readonly fedCount: number }
  | { readonly ok: false; readonly reason: "insufficient" };

export type CoilDrawBlindBoxResult =
  | {
      readonly ok: true;
      readonly stickerId: CoilMemeStickerId;
      readonly remainingLocked: number;
    }
  | { readonly ok: false; readonly reason: "insufficient" | "all_unlocked" };

export interface CoilThemeStoreState {
  readonly settings: CoilThemeSettings;
  readonly dailyOranges: CoilDailyOranges;
  readonly wallet: CoilOrangeWallet;
  readonly collection: CoilStickerCollection;
  readonly customStickers: Readonly<Partial<Record<CoilStickerKey, string>>>;
  readonly cardStamps: CoilCardStamps;
  readonly assetsLoaded: boolean;
  readonly bubble: CoilBubble | null;
  readonly loadCustomStickers: () => Promise<void>;
  readonly setThemeId: (themeId: CoilThemeId) => void;
  readonly setRoleId: (roleId: CoilRoleId) => void;
  readonly toggleRole: () => void;
  readonly setQuietMode: (quiet: boolean) => void;
  readonly setStageCollapsed: (collapsed: boolean) => void;
  readonly setStageAlwaysAnimate: (always: boolean) => void;
  readonly setAutoNagOverdue: (enabled: boolean) => void;
  readonly setStageSkin: (skin: CoilStageSkin) => void;
  readonly setCustomRoleNames: (patch: Partial<CoilRoleNames>) => void;
  readonly syncDailyOranges: (todayIso: string) => void;
  readonly seedTodayOrangesIfFresh: (todayIso: string, completedToday: number) => void;
  readonly recordOrangeEarned: (todayIso: string, delta?: number) => void;
  readonly undoOrangeEarned: (todayIso: string) => void;
  readonly feedPartnerOrange: () => CoilFeedPartnerResult;
  readonly setFreeUnlockAll: (enabled: boolean) => void;
  readonly drawBlindBoxSticker: () => CoilDrawBlindBoxResult;
  readonly triggerBubble: (event: CoilBubbleEvent) => void;
  readonly triggerReactionBubble: (input: CoilReactionBubbleInput) => void;
  readonly setCardStamp: (cardId: string, stickerId: CoilMemeStickerId | null) => void;
  readonly clearCardStamps: () => void;
  readonly dismissBubble: () => void;
  readonly setCustomSticker: (key: CoilStickerKey, dataUrl: string) => Promise<boolean>;
  readonly clearCustomSticker: (key: CoilStickerKey) => Promise<void>;
  readonly clearAllCustomStickers: () => Promise<void>;
  readonly exportThemePack: () => string;
  readonly importThemePack: (rawJson: string) => Promise<CoilThemePackImportResult>;
}

let bubbleTimer: ReturnType<typeof setTimeout> | null = null;
let bubbleSeq = 0;
let bubbleRotation = 0;

function clearBubbleTimer(): void {
  if (bubbleTimer !== null) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
}

export const useCoilThemeStore = create<CoilThemeStoreState>((set, get) => ({
  settings: readCoilThemeSettings(),
  dailyOranges: readCoilDailyOranges(),
  wallet: readCoilOrangeWallet(),
  collection: readCoilStickerCollection(),
  customStickers: {},
  cardStamps: readCoilCardStamps(),
  assetsLoaded: false,
  bubble: null,

  loadCustomStickers: async () => {
    const loaded = await readAllCoilStickerOverrides();
    set((state) => ({
      customStickers: { ...loaded, ...state.customStickers },
      assetsLoaded: true,
    }));
  },

  setThemeId: (themeId) => {
    const current = get().settings;
    if (current.themeId === themeId) return;
    clearBubbleTimer();
    const next: CoilThemeSettings = { ...current, themeId };
    writeCoilThemeSettings(next);
    set({ settings: next, bubble: null });
  },

  setRoleId: (roleId) => {
    const current = get().settings;
    if (current.roleId === roleId) return;
    const next: CoilThemeSettings = { ...current, roleId };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  toggleRole: () => {
    const current = get().settings;
    const nextRole: CoilRoleId = current.roleId === "lumei" ? "lulu" : "lumei";
    get().setRoleId(nextRole);
    get().triggerBubble("role_switched");
  },

  setQuietMode: (quiet) => {
    const current = get().settings;
    if (current.quietMode === quiet) return;
    const next: CoilThemeSettings = { ...current, quietMode: quiet };
    writeCoilThemeSettings(next);
    if (quiet) {
      clearBubbleTimer();
      set({ settings: next, bubble: null });
      return;
    }
    set({ settings: next });
  },

  setStageCollapsed: (collapsed) => {
    const current = get().settings;
    if ((current.stageCollapsed === true) === collapsed) return;
    const next: CoilThemeSettings = { ...current, stageCollapsed: collapsed };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  setStageAlwaysAnimate: (always) => {
    const current = get().settings;
    if ((current.stageAlwaysAnimate === true) === always) return;
    const next: CoilThemeSettings = { ...current, stageAlwaysAnimate: always };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  setAutoNagOverdue: (enabled) => {
    const current = get().settings;
    if ((current.autoNagOverdue !== false) === enabled) return;
    const next: CoilThemeSettings = { ...current, autoNagOverdue: enabled };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  setStageSkin: (skin) => {
    const current = get().settings;
    if ((current.stageSkin ?? "tangerine") === skin) return;
    const next: CoilThemeSettings = { ...current, stageSkin: skin };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  setCustomRoleNames: (patch) => {
    const current = get().settings;
    const next: CoilThemeSettings = {
      ...current,
      customRoleNames: {
        lulu:
          patch.lulu === undefined
            ? current.customRoleNames.lulu
            : patch.lulu.slice(0, COIL_ROLE_NAME_MAX_LENGTH),
        lumei:
          patch.lumei === undefined
            ? current.customRoleNames.lumei
            : patch.lumei.slice(0, COIL_ROLE_NAME_MAX_LENGTH),
      },
    };
    writeCoilThemeSettings(next);
    set({ settings: next });
  },

  syncDailyOranges: (todayIso) => {
    const current = get().dailyOranges;
    if (current.date === todayIso) return;
    const next: CoilDailyOranges = { date: todayIso, count: 0 };
    writeCoilDailyOranges(next);
    set({ dailyOranges: next });
  },

  seedTodayOrangesIfFresh: (todayIso, completedToday) => {
    const state = get();
    if (state.settings.themeId !== "lulu-lumei") return;
    if (!Number.isFinite(completedToday) || completedToday < 1) return;
    const wallet = state.wallet;
    if (wallet.lifetimeEarned > 0 || wallet.balance > 0) return;
    if (state.dailyOranges.count > 0) return;
    const amount = Math.min(10, Math.floor(completedToday));
    if (amount < 1) return;
    const nextDaily: CoilDailyOranges = { date: todayIso, count: amount };
    const nextWallet: CoilOrangeWallet = {
      ...wallet,
      balance: wallet.balance + amount,
      lifetimeEarned: wallet.lifetimeEarned + amount,
      streakDays: 1,
      lastActiveDate: todayIso,
    };
    writeCoilDailyOranges(nextDaily);
    writeCoilOrangeWallet(nextWallet);
    set({ dailyOranges: nextDaily, wallet: nextWallet });
  },

  recordOrangeEarned: (todayIso, delta = 1) => {
    if (get().settings.themeId !== "lulu-lumei") return;
    const amount = Number.isFinite(delta) ? Math.max(1, Math.floor(delta)) : 1;
    const current = get().dailyOranges;
    const base = current.date === todayIso ? current.count : 0;
    const next: CoilDailyOranges = { date: todayIso, count: base + amount };
    const wallet = get().wallet;
    const previousDay = previousIsoDate(todayIso);
    const streakDays =
      wallet.lastActiveDate === todayIso
        ? wallet.streakDays
        : wallet.lastActiveDate !== null &&
            previousDay !== null &&
            wallet.lastActiveDate === previousDay
          ? wallet.streakDays + 1
          : 1;
    const nextWallet: CoilOrangeWallet = {
      ...wallet,
      balance: wallet.balance + amount,
      lifetimeEarned: wallet.lifetimeEarned + amount,
      streakDays,
      lastActiveDate: todayIso,
    };
    writeCoilDailyOranges(next);
    writeCoilOrangeWallet(nextWallet);
    set({ dailyOranges: next, wallet: nextWallet });
  },

  undoOrangeEarned: (todayIso) => {
    if (get().settings.themeId !== "lulu-lumei") return;
    const current = get().dailyOranges;
    const base = current.date === todayIso ? current.count : 0;
    const next: CoilDailyOranges = { date: todayIso, count: Math.max(0, base - 1) };
    const wallet = get().wallet;
    const nextWallet: CoilOrangeWallet = {
      ...wallet,
      balance: Math.max(0, wallet.balance - 1),
      lifetimeEarned: Math.max(0, wallet.lifetimeEarned - 1),
    };
    writeCoilDailyOranges(next);
    writeCoilOrangeWallet(nextWallet);
    set({ dailyOranges: next, wallet: nextWallet });
  },

  feedPartnerOrange: () => {
    const wallet = get().wallet;
    if (wallet.balance < COIL_FEED_ORANGE_COST) {
      return { ok: false, reason: "insufficient" };
    }
    const nextWallet: CoilOrangeWallet = {
      ...wallet,
      balance: Math.max(0, wallet.balance - COIL_FEED_ORANGE_COST),
      fedCount: wallet.fedCount + 1,
    };
    writeCoilOrangeWallet(nextWallet);
    set({ wallet: nextWallet });
    return { ok: true, balance: nextWallet.balance, fedCount: nextWallet.fedCount };
  },

  setFreeUnlockAll: (enabled) => {
    const current = get().collection;
    if (current.freeUnlockAll === enabled) return;
    const next: CoilStickerCollection = { ...current, freeUnlockAll: enabled };
    writeCoilStickerCollection(next);
    set({ collection: next });
  },

  drawBlindBoxSticker: () => {
    const wallet = get().wallet;
    const collection = get().collection;
    const locked = COIL_MEME_STICKER_IDS.filter((id) => !isStickerUnlocked(collection, id));
    if (locked.length === 0) return { ok: false, reason: "all_unlocked" };
    if (wallet.balance < COIL_BLIND_BOX_ORANGE_COST) {
      return { ok: false, reason: "insufficient" };
    }
    const index = Math.min(locked.length - 1, Math.floor(Math.random() * locked.length));
    const stickerId = locked[index];
    if (stickerId === undefined) return { ok: false, reason: "all_unlocked" };
    const nextWallet: CoilOrangeWallet = {
      ...wallet,
      balance: wallet.balance - COIL_BLIND_BOX_ORANGE_COST,
    };
    const nextCollection: CoilStickerCollection = {
      ...collection,
      unlockedIds: [...collection.unlockedIds, stickerId],
    };
    writeCoilOrangeWallet(nextWallet);
    writeCoilStickerCollection(nextCollection);
    set({ wallet: nextWallet, collection: nextCollection });
    return { ok: true, stickerId, remainingLocked: locked.length - 1 };
  },

  triggerBubble: (event) => {
    const state = get();
    const companion = resolveCoilCompanion(state.settings);
    if (!companion.isActive) return;
    if (state.settings.quietMode && event !== "poke") return;
    bubbleRotation += 1;
    const resolved = coilBubbleText(state.settings, event, bubbleRotation);
    if (resolved === null) return;
    clearBubbleTimer();
    bubbleSeq += 1;
    const bubble: CoilBubble = {
      id: bubbleSeq,
      text: resolved.text,
      slot: resolved.slot,
      character: companion.companionCharacter,
    };
    set({ bubble });
    bubbleTimer = setTimeout(() => {
      bubbleTimer = null;
      if (get().bubble?.id === bubble.id) set({ bubble: null });
    }, COIL_BUBBLE_DURATION_MS);
  },

  triggerReactionBubble: (input) => {
    const state = get();
    const companion = resolveCoilCompanion(state.settings);
    if (!companion.isActive) return;
    if (state.settings.quietMode && input.force !== true) return;
    if (!isCoilMemeStickerId(input.stickerId)) return;
    clearBubbleTimer();
    bubbleSeq += 1;
    const bubble: CoilBubble = {
      id: bubbleSeq,
      text: input.text,
      slot: "celebrate",
      character: companion.companionCharacter,
      stickerId: input.stickerId,
    };
    set({ bubble });
    bubbleTimer = setTimeout(() => {
      bubbleTimer = null;
      if (get().bubble?.id === bubble.id) set({ bubble: null });
    }, COIL_REACTION_BUBBLE_DURATION_MS);
  },

  setCardStamp: (cardId, stickerId) => {
    if (cardId.length === 0) return;
    const current = get().cardStamps;
    if (stickerId === null) {
      if (current[cardId] === undefined) return;
      const next = { ...current };
      delete next[cardId];
      writeCoilCardStamps(next);
      set({ cardStamps: next });
      return;
    }
    if (!isCoilMemeStickerId(stickerId) || current[cardId] === stickerId) return;
    const entries = Object.entries(current).filter(([id]) => id !== cardId);
    entries.push([cardId, stickerId]);
    const trimmed = entries.slice(Math.max(0, entries.length - COIL_CARD_STAMPS_MAX_ENTRIES));
    const next: Record<string, CoilMemeStickerId> = Object.fromEntries(trimmed);
    writeCoilCardStamps(next);
    set({ cardStamps: next });
  },

  clearCardStamps: () => {
    if (Object.keys(get().cardStamps).length === 0) return;
    writeCoilCardStamps({});
    set({ cardStamps: {} });
  },

  dismissBubble: () => {
    clearBubbleTimer();
    if (get().bubble !== null) set({ bubble: null });
  },

  setCustomSticker: async (key, dataUrl) => {
    if (!isValidCoilStickerDataUrl(dataUrl)) return false;
    set((state) => ({ customStickers: { ...state.customStickers, [key]: dataUrl } }));
    await saveCoilStickerOverride(key, dataUrl);
    return true;
  },

  clearCustomSticker: async (key) => {
    set((state) => {
      if (state.customStickers[key] === undefined) return state;
      const next = { ...state.customStickers };
      delete next[key];
      return { customStickers: next };
    });
    await deleteCoilStickerOverride(key);
  },

  clearAllCustomStickers: async () => {
    set({ customStickers: {} });
    await clearAllCoilStickerOverrides();
  },

  exportThemePack: () =>
    serializeCoilThemePack({
      settings: get().settings,
      stickers: get().customStickers,
      exportedAt: new Date().toISOString(),
    }),

  importThemePack: async (rawJson) => {
    const result = parseCoilThemePack(rawJson);
    if (!result.ok) return result;
    const pack = result.pack;
    clearBubbleTimer();
    writeCoilThemeSettings(pack.settings);
    set({ settings: pack.settings, customStickers: pack.stickers, bubble: null });
    await clearAllCoilStickerOverrides();
    for (const key of COIL_STICKER_KEYS) {
      const dataUrl = pack.stickers[key];
      if (dataUrl !== undefined) await saveCoilStickerOverride(key, dataUrl);
    }
    return { ok: true, pack };
  },
}));
