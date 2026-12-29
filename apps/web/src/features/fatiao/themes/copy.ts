import type { FatiaoIntent } from "@t3tools/shared/fatiaoStorage";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "../../../i18n/messages";
import type { CoilMemeStickerId } from "./stickerCatalog";
import {
  DEFAULT_COIL_ROLE_NAMES,
  type CoilCharacterId,
  type CoilRoleId,
  type CoilThemeSettings,
} from "./types";

export type CoilBubbleEvent = "noted" | "completed" | "returned" | "poke" | "role_switched";

export interface ResolvedCoilCompanion {
  readonly isActive: boolean;
  readonly userCharacter: CoilCharacterId;
  readonly companionCharacter: CoilCharacterId;
  readonly userName: string;
  readonly companionName: string;
  readonly luluName: string;
  readonly lumeiName: string;
}

export function resolveCoilCompanion(settings: CoilThemeSettings): ResolvedCoilCompanion {
  const userCharacter: CoilCharacterId = settings.roleId === "lulu" ? "lulu" : "lumei";
  const companionCharacter: CoilCharacterId = userCharacter === "lulu" ? "lumei" : "lulu";
  const luluName = settings.customRoleNames.lulu.trim() || DEFAULT_COIL_ROLE_NAMES.lulu;
  const lumeiName = settings.customRoleNames.lumei.trim() || DEFAULT_COIL_ROLE_NAMES.lumei;
  const names: Readonly<Record<CoilCharacterId, string>> = {
    lulu: luluName,
    lumei: lumeiName,
  };
  return {
    isActive: settings.themeId === "lulu-lumei",
    userCharacter,
    companionCharacter,
    userName: names[userCharacter],
    companionName: names[companionCharacter],
    luluName,
    lumeiName,
  };
}

export function coilQuickPlaceholder(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return resolve(msg("随手记一件事…"));
  return companion.userCharacter === "lumei"
    ? resolve(msg`「${{ name: companion.companionName }}，帮我记一下…」`)
    : resolve(msg`帮${{ name: companion.companionName }}记一笔，别忘了…`);
}

export function coilNotedReplies(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): ReadonlyArray<string> {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return [resolve(msg("已完成"))];
  const { userName, companionName, companionCharacter } = companion;
  if (companionCharacter === "lulu") {
    return [
      resolve(msg("收到！小本本记稳了")),
      resolve(msg`好嘞${{ name: userName }}，绝对忘不了`),
      resolve(msg("记好啦，等会儿提醒你")),
      resolve(msg("已写进小本本，一个标点都没漏")),
      resolve(msg("放心，记性比橘子还靠谱")),
      resolve(msg("收到收到，这就去搬小板凳盯着它")),
    ];
  }
  return [
    resolve(msg("收到啦～这笔记稳稳的")),
    resolve(msg`好嘞${{ name: userName }}，绝对忘不了`),
    resolve(msg("记好啦，等会儿提醒你")),
    resolve(msg("已写进小本本，一个标点都没漏")),
    resolve(msg`放心吧，${{ name: companionName }}的小本本从不掉链子`),
    resolve(msg("记下啦，回头帮你盯紧点")),
  ];
}

