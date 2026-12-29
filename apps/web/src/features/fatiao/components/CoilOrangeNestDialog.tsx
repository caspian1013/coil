import { msg, T, useGT, useMessages, Var, type Msg } from "gt-react";
import { CitrusIcon, LockIcon, PaletteIcon, PartyPopperIcon, ShuffleIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Switch } from "../../../components/ui/switch";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { cn } from "../../../lib/utils";
import {
  coilDailyTitleVerdict,
  coilOffWorkEggReply,
  coilOrangeFeedEmptyReply,
  coilOrangeFeedReply,
  resolveCoilCompanion,
  resolveCoilDailyTitle,
  type CoilDailyTitleInput,
  type CoilReactionCopy,
} from "../themes/copy";
import { CoilAnimatedSticker } from "../themes/CoilAnimatedSticker";
import {
  COIL_MEME_CATEGORIES,
  COIL_MEME_STICKERS,
  COIL_MEME_STICKER_IDS,
  getCoilMemeSticker,
  isStickerUnlocked,
  type CoilMemeCategory,
  type CoilMemeStickerId,
} from "../themes/stickerCatalog";
import { COIL_BLIND_BOX_ORANGE_COST, useCoilThemeStore } from "../themes/themeStore";
import { isCoilStageSkin, type CoilStageSkin } from "../themes/types";

export { resolveCoilDailyTitle } from "../themes/copy";

const SKIN_OPTIONS: ReadonlyArray<{
  readonly id: CoilStageSkin;
  readonly label: string | Msg;
  readonly swatchClassName: string;
}> = [
  { id: "tangerine", label: msg`暖橘书房`, swatchClassName: "bg-orange-400" },
  { id: "sakura", label: msg`粉甜小窝`, swatchClassName: "bg-rose-300" },
  { id: "pool", label: msg`泳池躺平`, swatchClassName: "bg-sky-400" },
  { id: "midnight", label: msg`深夜台灯`, swatchClassName: "bg-amber-700" },
];

const CATEGORY_LABELS: Readonly<Record<CoilMemeCategory, string | Msg>> = {
  work: msg`搬砖狂肝`,
  nag: msg`督工催办`,
  sorry: msg`委屈认错`,
  slack: msg`摸鱼放空`,
  celebrate: msg`夸夸庆祝`,
  couple: msg`贴贴彩蛋`,
};

type OrangeNestTab = "report" | "dex";
type DexCategoryFilter = CoilMemeCategory | "all";

const CATEGORY_OPTIONS: ReadonlyArray<{
  readonly id: DexCategoryFilter;
  readonly label: string | Msg;
}> = [
  { id: "all", label: msg`全部` },
  ...COIL_MEME_CATEGORIES.map((id) => ({ id, label: CATEGORY_LABELS[id] })),
];

function MetricTile(props: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly sub?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
      <span className="text-2xs text-muted-foreground">{props.label}</span>
      <span className="text-lg font-semibold tabular-nums text-foreground">{props.value}</span>
      {props.sub === undefined ? null : (
        <span className="truncate text-2xs text-muted-foreground">{props.sub}</span>
      )}
    </div>
  );
}

export interface CoilOrangeNestDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly completedToday: number;
  readonly acceptedToday: number;
  readonly openCount: number;
  readonly overdueCount: number;
  readonly todayOranges: number;
}

