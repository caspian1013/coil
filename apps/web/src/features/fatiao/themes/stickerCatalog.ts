import { msg, type Msg } from "gt-react";

import type { CoilStickerCollection } from "./types";

export type CoilMemeCategory = "work" | "nag" | "sorry" | "slack" | "celebrate" | "couple";

export type CoilMemeStickerId =
  | "fire-write"
  | "overtime-type"
  | "scooter-rush"
  | "study-glasses"
  | "lumei-cook"
  | "tea-in-fire"
  | "pan-wakeup"
  | "pan-ride"
  | "call-me"
  | "question-marks"
  | "puffy-angry"
  | "here-ping"
  | "know-wrong"
  | "tears-eyes"
  | "can-hold-on"
  | "dont-listen"
  | "cry-bully"
  | "phone-wait"
  | "office-fish"
  | "off-work-pig"
  | "beach-orange"
  | "bubble-bath"
  | "pool-shades"
  | "bailan-classic"
  | "bouquet-grin"
  | "lumei-cheer"
  | "tangerine-win"
  | "lumei-tea"
  | "lumei-ok"
  | "blow-kiss"
  | "couple-cuddle"
  | "couple-lift"
  | "couple-blanket"
  | "couple-sleep"
  | "secret-shades"
  | "peek-watch";

export interface CoilMemeSticker {
  readonly id: CoilMemeStickerId;
  readonly category: CoilMemeCategory;
  readonly label: string | Msg;
  readonly hasAnim: boolean;
}

export const COIL_MEME_CATEGORIES: ReadonlyArray<CoilMemeCategory> = [
  "work",
  "nag",
  "sorry",
  "slack",
  "celebrate",
  "couple",
];

export const COIL_MEME_STICKERS: Readonly<Record<CoilMemeStickerId, CoilMemeSticker>> = {
  "fire-write": {
    id: "fire-write",
    category: "work",
    label: msg`顶火苗狂写`,
    hasAnim: true,
  },
  "overtime-type": {
    id: "overtime-type",
    category: "work",
    label: msg`加班狂肝`,
    hasAnim: true,
  },
  "scooter-rush": {
    id: "scooter-rush",
    category: "work",
    label: msg`骑车冲锋`,
    hasAnim: true,
  },
  "study-glasses": {
    id: "study-glasses",
    category: "work",
    label: msg`翻书调研`,
    hasAnim: true,
  },
  "lumei-cook": {
    id: "lumei-cook",
    category: "work",
    label: msg`噜妹出马`,
    hasAnim: true,
  },
  "tea-in-fire": {
    id: "tea-in-fire",
    category: "work",
    label: msg`问题不大`,
    hasAnim: false,
  },
  "pan-wakeup": {
    id: "pan-wakeup",
    category: "nag",
    label: msg`平底锅警告`,
    hasAnim: true,
  },
  "pan-ride": {
    id: "pan-ride",
    category: "nag",
    label: msg`平底锅骑脸`,
    hasAnim: true,
  },
  "call-me": {
    id: "call-me",
    category: "nag",
    label: msg`快接电话`,
    hasAnim: true,
  },
  "question-marks": {
    id: "question-marks",
    category: "nag",
    label: msg`满头问号`,
    hasAnim: true,
  },
  "puffy-angry": {
    id: "puffy-angry",
    category: "nag",
    label: msg`生胖气了`,
    hasAnim: true,
  },
  "here-ping": {
    id: "here-ping",
    category: "nag",
    label: msg`在吗？？`,
    hasAnim: true,
  },
  "know-wrong": {
    id: "know-wrong",
    category: "sorry",
    label: msg`知道错了`,
    hasAnim: true,
  },
  "tears-eyes": {
    id: "tears-eyes",
    category: "sorry",
    label: msg`泪水蒙蔽`,
    hasAnim: true,
  },
  "can-hold-on": {
    id: "can-hold-on",
    category: "sorry",
    label: msg`但我能坚持`,
    hasAnim: true,
  },
  "dont-listen": {
    id: "dont-listen",
    category: "sorry",
    label: msg`我不听`,
    hasAnim: true,
  },
  "cry-bully": {
    id: "cry-bully",
    category: "sorry",
    label: msg`你欺负人`,
    hasAnim: true,
  },
  "phone-wait": {
    id: "phone-wait",
    category: "sorry",
    label: msg`熬夜等消息`,
    hasAnim: true,
  },
  "office-fish": {
    id: "office-fish",
    category: "slack",
    label: msg`上班摸鱼`,
    hasAnim: true,
  },
  "off-work-pig": {
    id: "off-work-pig",
    category: "slack",
    label: msg`下班骑猪`,
    hasAnim: true,
  },
  "beach-orange": {
    id: "beach-orange",
    category: "slack",
    label: msg`肚皮顶橘子`,
    hasAnim: true,
  },
  "bubble-bath": {
    id: "bubble-bath",
    category: "slack",
    label: msg`泡泡浴`,
    hasAnim: true,
  },
  "pool-shades": {
    id: "pool-shades",
    category: "slack",
    label: msg`泳池墨镜`,
    hasAnim: true,
  },
  "bailan-classic": {
    id: "bailan-classic",
    category: "slack",
    label: msg`摆烂`,
    hasAnim: false,
  },
  "bouquet-grin": {
    id: "bouquet-grin",
    category: "celebrate",
    label: msg`捧花求夸`,
    hasAnim: true,
  },
  "lumei-cheer": {
    id: "lumei-cheer",
    category: "celebrate",
    label: msg`张手夸夸`,
    hasAnim: true,
  },
  "tangerine-win": {
    id: "tangerine-win",
    category: "celebrate",
    label: msg`大桔已定`,
    hasAnim: false,
  },
  "lumei-tea": {
    id: "lumei-tea",
    category: "celebrate",
    label: msg`给你喝热茶`,
    hasAnim: true,
  },
  "lumei-ok": {
    id: "lumei-ok",
    category: "celebrate",
    label: msg`好的收到`,
    hasAnim: true,
  },
  "blow-kiss": {
    id: "blow-kiss",
    category: "celebrate",
    label: msg`玫瑰飞吻`,
    hasAnim: true,
  },
  "couple-cuddle": {
    id: "couple-cuddle",
    category: "couple",
    label: msg`闭眼贴贴`,
    hasAnim: true,
  },
  "couple-lift": {
    id: "couple-lift",
    category: "couple",
    label: msg`开心举高高`,
    hasAnim: true,
  },
  "couple-blanket": {
    id: "couple-blanket",
    category: "couple",
    label: msg`盖被别着凉`,
    hasAnim: true,
  },
  "couple-sleep": {
    id: "couple-sleep",
    category: "couple",
    label: msg`双人盖被睡`,
    hasAnim: true,
  },
  "secret-shades": {
    id: "secret-shades",
    category: "couple",
    label: msg`粉墨镜保密`,
    hasAnim: true,
  },
  "peek-watch": {
    id: "peek-watch",
    category: "couple",
    label: msg`暗中观察`,
    hasAnim: false,
  },
};