export function coilPokeQuotes(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): ReadonlyArray<string> {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return [];
  const { companionCharacter, userName, companionName } = companion;
  if (companionCharacter === "lulu") {
    return [
      resolve(msg`在的在的！${{ name: companionName }}真没摸鱼，就偷看了一眼橘子`),
      resolve(msg`戳我干嘛，${{ name: companionName }}的键盘还冒着火星子呢`),
      resolve(msg`报告${{ user: userName }}！${{ name: companionName }}正在认真搬砖，拒绝摸鱼诱惑`),
      resolve(msg`别戳啦别戳啦，再戳${{ name: companionName }}就要骑小猪下班了`),
      resolve(msg`${{ name: companionName }}正盯着进度条呢，它敢不动我就跟它急`),
      resolve(msg`收到信号！${{ name: companionName }}电量 99%，随时准备开干`),
      resolve(msg`再戳一下，${{ name: companionName }}就给你表演键盘敲出火星子`),
      resolve(msg`别催别催，${{ name: companionName }}的脑袋正在高速运转中`),
    ];
  }
  return [
    resolve(msg`戳什么戳，${{ name: companionName }}正端着热茶监工呢`),
    resolve(msg`${{ user: userName }}不好好干活，小心${{ name: companionName }}的平底锅`),
    resolve(msg`在呢在呢，${{ name: companionName }}盯着你呢，别想摸鱼`),
    resolve(msg`再戳一下，${{ name: companionName }}就扣你一颗小橘子`),
    resolve(msg`哼，${{ user: userName }}是不是又卡壳了？快说，${{ name: companionName }}给你撑腰`),
    resolve(msg`${{ name: companionName }}在泡热茶呢，顺便帮你盯着进度条`),
    resolve(msg`${{ user: userName }}乖乖干活，${{ name: companionName }}在旁边给你加油`),
    resolve(msg`别闹，${{ name: companionName }}正在认真监督，平底锅已就位`),
  ];
}

export function coilRoleSwitchedGreeting(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return "";
  return companion.userCharacter === "lumei"
    ? resolve(
        msg`报告${{ user: companion.userName }}，${{ companion: companion.companionName }}已上线听候差遣！`,
      )
    : resolve(
        msg`${{ user: companion.userName }}乖，今天由${{ companion: companion.companionName }}来盯着你干活哦～`,
      );
}

export function coilCompletedBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return companion.userCharacter === "lumei"
    ? resolve(msg`搞定啦！奖励${{ name: companion.userName }}一颗小橘子 🍊`)
    : resolve(msg`完成～${{ name: companion.userName }}真棒，贴贴！`);
}

export function coilReturnedBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return resolve(msg`收到修改意见，${{ name: companion.companionName }}这就回去改！`);
}

export function coilBubbleText(
  settings: CoilThemeSettings,
  event: CoilBubbleEvent,
  rotation: number,
  resolve: MessageResolver = mSource,
): { readonly text: string; readonly slot: "noted" | "celebrate" | "working" | "idle" } | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  switch (event) {
    case "noted": {
      const replies = coilNotedReplies(settings, resolve);
      return {
        text: replies[rotation % replies.length] ?? resolve(msg("收到！小本本记稳了")),
        slot: "noted",
      };
    }
    case "completed": {
      const text = coilCompletedBubble(settings, resolve);
      return text === null ? null : { text, slot: "celebrate" };
    }
    case "returned": {
      const text = coilReturnedBubble(settings, resolve);
      return text === null ? null : { text, slot: "working" };
    }
    case "poke": {
      const quotes = coilPokeQuotes(settings, resolve);
      const text = quotes[rotation % quotes.length];
      return text === undefined ? null : { text, slot: "celebrate" };
    }
    case "role_switched":
      return { text: coilRoleSwitchedGreeting(settings, resolve), slot: "idle" };
  }
}

export function coilAgentAssistCta(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return resolve(msg("请 Agent 帮忙"));
  return companion.companionCharacter === "lulu"
    ? resolve(msg`派${{ name: companion.companionName }}去干活`)
    : resolve(msg`请${{ name: companion.companionName }}出马`);
}

export function coilIntentLabel(
  settings: CoilThemeSettings,
  intent: FatiaoIntent,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) {
    if (intent === "research") return resolve(msg("先调研"));
    if (intent === "plan") return resolve(msg("出方案"));
    return resolve(msg("直接做"));
  }
  if (intent === "research") return resolve(msg`${{ name: companion.companionName }}先去打探`);
  if (intent === "plan") return resolve(msg`${{ name: companion.companionName }}写个方案`);
  return resolve(msg`${{ name: companion.companionName }}直接开干`);
}

export function coilManualOnlyNotice(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return resolve(msg("已设为「仅自己处理」，不会发送给 Agent"));
  return resolve(msg`这件我自己来，不麻烦${{ name: companion.companionName }}`);
}