export function CoilOrangeNestDialog(props: CoilOrangeNestDialogProps) {
  const { open, onClose, completedToday, acceptedToday, openCount, overdueCount, todayOranges } =
    props;
  const gt = useGT();
  const m = useMessages();
  const settings = useCoilThemeStore((state) => state.settings);
  const wallet = useCoilThemeStore((state) => state.wallet);
  const collection = useCoilThemeStore((state) => state.collection);
  const feedPartnerOrange = useCoilThemeStore((state) => state.feedPartnerOrange);
  const drawBlindBoxSticker = useCoilThemeStore((state) => state.drawBlindBoxSticker);
  const setStageSkin = useCoilThemeStore((state) => state.setStageSkin);
  const setFreeUnlockAll = useCoilThemeStore((state) => state.setFreeUnlockAll);
  const triggerReactionBubble = useCoilThemeStore((state) => state.triggerReactionBubble);
  const [tab, setTab] = useState<OrangeNestTab>("report");
  const [category, setCategory] = useState<DexCategoryFilter>("all");
  const [heroOverride, setHeroOverride] = useState<CoilReactionCopy | null>(null);
  const [heroBurstKey, setHeroBurstKey] = useState(1);
  const [dexBurstKey, setDexBurstKey] = useState(0);
  const [revealed, setRevealed] = useState<CoilMemeStickerId | null>(null);
  const [blindBoxHint, setBlindBoxHint] = useState<string | null>(null);
  const [hour] = useState(() => new Date().getHours());

  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;

  const titleInput: CoilDailyTitleInput = {
    completedToday,
    acceptedToday,
    openCount,
    overdueCount,
    hour,
    roleId: settings.roleId,
  };
  const dailyTitle = resolveCoilDailyTitle(titleInput, m);
  const heroStickerId = heroOverride?.stickerId ?? dailyTitle.stickerId;
  const heroText = heroOverride?.text ?? coilDailyTitleVerdict(titleInput, m);
  const activeSkin = settings.stageSkin ?? "tangerine";
  const unlockedCount = COIL_MEME_STICKER_IDS.filter((id) =>
    isStickerUnlocked(collection, id),
  ).length;
  const lockedCount = COIL_MEME_STICKER_IDS.length - unlockedCount;
  const visibleStickerIds = COIL_MEME_STICKER_IDS.filter(
    (id) => category === "all" || COIL_MEME_STICKERS[id].category === category,
  );
  const revealedSticker = revealed === null ? null : getCoilMemeSticker(revealed);

  const showHeroReaction = (copy: CoilReactionCopy | null) => {
    if (copy === null) return;
    setHeroOverride(copy);
    setHeroBurstKey((value) => value + 1);
  };
  const handleFeed = () => {
    const result = feedPartnerOrange();
    if (result.ok) {
      showHeroReaction(coilOrangeFeedReply(settings, result.fedCount, Math.random(), m));
      return;
    }
    showHeroReaction(coilOrangeFeedEmptyReply(settings, m));
  };
  const handleOffWork = () => {
    showHeroReaction(coilOffWorkEggReply(settings, { completedToday, openCount }, m));
  };
  const handleDrawBlindBox = () => {
    const result = drawBlindBoxSticker();
    if (result.ok) {
      setRevealed(result.stickerId);
      setBlindBoxHint(null);
      setDexBurstKey((value) => value + 1);
      return;
    }
    if (result.reason === "insufficient") {
      const missing = Math.max(1, COIL_BLIND_BOX_ORANGE_COST - wallet.balance);
      setBlindBoxHint(m(msg`还差 ${{ count: missing }} 颗橘子，完成事项就能赚橘子`));
      return;
    }
    setBlindBoxHint(m(msg("全部 36 张表情都已解锁，随便挑着给任务卡盖章吧！")));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPopup
        className="sm:w-[min(42rem,92vw)] sm:max-w-2xl"
        data-coil-theme={settings.themeId}
        data-coil-skin={activeSkin}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <CitrusIcon aria-hidden className="size-4 text-primary" />
              <T>橘子小窝</T>
            </span>
          </DialogTitle>
          <DialogDescription>
            <T>查看今日战报、投喂搭档，还能解锁并预览 36 张动态表情包。</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <ToggleGroup
              aria-label={gt`橘子小窝页签`}
              size="sm"
              className="w-full *:flex-1"
              value={[tab]}
              onValueChange={(next) => {
                const value = next[0];
                if (value === "report" || value === "dex") setTab(value);
              }}
            >
              <Toggle value="report">
                <T>今日战报与投喂</T>
              </Toggle>
              <Toggle value="dex">
                <T>表情包图鉴 36</T>
              </Toggle>
            </ToggleGroup>

            {tab === "report" ? (
              <>
                <div className="flex flex-col gap-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card/70 to-card/40 p-4 sm:flex-row sm:items-center">
                  <div className="flex justify-center sm:justify-start">
                    <CoilAnimatedSticker
                      key={heroStickerId}
                      stickerId={heroStickerId}
                      size={84}
                      burstKey={heroBurstKey}
                      playOnHover
                      rounded="2xl"
                      className="rounded-2xl bg-background/50"
                      label={m(getCoilMemeSticker(heroStickerId).label)}
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                        <CitrusIcon aria-hidden className="size-3.5" />
                        {dailyTitle.title}
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        {m(msg`搭档：${{ name: companion.companionName }}`)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-foreground sm:text-sm">{heroText}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MetricTile label={<T>今日完成</T>} value={completedToday} />
                  <MetricTile label={<T>代理验收</T>} value={acceptedToday} />
                  <MetricTile
                    label={<T>可用橘子</T>}
                    value={
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden>🍊</span>
                        {wallet.balance}
                      </span>
                    }
                    sub={m(msg`今日 +${{ count: todayOranges }}`)}
                  />
                  <MetricTile
                    label={<T>连续开工</T>}
                    value={m(msg`${{ days: wallet.streakDays }} 天`)}
                    sub={m(msg`已投喂 ${{ count: wallet.fedCount }} 颗`)}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="default" onClick={handleFeed}>
                    <CitrusIcon aria-hidden />
                    {m(msg`投喂 ${{ name: companion.companionName }} 一颗橘子 (-1 🍊)`)}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={handleOffWork}>
                    <PartyPopperIcon aria-hidden />
                    <T>下班结算彩蛋 🐷</T>
                  </Button>
                </div>

                <section className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <PaletteIcon aria-hidden className="size-3.5 text-primary" />
                    <h3 className="text-xs font-semibold text-foreground">
                      <T>场景氛围</T>
                    </h3>
                    <span className="text-2xs text-muted-foreground">
                      <T>只影响 Coil 主题，极简模式保持不变</T>
                    </span>
                  </div>
                  <ToggleGroup
                    aria-label={gt`场景氛围`}
                    size="sm"
                    className="flex w-full flex-wrap *:flex-1"
                    value={[activeSkin]}
                    onValueChange={(next) => {
                      const value = next[0];
                      if (isCoilStageSkin(value)) setStageSkin(value);
                    }}
                  >
                    {SKIN_OPTIONS.map((option) => (
                      <Toggle key={option.id} value={option.id} className="min-w-20">
                        <span
                          aria-hidden
                          className={cn(
                            "inline-block size-2.5 rounded-full ring-1 ring-black/10",
                            option.swatchClassName,
                          )}
                        />
                        <span className="truncate">{m(option.label)}</span>
                      </Toggle>
                    ))}
                  </ToggleGroup>
                </section>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/70 p-3">
                  <div className="flex items-center gap-2">
                    <CitrusIcon aria-hidden className="size-4 text-primary" />
                    <span className="text-xs font-semibold tabular-nums text-foreground">
                      {collection.freeUnlockAll ? (
                        <T>全图鉴已开启 · 36 / 36</T>
                      ) : (
                        <T>
                          已收集 <Var>{unlockedCount}</Var> / 36
                        </T>
                      )}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="micro"
                    variant="outline"
                    disabled={lockedCount === 0}
                    onClick={handleDrawBlindBox}
                  >
                    <ShuffleIcon aria-hidden />
                    <T>抽一张盲盒 (-2 🍊)</T>
                  </Button>
                </div>

                {revealedSticker !== null ? (
                  <div
                    role="status"
                    className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3"
                  >
                    <CoilAnimatedSticker
                      key={revealedSticker.id}
                      stickerId={revealedSticker.id}
                      size={64}
                      burstKey={dexBurstKey}
                      playOnHover
                      rounded="xl"
                      className="rounded-xl bg-background/60"
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs font-semibold text-foreground">
                        {m(
                          msg`解锁新表情：${{ label: m(revealedSticker.label) }}！现在可以给任务卡盖章啦`,
                        )}
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        <T>点击任意已解锁表情可在搭档剧场预览动态效果。</T>
                      </span>
                    </div>
                  </div>
                ) : null}

                {blindBoxHint === null ? null : (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 p-2.5 text-xs text-foreground"
                  >
                    <CitrusIcon aria-hidden className="size-4 shrink-0 text-warning-foreground" />
                    <span>{blindBoxHint}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/70 p-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs font-semibold text-foreground">
                      <T>自由全解锁</T>
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      <T>开启后无需盲盒即可使用全部 36 张表情</T>
                    </span>
                  </div>
                  <Switch
                    aria-label={gt`自由全解锁`}
                    checked={collection.freeUnlockAll}
                    onCheckedChange={(checked) => setFreeUnlockAll(checked)}
                  />
                </div>

                <div
                  role="group"
                  aria-label={gt`表情分类`}
                  className="flex flex-wrap items-center gap-1"
                >
                  {CATEGORY_OPTIONS.map((option) => {
                    const active = category === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCategory(option.id)}
                        className={cn(
                          "inline-flex h-7 cursor-pointer items-center rounded-full border px-2.5 text-2xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          active
                            ? "border-primary/50 bg-primary/15 text-foreground"
                            : "border-border/60 bg-card/60 text-muted-foreground hover:bg-accent/40 hover:text-foreground",
                        )}
                      >
                        {m(option.label)}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {visibleStickerIds.map((id) => {
                    const sticker = getCoilMemeSticker(id);
                    const unlocked = isStickerUnlocked(collection, id);
                    if (!unlocked) {
                      return (
                        <div
                          key={id}
                          className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-dashed border-border/60 bg-muted/20 p-1.5"
                        >
                          <span
                            aria-hidden
                            className="flex items-center justify-center rounded-xl bg-muted/40 text-muted-foreground/70"
                            style={{ width: 72, height: 72 }}
                          >
                            <LockIcon className="size-5" />
                          </span>
                          <span className="text-2xs font-medium text-muted-foreground">???</span>
                          <span className="text-2xs text-muted-foreground/70">
                            <T>抽盲盒解锁</T>
                          </span>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-label={m(sticker.label)}
                        onClick={() =>
                          triggerReactionBubble({
                            stickerId: id,
                            text: m(sticker.label),
                            force: true,
                          })
                        }
                        className="group flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl border border-border/50 bg-card/60 p-1.5 outline-none transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <span className="relative inline-flex items-center justify-center rounded-xl bg-muted/25 p-0.5">
                          <CoilAnimatedSticker stickerId={id} size={72} playOnHover rounded="xl" />
                          {sticker.hasAnim ? (
                            <span
                              aria-hidden
                              className="absolute end-1 top-1 inline-flex items-center gap-0.5 rounded bg-primary px-1 text-2xs font-semibold uppercase leading-tight text-primary-foreground"
                            >
                              GIF
                            </span>
                          ) : null}
                        </span>
                        <span className="w-full truncate text-center text-2xs font-medium text-foreground">
                          {m(sticker.label)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
