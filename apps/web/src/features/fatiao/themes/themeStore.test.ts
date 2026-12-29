import { mSource } from "gt-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { buildDefaultDispatchPrompt } from "../prompt";
import {
  coilAgentAssistCta,
  coilDispatchBubble,
  coilDragInProgressBubble,
  coilDragTodoBubble,
  coilEmptyStateTitle,
  coilDailyTitleVerdict,
  coilGraceUndoLabel,
  coilIntentLabel,
  coilOffWorkEggReply,
  coilOrangeFeedEmptyReply,
  coilOrangeFeedReply,
  coilManualOnlyNotice,
  coilQuickPlaceholder,
  coilReturnedBubble,
  coilReviewAcceptBubble,
  coilReviewReturnBubble,
  coilStageComfortReply,
  coilStageNagReply,
  coilStageOrangeRewardReply,
  coilStagePanWarningReply,
  coilStageReportDoneReply,
  coilStageSlackRequestReply,
  coilTimeOfDayGreeting,
  coilWaitingLine,
  coilWorkingHint,
  resolveCoilCompanion,
  resolveCoilDailyTitle,
  resolveCoilStageScene,
  type CoilDailyTitleInput,
  type CoilStageMetrics,
} from "./copy";
import {
  COIL_CARD_STAMP_IDS,
  COIL_MEME_CATEGORIES,
  COIL_MEME_STICKERS,
  COIL_MEME_STICKER_IDS,
  COIL_STARTER_STICKER_IDS,
  isCoilMemeStickerId,
  isStickerUnlocked,
} from "./stickerCatalog";
import {
  COIL_CARD_STAMPS_MAX_ENTRIES,
  COIL_CARD_STAMPS_STORAGE_KEY,
  COIL_LAST_GREETING_STORAGE_KEY,
  COIL_ORANGES_STORAGE_KEY,
  COIL_ORANGE_WALLET_STORAGE_KEY,
  COIL_STICKER_COLLECTION_STORAGE_KEY,
  COIL_STICKER_MAX_BYTES,
  COIL_THEME_STORAGE_KEY,
  matchStickerKeyFromFilename,
  normalizeCoilCardStamps,
  normalizeCoilOrangeWallet,
  normalizeCoilStickerCollection,
  normalizeCoilThemeSettings,
  parseCoilThemePack,
  previousIsoDate,
  readCoilCardStamps,
  readCoilLastGreetingDate,
  readCoilOrangeWallet,
  readCoilStickerCollection,
  readCoilThemeSettings,
  serializeCoilThemePack,
  writeCoilLastGreetingDate,
} from "./themePersistence";
import {
  COIL_BLIND_BOX_ORANGE_COST,
  COIL_BUBBLE_DURATION_MS,
  COIL_FEED_ORANGE_COST,
  COIL_REACTION_BUBBLE_DURATION_MS,
  useCoilThemeStore,
} from "./themeStore";
import {
  COIL_STAGE_SKINS,
  DEFAULT_COIL_ORANGE_WALLET,
  DEFAULT_COIL_THEME_SETTINGS,
  type CoilThemeSettings,
} from "./types";

const LULU_LUMEI_SETTINGS: CoilThemeSettings = {
  themeId: "lulu-lumei",
  roleId: "lumei",
  quietMode: false,
  customRoleNames: { lulu: "噜噜", lumei: "噜妹" },
  stageCollapsed: false,
  stageAlwaysAnimate: false,
  autoNagOverdue: true,
  stageSkin: "tangerine",
};

const ZERO_STAGE_METRICS: CoilStageMetrics = {
  openCount: 0,
  workingCount: 0,
  mineCount: 0,
  todayRemaining: 0,
  completedToday: 0,
  overdueCount: 0,
};

function createMemoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key: string) => entries.get(key) ?? null,
    key: (index: number) => Array.from(entries.keys())[index] ?? null,
    removeItem: (key: string) => {
      entries.delete(key);
    },
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  } as unknown as Storage;
}

const PNG_DATA_URL = `data:image/png;base64,${"A".repeat(64)}`;
const GIF_DATA_URL = `data:image/gif;base64,${"B".repeat(48)}`;
const WEBP_DATA_URL = `data:image/webp;base64,${"C".repeat(56)}`;

function resetCoilStore(settings: CoilThemeSettings = DEFAULT_COIL_THEME_SETTINGS) {
  useCoilThemeStore.setState({
    settings,
    dailyOranges: { date: "2026-12-29", count: 0 },
    wallet: { ...DEFAULT_COIL_ORANGE_WALLET },
    collection: { unlockedIds: [...COIL_STARTER_STICKER_IDS], freeUnlockAll: false },
    customStickers: {},
    cardStamps: {},
    assetsLoaded: true,
    bubble: null,
  });
}