export function coilWorkingHint(
  settings: CoilThemeSettings,
  intent: FatiaoIntent | null,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return intent === "implement"
    ? resolve(msg`${{ name: companion.companionName }}正在敲键盘搬砖中…`)
    : resolve(msg`${{ name: companion.companionName }}正在认真翻资料画方案…`);
}

export function coilWaitingLine(
  settings: CoilThemeSettings,
  group: "action" | "review",
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (group === "review") {
    return resolve(msg`${{ name: companion.companionName }}交作业啦！快来看看合不合心意`);
  }
  return companion.companionCharacter === "lulu"
    ? resolve(msg`${{ name: companion.userName }}！卡壳了，等你点个头才能继续`)
    : resolve(msg`${{ name: companion.userName }}，这里需要你拍板一下哦`);
}

export function coilGraceUndoLabel(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return resolve(msg`搞定！${{ name: companion.companionName }}递来一颗小橘子 🍊 · 撤销`);
}

export function coilEmptyStateTitle(
  settings: CoilThemeSettings,
  kind: "all" | "today" | "mine",
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (kind === "mine") {
    return resolve(
      msg`都清零啦！${{ lulu: companion.luluName }}和${{ lumei: companion.lumeiName }}先去贴贴歇会儿`,
    );
  }
  return resolve(msg("今天的活全清光啦，一起泡会儿橘子澡吧～"));
}

export function coilCompanionStatusLabel(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return resolve(msg("Coil"));
  return companion.companionCharacter === "lulu"
    ? resolve(msg`${{ name: companion.companionName }}待命`)
    : resolve(msg`${{ name: companion.companionName }}督工`);
}

export function coilRoleOptionLabel(
  settings: CoilThemeSettings,
  roleId: CoilRoleId,
  resolve: MessageResolver = mSource,
): string {
  const companion = resolveCoilCompanion({ ...settings, roleId });
  if (roleId === "lumei") {
    return resolve(
      msg`我是${{ lumei: companion.lumeiName }} · 指挥${{ lulu: companion.luluName }}`,
    );
  }
  return resolve(msg`我是${{ lulu: companion.luluName }} · ${{ lumei: companion.lumeiName }}督工`);
}

export function coilRoleNames(settings: CoilThemeSettings): {
  readonly lulu: string;
  readonly lumei: string;
} {
  const companion = resolveCoilCompanion(settings);
  return { lulu: companion.luluName, lumei: companion.lumeiName };
}

export interface CoilStageMetrics {
  readonly openCount: number;
  readonly workingCount: number;
  readonly mineCount: number;
  readonly todayRemaining: number;
  readonly completedToday: number;
  readonly overdueCount: number;
}

export interface CoilReactionCopy {
  readonly stickerId: CoilMemeStickerId;
  readonly text: string;
}

export type CoilStageSceneId =
  | "mine"
  | "crunch"
  | "working"
  | "late"
  | "clear"
  | "overdue"
  | "standby";

export interface CoilStageScene {
  readonly id: CoilStageSceneId;
  readonly stickerId: CoilMemeStickerId;
  readonly text: string;
  readonly showMineJump: boolean;
}

