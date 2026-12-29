import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardListIcon,
  Settings2Icon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/button";
import {
  coilOrangeFeedEmptyReply,
  coilOrangeFeedReply,
  coilPokeQuotes,
  coilStageComfortReply,
  coilStageNagReply,
  coilStagePanWarningReply,
  coilStageReportDoneReply,
  coilStageSlackRequestReply,
  resolveCoilCompanion,
  resolveCoilStageScene,
  type CoilReactionCopy,
  type CoilStageMetrics,
} from "../themes/copy";
import { CoilAnimatedSticker } from "../themes/CoilAnimatedSticker";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { getCoilMemeSticker, type CoilMemeStickerId } from "../themes/stickerCatalog";
import { useCoilThemeStore } from "../themes/themeStore";

export { resolveCoilStageScene } from "../themes/copy";

export interface CoilCompanionStageProps {
  readonly openCount: number;
  readonly workingCount: number;
  readonly mineCount: number;
  readonly todayRemaining: number;
  readonly completedToday: number;
  readonly overdueCount: number;
  readonly onJumpMine: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenOrangeNest: () => void;
}

const LULU_POKE_STICKERS: ReadonlyArray<CoilMemeStickerId> = [
  "here-ping",
  "fire-write",
  "overtime-type",
  "question-marks",
];

const LUMEI_POKE_STICKERS: ReadonlyArray<CoilMemeStickerId> = [
  "lumei-tea",
  "puffy-angry",
  "pan-wakeup",
  "lumei-ok",
];

function randomRoll(): number {
  return Math.random();
}

function randomIndex(length: number): number {
  return Math.floor(Math.random() * length);
}