export const COIL_MEME_STICKER_IDS: ReadonlyArray<CoilMemeStickerId> = [
  "fire-write",
  "overtime-type",
  "scooter-rush",
  "study-glasses",
  "lumei-cook",
  "tea-in-fire",
  "pan-wakeup",
  "pan-ride",
  "call-me",
  "question-marks",
  "puffy-angry",
  "here-ping",
  "know-wrong",
  "tears-eyes",
  "can-hold-on",
  "dont-listen",
  "cry-bully",
  "phone-wait",
  "office-fish",
  "off-work-pig",
  "beach-orange",
  "bubble-bath",
  "pool-shades",
  "bailan-classic",
  "bouquet-grin",
  "lumei-cheer",
  "tangerine-win",
  "lumei-tea",
  "lumei-ok",
  "blow-kiss",
  "couple-cuddle",
  "couple-lift",
  "couple-blanket",
  "couple-sleep",
  "secret-shades",
  "peek-watch",
];

export const COIL_CARD_STAMP_IDS: ReadonlyArray<CoilMemeStickerId> = [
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
];

export const COIL_STARTER_STICKER_IDS: ReadonlyArray<CoilMemeStickerId> = [
  ...COIL_CARD_STAMP_IDS,
  "scooter-rush",
  "lumei-cook",
  "question-marks",
  "know-wrong",
  "lumei-cheer",
  "couple-cuddle",
];

const COIL_MEME_STICKER_ID_SET: ReadonlySet<string> = new Set(COIL_MEME_STICKER_IDS);

export function isCoilMemeStickerId(value: string): value is CoilMemeStickerId {
  return COIL_MEME_STICKER_ID_SET.has(value);
}

export function isStickerUnlocked(
  collection: CoilStickerCollection,
  stickerId: CoilMemeStickerId,
): boolean {
  return collection.freeUnlockAll || collection.unlockedIds.includes(stickerId);
}

export function getCoilMemeSticker(id: CoilMemeStickerId): CoilMemeSticker {
  return COIL_MEME_STICKERS[id];
}

type StickerModule = { readonly default: string };

const stickerModules = import.meta.glob<StickerModule>("./assets/stickers/*.webp");
const posterCache = new Map<CoilMemeStickerId, string>();
const animCache = new Map<CoilMemeStickerId, string>();
const posterInflight = new Map<CoilMemeStickerId, Promise<string | null>>();
const animInflight = new Map<CoilMemeStickerId, Promise<string | null>>();

function stickerModulePath(id: CoilMemeStickerId, anim: boolean): string {
  return `./assets/stickers/${id}${anim ? ".anim" : ""}.webp`;
}

function loadStickerAsset(
  cache: Map<CoilMemeStickerId, string>,
  inflight: Map<CoilMemeStickerId, Promise<string | null>>,
  id: CoilMemeStickerId,
  anim: boolean,
): Promise<string | null> {
  const cached = cache.get(id);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(id);
  if (pending !== undefined) return pending;
  const loader = stickerModules[stickerModulePath(id, anim)];
  if (loader === undefined) return Promise.resolve(null);
  const promise = loader()
    .then((module) => {
      const url = module.default;
      if (typeof url === "string" && url.length > 0) {
        cache.set(id, url);
        return url;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(id);
    });
  inflight.set(id, promise);
  return promise;
}

export function loadStickerPoster(id: CoilMemeStickerId): Promise<string | null> {
  return loadStickerAsset(posterCache, posterInflight, id, false);
}

export function loadStickerAnim(id: CoilMemeStickerId): Promise<string | null> {
  if (!COIL_MEME_STICKERS[id].hasAnim) return Promise.resolve(null);
  return loadStickerAsset(animCache, animInflight, id, true);
}

export function getCachedStickerPoster(id: CoilMemeStickerId): string | null {
  return posterCache.get(id) ?? null;
}

export function getCachedStickerAnim(id: CoilMemeStickerId): string | null {
  return animCache.get(id) ?? null;
}