export function resolveCoilStageScene(
  settings: CoilThemeSettings,
  metrics: CoilStageMetrics,
  hour: number,
  resolve: MessageResolver = mSource,
): CoilStageScene | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const { roleId } = settings;
  const { userName, companionName } = companion;
  if (metrics.mineCount > 0) {
    if (roleId === "lulu") {
      return {
        id: "mine",
        stickerId: "pan-wakeup",
        text: resolve(
          msg`平底锅已经热好了！${{ count: metrics.mineCount }} 条卡在「等我」，还不快去救火？`,
        ),
        showMineJump: true,
      };
    }
    return {
      id: "mine",
      stickerId: "question-marks",
      text: resolve(
        msg`报告${{ user: userName }}！${{ count: metrics.mineCount }} 件事卡着等你拍板，${{ name: companionName }}不敢擅自做主！`,
      ),
      showMineJump: true,
    };
  }
  if (metrics.workingCount >= 3) {
    return {
      id: "crunch",
      stickerId: "overtime-type",
      text: resolve(
        msg`同时肝着 ${{ count: metrics.workingCount }} 个活！键盘都敲冒烟了，问题不大稳住！`,
      ),
      showMineJump: false,
    };
  }
  if (metrics.workingCount >= 1) {
    if (roleId === "lumei") {
      return {
        id: "working",
        stickerId: "fire-write",
        text: resolve(
          msg`${{ name: companionName }}头顶冒火狂肝 ${{ count: metrics.workingCount }} 件事中，${{ user: userName }}先喝口茶！`,
        ),
        showMineJump: false,
      };
    }
    return {
      id: "working",
      stickerId: "lumei-cook",
      text: resolve(
        msg`${{ name: companionName }}亲自下场盯着 ${{ count: metrics.workingCount }} 个进度条，不许趁机摸鱼！`,
      ),
      showMineJump: false,
    };
  }
  if ((hour >= 22 || hour < 5) && metrics.openCount > 0) {
    return {
      id: "late",
      stickerId: "off-work-pig",
      text: resolve(msg("都这个点了还在卷？骑小猪下班吧，别熬坏了！")),
      showMineJump: false,
    };
  }
  if (metrics.openCount === 0) {
    return {
      id: "clear",
      stickerId: "pool-shades",
      text: resolve(msg("活全清光啦！大桔已定，戴墨镜躺平贴贴！")),
      showMineJump: false,
    };
  }
  if (metrics.overdueCount > 0) {
    return {
      id: "overdue",
      stickerId: "puffy-angry",
      text: resolve(
        msg`有 ${{ count: metrics.overdueCount }} 件「今天」的活拖着发霉了哦，${{ name: companionName }}正暗中观察！`,
      ),
      showMineJump: false,
    };
  }
  if (roleId === "lumei") {
    return {
      id: "standby",
      stickerId: "here-ping",
      text: resolve(
        msg`${{ name: companionName }}在呢在呢！有事随时喊我，${{ user: userName }}尽管吩咐！`,
      ),
      showMineJump: false,
    };
  }
  return {
    id: "standby",
    stickerId: "lumei-tea",
    text: resolve(msg`${{ name: companionName }}泡好热茶啦，${{ user: userName }}慢慢来，不着急～`),
    showMineJump: false,
  };
}

export function coilDispatchBubble(
  settings: CoilThemeSettings,
  intent: FatiaoIntent | null,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const { userName, companionName, companionCharacter } = companion;
  if (companionCharacter === "lulu") {
    if (intent === "research") {
      return resolve(
        msg`${{ name: companionName }}戴上眼镜翻资料去啦，${{ user: userName }}等着验收情报！`,
      );
    }
    if (intent === "plan") {
      return resolve(
        msg`收到！${{ name: companionName }}先憋个方案，保证不糊弄${{ user: userName }}！`,
      );
    }
    return resolve(
      msg`冲鸭！${{ name: companionName }}这就骑车去敲键盘，${{ user: userName }}先喝口茶监工！`,
    );
  }
  if (intent === "research") {
    return resolve(
      msg`${{ name: companionName }}已经在翻资料了，${{ user: userName }}不许催太凶哦～`,
    );
  }
  if (intent === "plan") {
    return resolve(
      msg`${{ name: companionName }}这就去憋方案，写不好${{ user: userName }}拿平底锅伺候！`,
    );
  }
  return resolve(
    msg`${{ name: companionName }}拎起键盘就开干！${{ user: userName }}放心去摸橘子吧～`,
  );
}

export function coilReviewAcceptBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return resolve(msg("大桔已定！双倍橘子 +2 🍊 到账！"));
}

export function coilReviewReturnBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return resolve(msg("知道错了！泪水蒙蔽了双眼，这就回去返工！"));
}