describe("Coil theme store", () => {
  beforeEach(() => {
    useCoilThemeStore.getState().dismissBubble();
    resetCoilStore();
  });

  afterEach(() => {
    useCoilThemeStore.getState().dismissBubble();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("leaves the minimal theme copy and state untouched", () => {
    const settings = DEFAULT_COIL_THEME_SETTINGS;
    const companion = resolveCoilCompanion(settings);

    expect(companion.isActive).toBe(false);
    expect(companion.userCharacter).toBe("lumei");
    expect(companion.companionCharacter).toBe("lulu");
    expect(coilQuickPlaceholder(settings, mSource)).toBe("随手记一件事…");
    expect(coilAgentAssistCta(settings, mSource)).toBe("请 Agent 帮忙");
    expect(coilIntentLabel(settings, "research", mSource)).toBe("先调研");
    expect(coilIntentLabel(settings, "plan", mSource)).toBe("出方案");
    expect(coilIntentLabel(settings, "implement", mSource)).toBe("直接做");
    expect(coilManualOnlyNotice(settings, mSource)).toBe("已设为「仅自己处理」，不会发送给 Agent");
    expect(coilWorkingHint(settings, "implement", mSource)).toBeNull();
    expect(coilWaitingLine(settings, "action", mSource)).toBeNull();
    expect(coilWaitingLine(settings, "review", mSource)).toBeNull();
    expect(coilReturnedBubble(settings, mSource)).toBeNull();
    expect(coilGraceUndoLabel(settings, mSource)).toBeNull();
    expect(coilEmptyStateTitle(settings, "all", mSource)).toBeNull();
    expect(coilEmptyStateTitle(settings, "mine", mSource)).toBeNull();

    useCoilThemeStore.getState().triggerBubble("noted");
    expect(useCoilThemeStore.getState().bubble).toBeNull();
    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(0);
  });

  it("flips role-aware names and micro-copy between lumei and lulu", () => {
    resetCoilStore(LULU_LUMEI_SETTINGS);

    let settings = useCoilThemeStore.getState().settings;
    let companion = resolveCoilCompanion(settings);
    expect(companion.isActive).toBe(true);
    expect(companion.userCharacter).toBe("lumei");
    expect(companion.companionCharacter).toBe("lulu");
    expect(companion.userName).toBe("噜妹");
    expect(companion.companionName).toBe("噜噜");
    expect(coilQuickPlaceholder(settings, mSource)).toBe("「噜噜，帮我记一下…」");
    expect(coilAgentAssistCta(settings, mSource)).toBe("派噜噜去干活");
    expect(coilIntentLabel(settings, "research", mSource)).toBe("噜噜先去打探");
    expect(coilIntentLabel(settings, "plan", mSource)).toBe("噜噜写个方案");
    expect(coilIntentLabel(settings, "implement", mSource)).toBe("噜噜直接开干");
    expect(coilManualOnlyNotice(settings, mSource)).toBe("这件我自己来，不麻烦噜噜");
    expect(coilWorkingHint(settings, "implement", mSource)).toBe("噜噜正在敲键盘搬砖中…");
    expect(coilWorkingHint(settings, "plan", mSource)).toBe("噜噜正在认真翻资料画方案…");
    expect(coilWaitingLine(settings, "action", mSource)).toBe("噜妹！卡壳了，等你点个头才能继续");
    expect(coilWaitingLine(settings, "review", mSource)).toBe("噜噜交作业啦！快来看看合不合心意");
    expect(coilGraceUndoLabel(settings, mSource)).toBe("搞定！噜噜递来一颗小橘子 🍊 · 撤销");
    expect(coilEmptyStateTitle(settings, "today", mSource)).toBe(
      "今天的活全清光啦，一起泡会儿橘子澡吧～",
    );
    expect(coilEmptyStateTitle(settings, "mine", mSource)).toBe(
      "都清零啦！噜噜和噜妹先去贴贴歇会儿",
    );

    useCoilThemeStore.getState().toggleRole();
    settings = useCoilThemeStore.getState().settings;
    companion = resolveCoilCompanion(settings);
    expect(companion.userCharacter).toBe("lulu");
    expect(companion.companionCharacter).toBe("lumei");
    expect(companion.userName).toBe("噜噜");
    expect(companion.companionName).toBe("噜妹");
    expect(coilQuickPlaceholder(settings, mSource)).toBe("帮噜妹记一笔，别忘了…");
    expect(coilAgentAssistCta(settings, mSource)).toBe("请噜妹出马");
    expect(coilIntentLabel(settings, "plan", mSource)).toBe("噜妹写个方案");
    expect(coilManualOnlyNotice(settings, mSource)).toBe("这件我自己来，不麻烦噜妹");
    expect(coilWaitingLine(settings, "action", mSource)).toBe("噜噜，这里需要你拍板一下哦");
    expect(coilReturnedBubble(settings, mSource)).toBe("收到修改意见，噜妹这就回去改！");
    expect(coilGraceUndoLabel(settings, mSource)).toBe("搞定！噜妹递来一颗小橘子 🍊 · 撤销");

    const bubble = useCoilThemeStore.getState().bubble;
    expect(bubble?.text).toBe("噜噜乖，今天由噜妹来盯着你干活哦～");
    expect(bubble?.character).toBe("lumei");
    expect(bubble?.slot).toBe("idle");
  });

  it("substitutes custom role nicknames in copy", () => {
    resetCoilStore({
      ...LULU_LUMEI_SETTINGS,
      customRoleNames: { lulu: "土豆", lumei: "地瓜" },
    });
    const settings = useCoilThemeStore.getState().settings;
    expect(coilQuickPlaceholder(settings, mSource)).toBe("「土豆，帮我记一下…」");
    expect(coilAgentAssistCta(settings, mSource)).toBe("派土豆去干活");
    useCoilThemeStore.getState().setCustomRoleNames({ lulu: "  " });
    expect(coilQuickPlaceholder(useCoilThemeStore.getState().settings, mSource)).toBe(
      "「噜噜，帮我记一下…」",
    );
  });

  it("counts daily oranges per local date and resets on rollover", () => {
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const store = useCoilThemeStore.getState();

    store.recordOrangeEarned("2026-12-29");
    store.recordOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 2 });

    store.undoOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 1 });
    store.undoOrangeEarned("2026-12-29");
    store.undoOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 0 });

    store.recordOrangeEarned("2026-12-29");
    store.recordOrangeEarned("2026-12-30");
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-30", count: 1 });

    store.syncDailyOranges("2026-12-31");
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-31", count: 0 });
    store.recordOrangeEarned("2026-12-31");
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(1);
  });

  it("seeds starter oranges once for a fresh lulu-lumei wallet", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    useCoilThemeStore.getState().seedTodayOrangesIfFresh("2026-12-29", 3);
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 3 });
    expect(useCoilThemeStore.getState().wallet).toMatchObject({
      balance: 3,
      lifetimeEarned: 3,
      streakDays: 1,
      lastActiveDate: "2026-12-29",
    });
    expect(readCoilOrangeWallet(storage)).toMatchObject({ balance: 3, lifetimeEarned: 3 });
    expect(JSON.parse(storage.getItem(COIL_ORANGES_STORAGE_KEY) ?? "null")).toEqual({
      date: "2026-12-29",
      count: 3,
    });

    useCoilThemeStore.getState().seedTodayOrangesIfFresh("2026-12-29", 5);
    expect(useCoilThemeStore.getState().wallet.balance).toBe(3);
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(3);

    resetCoilStore(LULU_LUMEI_SETTINGS);
    useCoilThemeStore.setState({
      wallet: { ...DEFAULT_COIL_ORANGE_WALLET, lifetimeEarned: 1 },
    });
    useCoilThemeStore.getState().seedTodayOrangesIfFresh("2026-12-29", 4);
    expect(useCoilThemeStore.getState().wallet.balance).toBe(0);

    resetCoilStore(DEFAULT_COIL_THEME_SETTINGS);
    useCoilThemeStore.getState().seedTodayOrangesIfFresh("2026-12-29", 4);
    expect(useCoilThemeStore.getState().wallet).toEqual(DEFAULT_COIL_ORANGE_WALLET);

    resetCoilStore(LULU_LUMEI_SETTINGS);
    useCoilThemeStore.getState().seedTodayOrangesIfFresh("2026-12-29", 42);
    expect(useCoilThemeStore.getState().wallet.balance).toBe(10);
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(10);
  });

  it("suppresses automatic bubbles in quiet mode but still answers a poke", () => {
    resetCoilStore({ ...LULU_LUMEI_SETTINGS, quietMode: true });
    const store = useCoilThemeStore.getState();

    store.triggerBubble("noted");
    store.triggerBubble("completed");
    store.triggerBubble("returned");
    store.triggerBubble("role_switched");
    expect(useCoilThemeStore.getState().bubble).toBeNull();

    store.triggerBubble("poke");
    const pokeBubble = useCoilThemeStore.getState().bubble;
    expect(pokeBubble).not.toBeNull();
    expect(pokeBubble?.slot).toBe("celebrate");
    expect(pokeBubble?.character).toBe("lulu");

    store.setQuietMode(false);
    store.triggerBubble("noted");
    expect(useCoilThemeStore.getState().bubble?.slot).toBe("noted");
    store.setQuietMode(true);
    expect(useCoilThemeStore.getState().bubble).toBeNull();
  });

  it("auto-clears bubbles after the timeout and on theme switch", () => {
    vi.useFakeTimers();
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const store = useCoilThemeStore.getState();

    store.triggerBubble("noted");
    const first = useCoilThemeStore.getState().bubble;
    expect(first).not.toBeNull();

    vi.advanceTimersByTime(COIL_BUBBLE_DURATION_MS - 1);
    expect(useCoilThemeStore.getState().bubble?.id).toBe(first?.id);
    vi.advanceTimersByTime(1);
    expect(useCoilThemeStore.getState().bubble).toBeNull();

    store.triggerBubble("poke");
    expect(useCoilThemeStore.getState().bubble).not.toBeNull();
    store.setThemeId("minimal");
    expect(useCoilThemeStore.getState().bubble).toBeNull();
    vi.advanceTimersByTime(COIL_BUBBLE_DURATION_MS);
    expect(useCoilThemeStore.getState().bubble).toBeNull();
  });

  it("matches batch sticker filenames to the 17 slots", () => {
    expect(matchStickerKeyFromFilename("lulu-idle.png")).toBe("lulu:idle");
    expect(matchStickerKeyFromFilename("lulu_working.webp")).toBe("lulu:working");
    expect(matchStickerKeyFromFilename("lumei-waiting.png")).toBe("lumei:waiting");
    expect(matchStickerKeyFromFilename("couple-nap.png")).toBe("couple:nap");
    expect(matchStickerKeyFromFilename("噜噜-待命.png")).toBe("lulu:idle");
    expect(matchStickerKeyFromFilename("噜妹-夸夸.png")).toBe("lumei:celebrate");
    expect(matchStickerKeyFromFilename("folder/噜妹-倾听.gif")).toBe("lumei:listen");
    expect(matchStickerKeyFromFilename("LULU_CELEBRATE.PNG")).toBe("lulu:celebrate");
    expect(matchStickerKeyFromFilename("lumei-secret.webp")).toBe("lumei:secret");
    expect(matchStickerKeyFromFilename("lulu-noted.png")).toBe("lulu:noted");
    expect(matchStickerKeyFromFilename("lumei-listen.png")).toBe("lumei:listen");
    expect(matchStickerKeyFromFilename("lumei-noted.png")).toBe("lumei:noted");
    expect(matchStickerKeyFromFilename("lulu-waiting.png")).toBe("lulu:waiting");
    expect(matchStickerKeyFromFilename("lulu-celebrate.png")).toBe("lulu:celebrate");
    expect(matchStickerKeyFromFilename("lulu-nap.png")).toBe("lulu:nap");
    expect(matchStickerKeyFromFilename("lumei-idle.png")).toBe("lumei:idle");
    expect(matchStickerKeyFromFilename("lumei-working.png")).toBe("lumei:working");
    expect(matchStickerKeyFromFilename("lumei-celebrate.png")).toBe("lumei:celebrate");
    expect(matchStickerKeyFromFilename("lumei-nap.png")).toBe("lumei:nap");
    expect(matchStickerKeyFromFilename("lulu-lumei-nap.png")).toBe("couple:nap");
    expect(matchStickerKeyFromFilename("random.png")).toBeNull();
    expect(matchStickerKeyFromFilename("lulu-unknownslot.png")).toBeNull();
    expect(matchStickerKeyFromFilename("")).toBeNull();
  });

  it("serializes and parses theme packs round-trip and rejects invalid packs", () => {
    const settings: CoilThemeSettings = {
      ...LULU_LUMEI_SETTINGS,
      quietMode: true,
      customRoleNames: { lulu: "土豆", lumei: "地瓜" },
    };
    const stickers = {
      "lulu:idle": PNG_DATA_URL,
      "lumei:working": WEBP_DATA_URL,
      "couple:nap": GIF_DATA_URL,
    } as const;
    const json = serializeCoilThemePack({
      settings,
      stickers,
      exportedAt: "2026-12-29T08:00:00.000Z",
    });
    const parsed = parseCoilThemePack(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pack.kind).toBe("coil-theme-pack");
    expect(parsed.pack.schemaVersion).toBe(1);
    expect(parsed.pack.exportedAt).toBe("2026-12-29T08:00:00.000Z");
    expect(parsed.pack.settings).toEqual(settings);
    expect(parsed.pack.stickers).toEqual(stickers);

    expect(parseCoilThemePack("{")).toEqual({ ok: false, error: "invalid_json" });
    expect(parseCoilThemePack(JSON.stringify({ kind: "other" }))).toEqual({
      ok: false,
      error: "not_theme_pack",
    });
    const wrongVersion = JSON.parse(json) as Record<string, unknown>;
    wrongVersion.schemaVersion = 2;
    expect(parseCoilThemePack(JSON.stringify(wrongVersion))).toEqual({
      ok: false,
      error: "unsupported_version",
    });
    const badSticker = JSON.parse(json) as { stickers: Record<string, string> };
    badSticker.stickers["lulu:idle"] = "data:image/svg+xml;base64,AAAA";
    expect(parseCoilThemePack(JSON.stringify(badSticker))).toEqual({
      ok: false,
      error: "invalid_stickers",
    });
  });

  it("stores valid custom stickers, rejects oversized data, and imports theme packs", async () => {
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const store = useCoilThemeStore.getState();

    await expect(store.setCustomSticker("lulu:idle", "not-a-data-url")).resolves.toBe(false);
    expect(useCoilThemeStore.getState().customStickers["lulu:idle"]).toBeUndefined();

    const oversized = `data:image/png;base64,${"A".repeat(
      Math.ceil(COIL_STICKER_MAX_BYTES / 3) * 4 + 16,
    )}`;
    await expect(store.setCustomSticker("lulu:idle", oversized)).resolves.toBe(false);
    expect(useCoilThemeStore.getState().customStickers["lulu:idle"]).toBeUndefined();

    await expect(store.setCustomSticker("lulu:idle", PNG_DATA_URL)).resolves.toBe(true);
    expect(useCoilThemeStore.getState().customStickers["lulu:idle"]).toBe(PNG_DATA_URL);

    const exported = useCoilThemeStore.getState().exportThemePack();
    const importResult = await useCoilThemeStore.getState().importThemePack(exported);
    expect(importResult.ok).toBe(true);
    expect(useCoilThemeStore.getState().customStickers).toEqual({ "lulu:idle": PNG_DATA_URL });

    await useCoilThemeStore.getState().clearCustomSticker("lulu:idle");
    expect(useCoilThemeStore.getState().customStickers["lulu:idle"]).toBeUndefined();
  });

  it("builds the exact same engineering dispatch prompt regardless of active theme", () => {
    const card = {
      title: "确认接口字段",
      body: "整理字段与缺省值，并给出旧响应的处理方式。",
      acceptance: "给出字段说明和旧响应的处理方式",
      sourceRefs: [],
    } as const;
    resetCoilStore(DEFAULT_COIL_THEME_SETTINGS);
    const minimalPrompt = buildDefaultDispatchPrompt({
      card,
      intent: "implement",
      selectedSourceRefIds: [],
    });

    resetCoilStore({ ...LULU_LUMEI_SETTINGS, roleId: "lulu" });
    useCoilThemeStore.getState().setCustomRoleNames({ lulu: "土豆", lumei: "地瓜" });
    useCoilThemeStore.getState().triggerBubble("noted");
    const themedPrompt = buildDefaultDispatchPrompt({
      card,
      intent: "implement",
      selectedSourceRefIds: [],
    });

    expect(themedPrompt).toBe(minimalPrompt);
    expect(themedPrompt).not.toContain("噜噜");
    expect(themedPrompt).not.toContain("噜妹");
    expect(themedPrompt).not.toContain("土豆");
    expect(themedPrompt).not.toContain("地瓜");
  });

  it("clears transient timer state when switching themes or dismissing", () => {
    vi.useFakeTimers();
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const store = useCoilThemeStore.getState();
    store.triggerBubble("noted");
    expect(useCoilThemeStore.getState().bubble).not.toBeNull();
    store.dismissBubble();
    expect(useCoilThemeStore.getState().bubble).toBeNull();
    store.triggerBubble("poke");
    const poke = useCoilThemeStore.getState().bubble;
    store.triggerBubble("noted");
    expect(useCoilThemeStore.getState().bubble?.id).not.toBe(poke?.id);
    store.dismissBubble();
  });

  it("keeps the 36-sticker catalog and 12 card stamps intact", () => {
    expect(COIL_MEME_STICKER_IDS).toHaveLength(36);
    expect(new Set(COIL_MEME_STICKER_IDS).size).toBe(36);
    expect(Object.keys(COIL_MEME_STICKERS)).toHaveLength(36);
    for (const category of COIL_MEME_CATEGORIES) {
      const inCategory = COIL_MEME_STICKER_IDS.filter(
        (id) => COIL_MEME_STICKERS[id].category === category,
      );
      expect(inCategory).toHaveLength(6);
    }
    expect(COIL_CARD_STAMP_IDS).toHaveLength(12);
    expect(new Set(COIL_CARD_STAMP_IDS).size).toBe(12);
    for (const id of COIL_CARD_STAMP_IDS) {
      expect(isCoilMemeStickerId(id)).toBe(true);
    }
    expect(COIL_CARD_STAMP_IDS).toEqual([
      "tea-in-fire",
      "fire-write",
      "overtime-type",
      "pan-wakeup",
      "peek-watch",
      "office-fish",
      "bailan-classic",
      "can-hold-on",
      "tangerine-win",
      "bouquet-grin",
      "tears-eyes",
      "secret-shades",
    ]);
    const staticOnly = COIL_MEME_STICKER_IDS.filter((id) => !COIL_MEME_STICKERS[id].hasAnim).sort();
    expect(staticOnly).toEqual(["bailan-classic", "peek-watch", "tangerine-win", "tea-in-fire"]);
  });

  it("persists card stamps with validation, clearing and a 500-entry cap", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    useCoilThemeStore.getState().setCardStamp("card-1", "tea-in-fire");
    expect(useCoilThemeStore.getState().cardStamps).toEqual({ "card-1": "tea-in-fire" });
    expect(readCoilCardStamps(storage)).toEqual({ "card-1": "tea-in-fire" });
    expect(JSON.parse(storage.getItem(COIL_CARD_STAMPS_STORAGE_KEY) ?? "null")).toEqual({
      "card-1": "tea-in-fire",
    });

    useCoilThemeStore.getState().setCardStamp("card-1", "secret-shades");
    useCoilThemeStore.getState().setCardStamp("card-2", "peek-watch");
    expect(useCoilThemeStore.getState().cardStamps).toEqual({
      "card-1": "secret-shades",
      "card-2": "peek-watch",
    });

    useCoilThemeStore.getState().setCardStamp("card-1", null);
    expect(useCoilThemeStore.getState().cardStamps).toEqual({ "card-2": "peek-watch" });
    expect(readCoilCardStamps(storage)).toEqual({ "card-2": "peek-watch" });

    useCoilThemeStore.getState().clearCardStamps();
    expect(useCoilThemeStore.getState().cardStamps).toEqual({});
    expect(readCoilCardStamps(storage)).toEqual({});

    expect(
      normalizeCoilCardStamps({
        "": "fire-write",
        bad: "not-a-sticker",
        ok: "tangerine-win",
        number: 42,
      }),
    ).toEqual({ ok: "tangerine-win" });

    for (let index = 0; index < COIL_CARD_STAMPS_MAX_ENTRIES + 5; index += 1) {
      useCoilThemeStore.getState().setCardStamp(`bulk-${index}`, "bailan-classic");
    }
    const stamps = useCoilThemeStore.getState().cardStamps;
    expect(Object.keys(stamps)).toHaveLength(COIL_CARD_STAMPS_MAX_ENTRIES);
    expect(stamps["bulk-0"]).toBeUndefined();
    expect(stamps[`bulk-${COIL_CARD_STAMPS_MAX_ENTRIES + 4}`]).toBe("bailan-classic");
  });

  it("persists stage and auto-nag settings with backward-compatible defaults", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    expect(
      normalizeCoilThemeSettings({
        themeId: "lulu-lumei",
        roleId: "lumei",
        quietMode: false,
        customRoleNames: { lulu: "噜噜", lumei: "噜妹" },
      }),
    ).toEqual(LULU_LUMEI_SETTINGS);

    useCoilThemeStore.getState().setStageCollapsed(true);
    useCoilThemeStore.getState().setStageAlwaysAnimate(true);
    useCoilThemeStore.getState().setAutoNagOverdue(false);
    expect(useCoilThemeStore.getState().settings).toMatchObject({
      stageCollapsed: true,
      stageAlwaysAnimate: true,
      autoNagOverdue: false,
    });
    const stored = readCoilThemeSettings(storage);
    expect(stored.stageCollapsed).toBe(true);
    expect(stored.stageAlwaysAnimate).toBe(true);
    expect(stored.autoNagOverdue).toBe(false);
    expect(JSON.parse(storage.getItem(COIL_THEME_STORAGE_KEY) ?? "null")).toMatchObject({
      stageCollapsed: true,
      stageAlwaysAnimate: true,
      autoNagOverdue: false,
    });
  });

  it("awards double oranges and obeys quiet mode vs force on reaction bubbles", () => {
    vi.useFakeTimers();
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const store = useCoilThemeStore.getState();

    store.recordOrangeEarned("2026-12-29", 2);
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 2 });
    store.recordOrangeEarned("2026-12-29", 2);
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2026-12-29", count: 4 });

    store.triggerReactionBubble({ text: "大桔已定", stickerId: "tangerine-win" });
    const reaction = useCoilThemeStore.getState().bubble;
    expect(reaction).not.toBeNull();
    expect(reaction?.text).toBe("大桔已定");
    expect(reaction?.stickerId).toBe("tangerine-win");
    expect(reaction?.character).toBe("lulu");
    expect(reaction?.slot).toBe("celebrate");
    vi.advanceTimersByTime(COIL_REACTION_BUBBLE_DURATION_MS - 1);
    expect(useCoilThemeStore.getState().bubble?.id).toBe(reaction?.id);
    vi.advanceTimersByTime(1);
    expect(useCoilThemeStore.getState().bubble).toBeNull();

    store.setQuietMode(true);
    store.triggerReactionBubble({ text: "静音", stickerId: "bouquet-grin" });
    expect(useCoilThemeStore.getState().bubble).toBeNull();
    store.triggerReactionBubble({ text: "强行回应", stickerId: "bouquet-grin", force: true });
    expect(useCoilThemeStore.getState().bubble?.text).toBe("强行回应");
    expect(useCoilThemeStore.getState().bubble?.stickerId).toBe("bouquet-grin");

    resetCoilStore(DEFAULT_COIL_THEME_SETTINGS);
    useCoilThemeStore
      .getState()
      .triggerReactionBubble({ text: "极简静默", stickerId: "tangerine-win", force: true });
    expect(useCoilThemeStore.getState().bubble).toBeNull();
    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29", 2);
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(0);
  });

  it("resolves the companion stage scene by strict priority and role", () => {
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const lumeiSettings = useCoilThemeStore.getState().settings;
    const luluSettings: CoilThemeSettings = { ...LULU_LUMEI_SETTINGS, roleId: "lulu" };

    expect(
      resolveCoilStageScene(DEFAULT_COIL_THEME_SETTINGS, ZERO_STAGE_METRICS, 12, mSource),
    ).toBeNull();

    const mine = resolveCoilStageScene(
      lumeiSettings,
      { ...ZERO_STAGE_METRICS, openCount: 5, mineCount: 2, workingCount: 4, overdueCount: 3 },
      23,
      mSource,
    );
    expect(mine).toEqual({
      id: "mine",
      stickerId: "question-marks",
      text: "报告噜妹！2 件事卡着等你拍板，噜噜不敢擅自做主！",
      showMineJump: true,
    });
    expect(
      resolveCoilStageScene(
        luluSettings,
        { ...ZERO_STAGE_METRICS, openCount: 5, mineCount: 1, workingCount: 4 },
        12,
        mSource,
      ),
    ).toEqual({
      id: "mine",
      stickerId: "pan-wakeup",
      text: "平底锅已经热好了！1 条卡在「等我」，还不快去救火？",
      showMineJump: true,
    });

    expect(
      resolveCoilStageScene(
        lumeiSettings,
        { ...ZERO_STAGE_METRICS, openCount: 5, workingCount: 3, overdueCount: 2 },
        23,
        mSource,
      ),
    ).toEqual({
      id: "crunch",
      stickerId: "overtime-type",
      text: "同时肝着 3 个活！键盘都敲冒烟了，问题不大稳住！",
      showMineJump: false,
    });

    expect(
      resolveCoilStageScene(
        lumeiSettings,
        { ...ZERO_STAGE_METRICS, openCount: 5, workingCount: 2, overdueCount: 2 },
        23,
        mSource,
      ),
    ).toEqual({
      id: "working",
      stickerId: "fire-write",
      text: "噜噜头顶冒火狂肝 2 件事中，噜妹先喝口茶！",
      showMineJump: false,
    });
    expect(
      resolveCoilStageScene(
        luluSettings,
        { ...ZERO_STAGE_METRICS, openCount: 5, workingCount: 1 },
        12,
        mSource,
      ),
    ).toEqual({
      id: "working",
      stickerId: "lumei-cook",
      text: "噜妹亲自下场盯着 1 个进度条，不许趁机摸鱼！",
      showMineJump: false,
    });

    for (const hour of [22, 23, 0, 4]) {
      expect(
        resolveCoilStageScene(
          lumeiSettings,
          { ...ZERO_STAGE_METRICS, openCount: 3, overdueCount: 2 },
          hour,
          mSource,
        ),
      ).toEqual({
        id: "late",
        stickerId: "off-work-pig",
        text: "都这个点了还在卷？骑小猪下班吧，别熬坏了！",
        showMineJump: false,
      });
    }

    expect(
      resolveCoilStageScene(
        lumeiSettings,
        { ...ZERO_STAGE_METRICS, openCount: 0, overdueCount: 2 },
        12,
        mSource,
      ),
    ).toEqual({
      id: "clear",
      stickerId: "pool-shades",
      text: "活全清光啦！大桔已定，戴墨镜躺平贴贴！",
      showMineJump: false,
    });

    expect(
      resolveCoilStageScene(
        lumeiSettings,
        { ...ZERO_STAGE_METRICS, openCount: 3, overdueCount: 2 },
        21,
        mSource,
      ),
    ).toEqual({
      id: "overdue",
      stickerId: "puffy-angry",
      text: "有 2 件「今天」的活拖着发霉了哦，噜噜正暗中观察！",
      showMineJump: false,
    });

    expect(
      resolveCoilStageScene(lumeiSettings, { ...ZERO_STAGE_METRICS, openCount: 3 }, 12, mSource),
    ).toEqual({
      id: "standby",
      stickerId: "here-ping",
      text: "噜噜在呢在呢！有事随时喊我，噜妹尽管吩咐！",
      showMineJump: false,
    });
    expect(
      resolveCoilStageScene(luluSettings, { ...ZERO_STAGE_METRICS, openCount: 3 }, 12, mSource),
    ).toEqual({
      id: "standby",
      stickerId: "lumei-tea",
      text: "噜妹泡好热茶啦，噜噜慢慢来，不着急～",
      showMineJump: false,
    });
  });

  it("builds dual-role banter replies and keeps minimal copy silent", () => {
    resetCoilStore(LULU_LUMEI_SETTINGS);
    const settings = useCoilThemeStore.getState().settings;

    expect(coilDispatchBubble(settings, "implement", mSource)).toBe(
      "冲鸭！噜噜这就骑车去敲键盘，噜妹先喝口茶监工！",
    );
    expect(coilDispatchBubble(settings, "research", mSource)).toBe(
      "噜噜戴上眼镜翻资料去啦，噜妹等着验收情报！",
    );
    expect(coilDispatchBubble(settings, "plan", mSource)).toBe(
      "收到！噜噜先憋个方案，保证不糊弄噜妹！",
    );
    expect(coilReviewAcceptBubble(settings, mSource)).toBe("大桔已定！双倍橘子 +2 🍊 到账！");
    expect(coilReviewReturnBubble(settings, mSource)).toBe(
      "知道错了！泪水蒙蔽了双眼，这就回去返工！",
    );
    expect(coilDragInProgressBubble(settings, mSource)).toBe(
      "冲！开干！噜噜已经骑上小电驴冲向键盘了！",
    );
    expect(coilDragTodoBubble(settings, mSource)).toBe("又塞回待办吃灰啦？噜噜都替你着急！");

    expect(
      coilStageNagReply(settings, { ...ZERO_STAGE_METRICS, workingCount: 3 }, mSource),
    ).toEqual({
      stickerId: "overtime-type",
      text: "别催啦别催啦！噜噜同时肝着 3 个活，键盘都要冒烟了！",
    });
    expect(coilStagePanWarningReply(settings, 0.1, mSource)).toEqual({
      stickerId: "know-wrong",
      text: "知道错了噜妹！这就把键盘敲出火星子！",
    });
    expect(coilStagePanWarningReply(settings, 0.9, mSource)?.stickerId).toBe("cry-bully");
    expect(coilStageOrangeRewardReply(settings, 1, 0.1, mSource)).toEqual({
      stickerId: "bouquet-grin",
      text: "谢谢噜妹赏赐！电量瞬间充满 200%！",
    });
    expect(coilStageOrangeRewardReply(settings, 1, 0.9, mSource)?.stickerId).toBe("couple-lift");
    expect(coilStageOrangeRewardReply(settings, 0, 0.1, mSource)).toEqual({
      stickerId: "tears-eyes",
      text: "篮子里还没橘子呢，先勾掉一件再赏我嘛～",
    });
    expect(coilStageReportDoneReply(settings, 2, 0.1, mSource)).toEqual({
      stickerId: "lumei-cheer",
      text: "哇塞今天已经搞定 2 件啦！噜妹真棒，贴贴！",
    });
    expect(coilStageReportDoneReply(settings, 0, 0.1, mSource)).toEqual({
      stickerId: "pan-wakeup",
      text: "一件都还没勾就敢来交差？平底锅伺候！",
    });
    expect(
      coilStageSlackRequestReply(settings, { ...ZERO_STAGE_METRICS, mineCount: 1 }, 0.1, mSource),
    ).toEqual({
      stickerId: "pan-ride",
      text: "驳回！还有急活没清呢，给我回去搬砖！",
    });
    expect(coilStageSlackRequestReply(settings, ZERO_STAGE_METRICS, 0.1, mSource)).toEqual({
      stickerId: "office-fish",
      text: "准了！摸 5 分钟，喝口水马上回来！",
    });
    expect(coilStageSlackRequestReply(settings, ZERO_STAGE_METRICS, 0.3, mSource)?.stickerId).toBe(
      "lumei-ok",
    );
    expect(coilStageSlackRequestReply(settings, ZERO_STAGE_METRICS, 0.9, mSource)).toEqual({
      stickerId: "pan-ride",
      text: "刚干几分钟就想摸鱼？哼，生胖气了！",
    });
    expect(coilStageComfortReply(settings, 0.1, mSource)).toEqual({
      stickerId: "lumei-tea",
      text: "乖啦给你喝口热茶，问题不大，拆小一点马上搞定！",
    });
    expect(coilStageComfortReply(settings, 0.9, mSource)?.stickerId).toBe("can-hold-on");

    resetCoilStore(LULU_LUMEI_SETTINGS);
    useCoilThemeStore.getState().setThemeId("minimal");
    const minimal = useCoilThemeStore.getState().settings;
    expect(minimal.themeId).toBe("minimal");
    expect(
      resolveCoilStageScene(minimal, { ...ZERO_STAGE_METRICS, openCount: 1 }, 12, mSource),
    ).toBeNull();
    expect(coilDispatchBubble(minimal, "implement", mSource)).toBeNull();
    expect(coilReviewAcceptBubble(minimal, mSource)).toBeNull();
    expect(coilReviewReturnBubble(minimal, mSource)).toBeNull();
    expect(coilDragInProgressBubble(minimal, mSource)).toBeNull();
    expect(coilDragTodoBubble(minimal, mSource)).toBeNull();
    expect(coilStageNagReply(minimal, ZERO_STAGE_METRICS, mSource)).toBeNull();
    expect(coilStagePanWarningReply(minimal, 0, mSource)).toBeNull();
    expect(coilStageOrangeRewardReply(minimal, 1, 0, mSource)).toBeNull();
    expect(coilStageReportDoneReply(minimal, 1, 0, mSource)).toBeNull();
    expect(coilStageSlackRequestReply(minimal, ZERO_STAGE_METRICS, 0, mSource)).toBeNull();
    expect(coilStageComfortReply(minimal, 0, mSource)).toBeNull();
  });

  it("normalizes and persists the four stage skins with a tangerine fallback", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    expect(DEFAULT_COIL_THEME_SETTINGS.stageSkin).toBe("tangerine");
    expect(COIL_STAGE_SKINS).toEqual(["tangerine", "sakura", "pool", "midnight"]);
    expect(
      normalizeCoilThemeSettings({
        themeId: "lulu-lumei",
        roleId: "lumei",
        quietMode: false,
        customRoleNames: { lulu: "噜噜", lumei: "噜妹" },
      }),
    ).toEqual(LULU_LUMEI_SETTINGS);
    expect(normalizeCoilThemeSettings({ themeId: "lulu-lumei", stageSkin: "neon" }).stageSkin).toBe(
      "tangerine",
    );

    for (const skin of COIL_STAGE_SKINS) {
      useCoilThemeStore.getState().setStageSkin(skin);
      expect(useCoilThemeStore.getState().settings.stageSkin).toBe(skin);
      expect(readCoilThemeSettings(storage).stageSkin).toBe(skin);
    }
    useCoilThemeStore.getState().setStageSkin("sakura");
    expect(JSON.parse(storage.getItem(COIL_THEME_STORAGE_KEY) ?? "null")).toMatchObject({
      stageSkin: "sakura",
    });
  });

  it("unlocks an 18-sticker starter collection and supports free-unlock toggling", () => {
    expect(COIL_STARTER_STICKER_IDS).toHaveLength(18);
    expect(new Set(COIL_STARTER_STICKER_IDS).size).toBe(18);
    for (const id of COIL_STARTER_STICKER_IDS) {
      expect(isCoilMemeStickerId(id)).toBe(true);
    }
    for (const id of COIL_CARD_STAMP_IDS) {
      expect(COIL_STARTER_STICKER_IDS).toContain(id);
    }
    expect(COIL_STARTER_STICKER_IDS).toEqual([
      ...COIL_CARD_STAMP_IDS,
      "scooter-rush",
      "lumei-cook",
      "question-marks",
      "know-wrong",
      "lumei-cheer",
      "couple-cuddle",
    ]);

    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    const starter = useCoilThemeStore.getState().collection;
    expect(starter.freeUnlockAll).toBe(false);
    expect(isStickerUnlocked(starter, "tea-in-fire")).toBe(true);
    expect(isStickerUnlocked(starter, "scooter-rush")).toBe(true);
    expect(isStickerUnlocked(starter, "couple-blanket")).toBe(false);

    useCoilThemeStore.getState().setFreeUnlockAll(true);
    expect(useCoilThemeStore.getState().collection.freeUnlockAll).toBe(true);
    expect(isStickerUnlocked(useCoilThemeStore.getState().collection, "couple-blanket")).toBe(true);
    expect(readCoilStickerCollection(storage).freeUnlockAll).toBe(true);
    useCoilThemeStore.getState().setFreeUnlockAll(false);
    expect(readCoilStickerCollection(storage).freeUnlockAll).toBe(false);

    expect(
      normalizeCoilStickerCollection({
        unlockedIds: ["tea-in-fire", "couple-blanket", "couple-blanket", "nope", 7],
        freeUnlockAll: "yes",
      }),
    ).toEqual({
      unlockedIds: [...COIL_STARTER_STICKER_IDS, "couple-blanket"],
      freeUnlockAll: false,
    });
    expect(readCoilStickerCollection(null).unlockedIds).toEqual([...COIL_STARTER_STICKER_IDS]);
    storage.setItem(COIL_STICKER_COLLECTION_STORAGE_KEY, "{");
    expect(readCoilStickerCollection(storage)).toEqual({
      unlockedIds: [...COIL_STARTER_STICKER_IDS],
      freeUnlockAll: false,
    });
  });

  it("tracks wallet balance, lifetime oranges, fed count and streak across days", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().wallet).toEqual({
      balance: 1,
      lifetimeEarned: 1,
      fedCount: 0,
      streakDays: 1,
      lastActiveDate: "2026-12-29",
    });
    expect(JSON.parse(storage.getItem(COIL_ORANGE_WALLET_STORAGE_KEY) ?? "null")).toEqual(
      useCoilThemeStore.getState().wallet,
    );

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29", 2);
    expect(useCoilThemeStore.getState().wallet).toMatchObject({
      balance: 3,
      lifetimeEarned: 3,
      streakDays: 1,
      lastActiveDate: "2026-12-29",
    });

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-30");
    expect(useCoilThemeStore.getState().wallet).toMatchObject({
      balance: 4,
      lifetimeEarned: 4,
      streakDays: 2,
      lastActiveDate: "2026-12-30",
    });
    useCoilThemeStore.getState().recordOrangeEarned("2026-12-30");
    expect(useCoilThemeStore.getState().wallet.streakDays).toBe(2);

    useCoilThemeStore.getState().recordOrangeEarned("2027-01-02");
    const afterGap = useCoilThemeStore.getState().wallet;
    expect(afterGap).toMatchObject({
      balance: 6,
      lifetimeEarned: 6,
      streakDays: 1,
      lastActiveDate: "2027-01-02",
    });
    expect(readCoilOrangeWallet(storage)).toEqual(afterGap);

    for (let index = 0; index < 10; index += 1) {
      useCoilThemeStore.getState().undoOrangeEarned("2027-01-02");
    }
    expect(useCoilThemeStore.getState().dailyOranges).toEqual({ date: "2027-01-02", count: 0 });
    expect(useCoilThemeStore.getState().wallet).toEqual({
      balance: 0,
      lifetimeEarned: 0,
      fedCount: 0,
      streakDays: 1,
      lastActiveDate: "2027-01-02",
    });
    expect(readCoilOrangeWallet(storage)).toEqual(useCoilThemeStore.getState().wallet);
  });

  it("seeds the wallet from legacy daily oranges and clamps malformed wallets", () => {
    const storage = createMemoryStorage();
    storage.setItem(COIL_ORANGES_STORAGE_KEY, JSON.stringify({ date: "2026-12-29", count: 4 }));
    expect(readCoilOrangeWallet(storage)).toEqual({
      balance: 4,
      lifetimeEarned: 4,
      fedCount: 0,
      streakDays: 0,
      lastActiveDate: null,
    });

    storage.setItem(
      COIL_ORANGE_WALLET_STORAGE_KEY,
      JSON.stringify({
        balance: 7,
        lifetimeEarned: 9,
        fedCount: 2,
        streakDays: 3,
        lastActiveDate: "2026-12-29",
      }),
    );
    expect(readCoilOrangeWallet(storage)).toEqual({
      balance: 7,
      lifetimeEarned: 9,
      fedCount: 2,
      streakDays: 3,
      lastActiveDate: "2026-12-29",
    });
    expect(
      normalizeCoilOrangeWallet({
        balance: -3,
        lifetimeEarned: Number.NaN,
        fedCount: 1.9,
        streakDays: "4",
        lastActiveDate: "",
      }),
    ).toEqual({
      balance: 0,
      lifetimeEarned: 0,
      fedCount: 1,
      streakDays: 0,
      lastActiveDate: null,
    });
    storage.setItem(COIL_ORANGE_WALLET_STORAGE_KEY, "not-json");
    expect(readCoilOrangeWallet(storage)).toEqual(DEFAULT_COIL_ORANGE_WALLET);
    expect(readCoilOrangeWallet(null)).toEqual(DEFAULT_COIL_ORANGE_WALLET);

    const emptyLegacy = createMemoryStorage();
    emptyLegacy.setItem(COIL_ORANGES_STORAGE_KEY, JSON.stringify({ date: "2026-12-29", count: 0 }));
    expect(readCoilOrangeWallet(emptyLegacy)).toEqual(DEFAULT_COIL_ORANGE_WALLET);
  });

  it("feeds the partner orange and draws blind-box stickers with persistence", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    resetCoilStore(LULU_LUMEI_SETTINGS);

    expect(COIL_FEED_ORANGE_COST).toBe(1);
    expect(COIL_BLIND_BOX_ORANGE_COST).toBe(2);
    expect(useCoilThemeStore.getState().feedPartnerOrange()).toEqual({
      ok: false,
      reason: "insufficient",
    });

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().feedPartnerOrange()).toEqual({
      ok: true,
      balance: 0,
      fedCount: 1,
    });
    expect(useCoilThemeStore.getState().wallet).toMatchObject({ balance: 0, fedCount: 1 });
    expect(readCoilOrangeWallet(storage)).toMatchObject({ balance: 0, fedCount: 1 });
    expect(useCoilThemeStore.getState().feedPartnerOrange()).toEqual({
      ok: false,
      reason: "insufficient",
    });

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().drawBlindBoxSticker()).toEqual({
      ok: false,
      reason: "insufficient",
    });
    expect(useCoilThemeStore.getState().wallet.balance).toBe(1);

    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    const lockedBefore = COIL_MEME_STICKER_IDS.filter(
      (id) => !isStickerUnlocked(useCoilThemeStore.getState().collection, id),
    );
    expect(lockedBefore).toHaveLength(18);
    const draw = useCoilThemeStore.getState().drawBlindBoxSticker();
    expect(draw.ok).toBe(true);
    if (!draw.ok) return;
    expect(lockedBefore).toContain(draw.stickerId);
    expect(draw.remainingLocked).toBe(17);
    expect(useCoilThemeStore.getState().wallet.balance).toBe(0);
    expect(useCoilThemeStore.getState().collection.unlockedIds).toContain(draw.stickerId);
    expect(readCoilOrangeWallet(storage).balance).toBe(0);
    expect(readCoilStickerCollection(storage).unlockedIds).toContain(draw.stickerId);

    const remaining = COIL_MEME_STICKER_IDS.filter(
      (id) => !isStickerUnlocked(useCoilThemeStore.getState().collection, id),
    );
    expect(remaining).toHaveLength(17);
    const lastId = remaining[remaining.length - 1];
    useCoilThemeStore.setState({
      wallet: { ...useCoilThemeStore.getState().wallet, balance: 5 },
      collection: {
        unlockedIds: [...COIL_STARTER_STICKER_IDS, draw.stickerId, ...remaining.slice(0, -1)],
        freeUnlockAll: false,
      },
    });
    expect(useCoilThemeStore.getState().drawBlindBoxSticker()).toEqual({
      ok: true,
      stickerId: lastId,
      remainingLocked: 0,
    });
    expect(useCoilThemeStore.getState().wallet.balance).toBe(3);
    expect(useCoilThemeStore.getState().drawBlindBoxSticker()).toEqual({
      ok: false,
      reason: "all_unlocked",
    });
    expect(useCoilThemeStore.getState().wallet.balance).toBe(3);

    useCoilThemeStore.getState().setFreeUnlockAll(true);
    expect(useCoilThemeStore.getState().drawBlindBoxSticker()).toEqual({
      ok: false,
      reason: "all_unlocked",
    });
    expect(useCoilThemeStore.getState().wallet.balance).toBe(3);
  });

  it("persists the once-per-day greeting date and rolls ISO dates back one day", () => {
    const storage = createMemoryStorage();
    expect(readCoilLastGreetingDate(storage)).toBeNull();
    writeCoilLastGreetingDate("2026-12-29", storage);
    expect(readCoilLastGreetingDate(storage)).toBe("2026-12-29");
    expect(storage.getItem(COIL_LAST_GREETING_STORAGE_KEY)).toBe("2026-12-29");
    storage.removeItem(COIL_LAST_GREETING_STORAGE_KEY);
    expect(readCoilLastGreetingDate(storage)).toBeNull();
    expect(readCoilLastGreetingDate(null)).toBeNull();

    expect(previousIsoDate("2026-12-29")).toBe("2026-12-28");
    expect(previousIsoDate("2026-03-01")).toBe("2026-02-28");
    expect(previousIsoDate("2024-03-01")).toBe("2024-02-29");
    expect(previousIsoDate("2026-01-01")).toBe("2025-12-31");
    expect(previousIsoDate("not-a-date")).toBeNull();
    expect(previousIsoDate("2026-02-30")).toBeNull();
  });

  it("resolves all eight daily titles by strict priority", () => {
    const base: CoilDailyTitleInput = {
      completedToday: 0,
      acceptedToday: 0,
      openCount: 1,
      overdueCount: 0,
      hour: 12,
      roleId: "lumei",
    };
    const resolve = (patch: Partial<CoilDailyTitleInput>) =>
      resolveCoilDailyTitle({ ...base, ...patch }, mSource);

    expect(
      resolve({ completedToday: 1, openCount: 0, acceptedToday: 4, hour: 23, overdueCount: 3 }),
    ).toEqual({ title: "全清卷王水豚", stickerId: "pool-shades" });
    expect(resolve({ completedToday: 1, hour: 22 })).toEqual({
      title: "深夜骑猪战神",
      stickerId: "off-work-pig",
    });
    expect(resolve({ completedToday: 1, hour: 4 })).toEqual({
      title: "深夜骑猪战神",
      stickerId: "off-work-pig",
    });
    expect(resolve({ completedToday: 1, hour: 5 })).toEqual({
      title: "初露锋芒小水豚",
      stickerId: "fire-write",
    });
    expect(resolve({ acceptedToday: 2, completedToday: 1 })).toEqual({
      title: "Agent 甩手大掌柜",
      stickerId: "tangerine-win",
    });
    expect(resolve({ completedToday: 3, acceptedToday: 1 })).toEqual({
      title: "大桔已定大管家",
      stickerId: "bouquet-grin",
    });
    expect(resolve({ completedToday: 1, overdueCount: 1 })).toEqual({
      title: "平底锅幸存者",
      stickerId: "tea-in-fire",
    });
    expect(resolve({ completedToday: 1, overdueCount: 0 })).toEqual({
      title: "初露锋芒小水豚",
      stickerId: "fire-write",
    });
    expect(resolve({ completedToday: 0, overdueCount: 1 })).toEqual({
      title: "平底锅高危预警",
      stickerId: "pan-wakeup",
    });
    expect(resolve({})).toEqual({ title: "待机摸鱼小水豚", stickerId: "office-fish" });
    expect(coilDailyTitleVerdict(base, mSource).length).toBeGreaterThan(0);
  });

  it("builds feed, off-work egg and time-of-day greeting copy with minimal silence", () => {
    const settings = LULU_LUMEI_SETTINGS;
    expect(coilOrangeFeedReply(settings, 3, 0.1, mSource)).toEqual({
      stickerId: "bouquet-grin",
      text: "谢谢噜妹赏赐小橘子！已累计投喂 3 颗，电量满格！",
    });
    expect(coilOrangeFeedReply(settings, 1, 0.9, mSource)?.stickerId).toBe("blow-kiss");
    expect(coilOrangeFeedEmptyReply(settings, mSource)).toEqual({
      stickerId: "tears-eyes",
      text: "兜里还没可用橘子呢，先勾掉一件再赏我嘛～",
    });
    expect(
      coilOffWorkEggReply(settings, { completedToday: 2, openCount: 1 }, mSource)?.stickerId,
    ).toBe("off-work-pig");
    expect(
      coilOffWorkEggReply(settings, { completedToday: 0, openCount: 2 }, mSource)?.stickerId,
    ).toBe("pan-wakeup");
    expect(
      coilOffWorkEggReply(settings, { completedToday: 0, openCount: 0 }, mSource)?.stickerId,
    ).toBe("office-fish");

    expect(coilTimeOfDayGreeting(settings, 9, mSource)?.stickerId).toBe("here-ping");
    expect(coilTimeOfDayGreeting({ ...settings, roleId: "lulu" }, 9, mSource)?.stickerId).toBe(
      "lumei-tea",
    );
    expect(coilTimeOfDayGreeting(settings, 14, mSource)?.stickerId).toBe("fire-write");
    expect(coilTimeOfDayGreeting({ ...settings, roleId: "lulu" }, 14, mSource)?.stickerId).toBe(
      "office-fish",
    );
    expect(coilTimeOfDayGreeting(settings, 19, mSource)?.stickerId).toBe("off-work-pig");
    expect(coilTimeOfDayGreeting(settings, 22, mSource)?.stickerId).toBe("couple-blanket");
    expect(coilTimeOfDayGreeting(settings, 3, mSource)?.stickerId).toBe("couple-blanket");

    const minimal = DEFAULT_COIL_THEME_SETTINGS;
    expect(coilOrangeFeedReply(minimal, 1, 0, mSource)).toBeNull();
    expect(coilOrangeFeedEmptyReply(minimal, mSource)).toBeNull();
    expect(coilOffWorkEggReply(minimal, { completedToday: 1, openCount: 0 }, mSource)).toBeNull();
    expect(coilTimeOfDayGreeting(minimal, 9, mSource)).toBeNull();
    expect(coilTimeOfDayGreeting(minimal, 23, mSource)).toBeNull();
  });

  it("keeps minimal mode free of wallet, collection and greeting side effects", () => {
    resetCoilStore(DEFAULT_COIL_THEME_SETTINGS);
    useCoilThemeStore.getState().recordOrangeEarned("2026-12-29");
    useCoilThemeStore.getState().undoOrangeEarned("2026-12-29");
    expect(useCoilThemeStore.getState().dailyOranges.count).toBe(0);
    expect(useCoilThemeStore.getState().wallet).toEqual(DEFAULT_COIL_ORANGE_WALLET);
    expect(DEFAULT_COIL_THEME_SETTINGS.themeId).toBe("minimal");
    expect(resolveCoilCompanion(DEFAULT_COIL_THEME_SETTINGS).isActive).toBe(false);
  });
});