export function CoilCompanionStage(props: CoilCompanionStageProps) {
  const gt = useGT();
  const m = useMessages();
  const settings = useCoilThemeStore((state) => state.settings);
  const triggerReactionBubble = useCoilThemeStore((state) => state.triggerReactionBubble);
  const feedPartnerOrange = useCoilThemeStore((state) => state.feedPartnerOrange);
  const setStageCollapsed = useCoilThemeStore((state) => state.setStageCollapsed);
  const [clickBurstKey, setClickBurstKey] = useState(1);
  const [hour, setHour] = useState(() => new Date().getHours());
  const [stageOverride, setStageOverride] = useState<{
    readonly id: number;
    readonly stickerId: CoilMemeStickerId;
    readonly text: string;
  } | null>(null);
  const overrideSeqRef = useRef(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes the time-of-day scene when a long-lived window regains focus
  useEffect(() => {
    const syncHour = () => {
      if (document.visibilityState === "hidden") return;
      const nextHour = new Date().getHours();
      setHour((current) => (current === nextHour ? current : nextHour));
    };
    window.addEventListener("focus", syncHour);
    document.addEventListener("visibilitychange", syncHour);
    return () => {
      window.removeEventListener("focus", syncHour);
      document.removeEventListener("visibilitychange", syncHour);
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- expires the temporary 4s in-place stage reaction override
  useEffect(() => {
    if (stageOverride === null) return;
    const overrideId = stageOverride.id;
    const timer = window.setTimeout(() => {
      setStageOverride((current) => (current?.id === overrideId ? null : current));
    }, 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [stageOverride]);

  const companion = resolveCoilCompanion(settings);
  const metrics: CoilStageMetrics = {
    openCount: props.openCount,
    workingCount: props.workingCount,
    mineCount: props.mineCount,
    todayRemaining: props.todayRemaining,
    completedToday: props.completedToday,
    overdueCount: props.overdueCount,
  };
  const scene = resolveCoilStageScene(settings, metrics, hour, m);
  if (!companion.isActive || scene === null) return null;

  const fireReaction = (reply: CoilReactionCopy | null) => {
    if (reply === null) return;
    overrideSeqRef.current += 1;
    setStageOverride({
      id: overrideSeqRef.current,
      stickerId: reply.stickerId,
      text: reply.text,
    });
    setClickBurstKey((value) => value + 1);
    if (settings.stageCollapsed === true) {
      triggerReactionBubble({ text: reply.text, stickerId: reply.stickerId, force: true });
    }
  };
  const handleStagePoke = () => {
    const quotes = coilPokeQuotes(settings, m);
    const quote = quotes[randomIndex(quotes.length)] ?? m(msg`在呢在呢！`);
    const pool = companion.companionCharacter === "lulu" ? LULU_POKE_STICKERS : LUMEI_POKE_STICKERS;
    const stickerId = pool[randomIndex(pool.length)] ?? "here-ping";
    fireReaction({ text: quote, stickerId });
  };
  const displayStickerId = stageOverride?.stickerId ?? scene.stickerId;
  const displayText = stageOverride?.text ?? scene.text;
  const displayKey = stageOverride === null ? scene.id : `override-${stageOverride.id}`;
  const overridden = stageOverride !== null;
  const handleNag = () => fireReaction(coilStageNagReply(settings, metrics, m));
  const handlePanWarning = () => fireReaction(coilStagePanWarningReply(settings, randomRoll(), m));
  const handleRewardOrange = () => {
    const result = feedPartnerOrange();
    if (result.ok) {
      fireReaction(coilOrangeFeedReply(settings, result.fedCount, randomRoll(), m));
      return;
    }
    fireReaction(coilOrangeFeedEmptyReply(settings, m));
  };
  const handleReportDone = () =>
    fireReaction(coilStageReportDoneReply(settings, props.completedToday, randomRoll(), m));
  const handleRequestSlack = () =>
    fireReaction(coilStageSlackRequestReply(settings, metrics, randomRoll(), m));
  const handleCry = () => fireReaction(coilStageComfortReply(settings, randomRoll(), m));

  if (settings.stageCollapsed === true) {
    return (
      <section
        aria-label={gt`双人互怼剧场`}
        className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/65 px-2.5 py-1.5"
        data-coil-stage={scene.id}
        data-coil-stage-collapsed="true"
      >
        <CoilCompanionAvatar character={companion.companionCharacter} slot="idle" size={24} />
        <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground sm:text-xs">
          {displayText}
        </span>
        <Button
          size="icon-micro"
          variant="ghost-muted"
          aria-label={gt`今日战报`}
          onClick={props.onOpenOrangeNest}
        >
          <ClipboardListIcon aria-hidden />
        </Button>
        <Button
          size="micro"
          variant="ghost-muted"
          aria-label={gt`展开剧场`}
          onClick={() => setStageCollapsed(false)}
        >
          <ChevronDownIcon aria-hidden />
          <T>展开</T>
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-label={gt`双人互怼剧场`}
      className="rounded-2xl border border-border/60 bg-card/70 p-2.5 shadow-2xs"
      data-coil-stage={scene.id}
      data-coil-stage-collapsed="false"
    >
      <div className="flex items-start gap-3">
        <CoilAnimatedSticker
          key={displayKey}
          stickerId={displayStickerId}
          size={76}
          loop={settings.stageAlwaysAnimate === true || overridden}
          burstKey={overridden ? clickBurstKey : 0}
          playOnHover
          rounded="2xl"
          label={m(getCoilMemeSticker(displayStickerId).label)}
          onClick={handleStagePoke}
          className="rounded-2xl bg-muted/20"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words pt-0.5 text-xs leading-relaxed text-foreground sm:text-sm">
              {displayText}
            </p>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                size="icon-micro"
                variant="ghost-muted"
                aria-label={gt`剧场设置`}
                onClick={props.onOpenSettings}
              >
                <Settings2Icon aria-hidden />
              </Button>
              <Button
                size="micro"
                variant="ghost-muted"
                aria-label={gt`收起剧场`}
                onClick={() => setStageCollapsed(true)}
              >
                <ChevronUpIcon aria-hidden />
                <T>收起</T>
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {settings.roleId === "lumei" ? (
              <>
                <Button size="micro" variant="outline" onClick={handleNag}>
                  {m(msg`催一下${{ name: companion.companionName }}`)}
                </Button>
                <Button size="micro" variant="outline" onClick={handlePanWarning}>
                  <T>平底锅警告</T>
                </Button>
                <Button size="micro" variant="outline" onClick={handleRewardOrange}>
                  <T>赏颗橘子 🍊</T>
                </Button>
              </>
            ) : (
              <>
                <Button size="micro" variant="outline" onClick={handleReportDone}>
                  {m(msg`向${{ name: companion.companionName }}交差`)}
                </Button>
                <Button size="micro" variant="outline" onClick={handleRequestSlack}>
                  <T>申请摸鱼 5 分钟</T>
                </Button>
                <Button size="micro" variant="outline" onClick={handleCry}>
                  <T>哭哭太难了</T>
                </Button>
              </>
            )}
            {scene.showMineJump ? (
              <Button size="micro" variant="secondary" onClick={props.onJumpMine}>
                <T>去「等我」救火</T>
                <ArrowRightIcon aria-hidden />
              </Button>
            ) : null}
            <Button size="micro" variant="ghost-muted" onClick={props.onOpenOrangeNest}>
              <ClipboardListIcon aria-hidden />
              <T>今日战报</T>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