export function coilDragInProgressBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const { companionName, companionCharacter, userName } = companion;
  if (companionCharacter === "lulu") {
    return resolve(msg`冲！开干！${{ name: companionName }}已经骑上小电驴冲向键盘了！`);
  }
  return resolve(
    msg`冲！开干！${{ name: companionName }}把进度条盯得死死的，${{ user: userName }}别想摸鱼！`,
  );
}

export function coilDragTodoBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const { companionName, companionCharacter, userName } = companion;
  if (companionCharacter === "lulu") {
    return resolve(msg`又塞回待办吃灰啦？${{ name: companionName }}都替你着急！`);
  }
  return resolve(msg`又塞回待办吃灰啦？${{ user: userName }}这是要摆烂的节奏啊！`);
}

export function coilDragReopenBubble(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): string | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return resolve(msg("重开上阵，问题不大！"));
}

export function coilStageNagReply(
  settings: CoilThemeSettings,
  metrics: CoilStageMetrics,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const { companionName, userName, companionCharacter } = companion;
  if (companionCharacter === "lulu") {
    if (metrics.workingCount >= 3) {
      return {
        stickerId: "overtime-type",
        text: resolve(
          msg`别催啦别催啦！${{ name: companionName }}同时肝着 ${{ count: metrics.workingCount }} 个活，键盘都要冒烟了！`,
        ),
      };
    }
    if (metrics.mineCount > 0) {
      return {
        stickerId: "here-ping",
        text: resolve(
          msg`在在在！${{ user: userName }}别连环 call，还有 ${{ count: metrics.mineCount }} 条卡在你这等你拍板呢！`,
        ),
      };
    }
    if (metrics.workingCount >= 1) {
      return {
        stickerId: "fire-write",
        text: resolve(
          msg`收到收到！${{ name: companionName }}正在狂肝 ${{ count: metrics.workingCount }} 件事，马上就有结果！`,
        ),
      };
    }
    return {
      stickerId: "here-ping",
      text: resolve(msg`在的在的！${{ name: companionName }}随叫随到，今天的活都在掌控之中！`),
    };
  }
  if (metrics.mineCount > 0) {
    return {
      stickerId: "question-marks",
      text: resolve(
        msg`${{ name: companionName }}在呢！还有 ${{ count: metrics.mineCount }} 条卡着等${{ user: userName }}拍板，我可不敢乱按！`,
      ),
    };
  }
  if (metrics.workingCount >= 3) {
    return {
      stickerId: "overtime-type",
      text: resolve(
        msg`别催别催！${{ name: companionName }}同时盯着 ${{ count: metrics.workingCount }} 个活，眼睛都不敢眨！`,
      ),
    };
  }
  if (metrics.workingCount >= 1) {
    return {
      stickerId: "fire-write",
      text: resolve(
        msg`${{ name: companionName }}正顶着 ${{ count: metrics.workingCount }} 个进度条狂喊加油呢！`,
      ),
    };
  }
  return {
    stickerId: "here-ping",
    text: resolve(msg`${{ name: companionName }}在呢！随时听候${{ user: userName }}差遣～`),
  };
}

export function coilStagePanWarningReply(
  settings: CoilThemeSettings,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return {
    stickerId: roll < 0.5 ? "know-wrong" : "cry-bully",
    text: resolve(msg`知道错了${{ name: companion.userName }}！这就把键盘敲出火星子！`),
  };
}

export function coilStageOrangeRewardReply(
  settings: CoilThemeSettings,
  orangeCount: number,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (orangeCount > 0) {
    return {
      stickerId: roll < 0.5 ? "bouquet-grin" : "couple-lift",
      text: resolve(msg`谢谢${{ name: companion.userName }}赏赐！电量瞬间充满 200%！`),
    };
  }
  return {
    stickerId: "tears-eyes",
    text: resolve(msg("篮子里还没橘子呢，先勾掉一件再赏我嘛～")),
  };
}

export function coilStageReportDoneReply(
  settings: CoilThemeSettings,
  completedToday: number,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (completedToday > 0) {
    return {
      stickerId: roll < 0.5 ? "lumei-cheer" : "couple-cuddle",
      text: resolve(
        msg`哇塞今天已经搞定 ${{ count: completedToday }} 件啦！${{ name: companion.userName }}真棒，贴贴！`,
      ),
    };
  }
  return {
    stickerId: "pan-wakeup",
    text: resolve(msg("一件都还没勾就敢来交差？平底锅伺候！")),
  };
}

export function coilStageSlackRequestReply(
  settings: CoilThemeSettings,
  metrics: CoilStageMetrics,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const urgent = metrics.mineCount > 0 || metrics.overdueCount > 0;
  if (urgent) {
    return {
      stickerId: roll < 0.5 ? "pan-ride" : "puffy-angry",
      text: resolve(msg("驳回！还有急活没清呢，给我回去搬砖！")),
    };
  }
  if (roll < 0.5) {
    return {
      stickerId: roll < 0.25 ? "office-fish" : "lumei-ok",
      text: resolve(msg("准了！摸 5 分钟，喝口水马上回来！")),
    };
  }
  return {
    stickerId: "pan-ride",
    text: resolve(msg("刚干几分钟就想摸鱼？哼，生胖气了！")),
  };
}

export function coilStageComfortReply(
  settings: CoilThemeSettings,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return {
    stickerId: roll < 0.5 ? "lumei-tea" : "can-hold-on",
    text: resolve(msg("乖啦给你喝口热茶，问题不大，拆小一点马上搞定！")),
  };
}

export interface CoilDailyTitleInput {
  readonly completedToday: number;
  readonly acceptedToday: number;
  readonly openCount: number;
  readonly overdueCount: number;
  readonly hour: number;
  readonly roleId: CoilRoleId;
}

export interface CoilDailyTitle {
  readonly title: string;
  readonly stickerId: CoilMemeStickerId;
}

type CoilDailyTitleKind =
  | "clear"
  | "late"
  | "accepted"
  | "batch"
  | "survivor"
  | "first"
  | "overdue"
  | "idle";

function resolveCoilDailyTitleKind(input: CoilDailyTitleInput): CoilDailyTitleKind {
  if (input.openCount === 0 && input.completedToday > 0) return "clear";
  if ((input.hour >= 22 || input.hour < 5) && input.completedToday > 0) return "late";
  if (input.acceptedToday >= 2) return "accepted";
  if (input.completedToday >= 3) return "batch";
  if (input.overdueCount > 0 && input.completedToday > 0) return "survivor";
  if (input.completedToday >= 1) return "first";
  if (input.overdueCount > 0) return "overdue";
  return "idle";
}

export function resolveCoilDailyTitle(
  input: CoilDailyTitleInput,
  resolve: MessageResolver = mSource,
): CoilDailyTitle {
  switch (resolveCoilDailyTitleKind(input)) {
    case "clear":
      return { title: resolve(msg("全清卷王水豚")), stickerId: "pool-shades" };
    case "late":
      return { title: resolve(msg("深夜骑猪战神")), stickerId: "off-work-pig" };
    case "accepted":
      return { title: resolve(msg("Agent 甩手大掌柜")), stickerId: "tangerine-win" };
    case "batch":
      return { title: resolve(msg("大桔已定大管家")), stickerId: "bouquet-grin" };
    case "survivor":
      return { title: resolve(msg("平底锅幸存者")), stickerId: "tea-in-fire" };
    case "first":
      return { title: resolve(msg("初露锋芒小水豚")), stickerId: "fire-write" };
    case "overdue":
      return { title: resolve(msg("平底锅高危预警")), stickerId: "pan-wakeup" };
    case "idle":
      return { title: resolve(msg("待机摸鱼小水豚")), stickerId: "office-fish" };
  }
}

export function coilDailyTitleVerdict(
  input: CoilDailyTitleInput,
  resolve: MessageResolver = mSource,
): string {
  switch (resolveCoilDailyTitleKind(input)) {
    case "clear":
      return resolve(msg("待办清零！今天的你强得可怕，连橘子都在替你鼓掌！"));
    case "late":
      return resolve(msg("夜再深也挡不住你卷，快骑小猪去睡觉，明天继续称王！"));
    case "accepted":
      return resolve(msg("一口气验收这么多单，Agent 都被你指挥得服服帖帖！"));
    case "batch":
      return resolve(msg("今天已完成好几件，大桔已定，节奏稳得像老夫子！"));
    case "survivor":
      return resolve(msg("平底锅都抡冒烟了，你居然还活着交差，命硬！"));
    case "first":
      return resolve(msg("第一件已经勾掉啦，手感来了，继续冲！"));
    case "overdue":
      return resolve(msg("有事项已逾期，平底锅正在赶来，赶紧去救火！"));
    case "idle":
      return resolve(msg("今天还没开工？没关系，先来一口橘子缓缓再出发～"));
  }
}

export function coilOrangeFeedReply(
  settings: CoilThemeSettings,
  fedCount: number,
  roll: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  const pool: ReadonlyArray<CoilMemeStickerId> = ["bouquet-grin", "couple-lift", "blow-kiss"];
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(roll * pool.length)));
  const stickerId = pool[index] ?? "bouquet-grin";
  return {
    stickerId,
    text: resolve(
      msg`谢谢${{ user: companion.userName }}赏赐小橘子！已累计投喂 ${{ count: fedCount }} 颗，电量满格！`,
    ),
  };
}

export function coilOrangeFeedEmptyReply(
  settings: CoilThemeSettings,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  return {
    stickerId: "tears-eyes",
    text: resolve(msg("兜里还没可用橘子呢，先勾掉一件再赏我嘛～")),
  };
}

export function coilOffWorkEggReply(
  settings: CoilThemeSettings,
  metrics: { readonly completedToday: number; readonly openCount: number },
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (metrics.completedToday > 0) {
    return {
      stickerId: "off-work-pig",
      text: resolve(
        msg`${{ user: companion.userName }}今天已搞定 ${{ count: metrics.completedToday }} 件！${{ name: companion.companionName }}宣布：立刻骑小猪下班，谁都不许加班！`,
      ),
    };
  }
  if (metrics.openCount > 0) {
    return {
      stickerId: "pan-wakeup",
      text: resolve(
        msg`还有 ${{ count: metrics.openCount }} 件没清就想下班？${{ name: companion.companionName }}的平底锅可不答应！`,
      ),
    };
  }
  return {
    stickerId: "office-fish",
    text: resolve(msg("今天一件待办都没有，摸鱼摸得理直气壮，准你提前下班！")),
  };
}

export function coilTimeOfDayGreeting(
  settings: CoilThemeSettings,
  hour: number,
  resolve: MessageResolver = mSource,
): CoilReactionCopy | null {
  const companion = resolveCoilCompanion(settings);
  if (!companion.isActive) return null;
  if (hour >= 22 || hour < 5) {
    return {
      stickerId: "couple-blanket",
      text: resolve(
        msg`都这个点啦，${{ name: companion.companionName }}提醒你盖好被子别着凉，早点休息～`,
      ),
    };
  }
  if (hour < 11) {
    return {
      stickerId: companion.companionCharacter === "lulu" ? "here-ping" : "lumei-tea",
      text: resolve(
        msg`早安${{ user: companion.userName }}！${{ name: companion.companionName }}端好热茶就位，今天一起稳稳开工～`,
      ),
    };
  }
  if (hour < 18) {
    return {
      stickerId: companion.companionCharacter === "lulu" ? "fire-write" : "office-fish",
      text: resolve(
        msg`午后满血${{ user: companion.userName }}！${{ name: companion.companionName }}正在敲键盘，别偷偷摸鱼哦～`,
      ),
    };
  }
  return {
    stickerId: "off-work-pig",
    text: resolve(
      msg`傍晚啦，干完手头这单就骑小猪下班吧，${{ name: companion.companionName }}等你收工！`,
    ),
  };
}
