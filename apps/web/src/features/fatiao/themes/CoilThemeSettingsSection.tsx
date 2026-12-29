import { msg, T, useGT, useMessages, Var, type Msg } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  FolderUpIcon,
  ImagePlusIcon,
  RotateCcwIcon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState, type ChangeEvent, type ReactNode } from "react";

import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "../../../components/ui/collapsible";
import { Input } from "../../../components/ui/input";
import { Spinner } from "../../../components/ui/spinner";
import { Switch } from "../../../components/ui/switch";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import { cn } from "../../../lib/utils";
import { useLocalTodayIso } from "../useLocalToday";
import { CoilIcon } from "../components/CoilIcon";
import { coilRoleNames, coilRoleOptionLabel, resolveCoilCompanion } from "./copy";
import { CoilCompanionAvatar, CoilCoupleIllustration } from "./luluLumeiArt";
import {
  isSupportedCoilStickerFile,
  matchStickerKeyFromFilename,
  readCoilStickerFileAsDataUrl,
  type CoilThemePackError,
} from "./themePersistence";
import { useCoilThemeStore } from "./themeStore";
import {
  COIL_STICKER_SLOTS,
  coilStickerKey,
  type CoilCharacterId,
  type CoilStickerKey,
  type CoilStickerSlot,
} from "./types";

const COIL_STICKER_ACCEPT = "image/png,image/webp,image/gif";
const COIL_THEME_PACK_ACCEPT = ".json,.coil-theme.json,application/json";

const SLOT_LABEL_MESSAGES: Readonly<Record<CoilStickerSlot, string | Msg>> = {
  idle: msg("待命"),
  listen: msg("倾听"),
  noted: msg("记下"),
  working: msg("干活"),
  waiting: msg("等你"),
  celebrate: msg("庆祝"),
  nap: msg("打盹"),
  secret: msg("保密"),
};

function ThemePickerCard(props: {
  readonly selected: boolean;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly preview: ReactNode;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.selected}
      onClick={props.onSelect}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.selected
          ? "border-primary/60 bg-primary/5"
          : "border-border/60 bg-card hover:border-border hover:bg-accent/30",
      )}
    >
      <div className="flex h-16 items-center justify-center gap-2 rounded-lg bg-muted/35">
        {props.preview}
      </div>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-semibold text-foreground">{props.name}</span>
          <span className="text-2xs text-muted-foreground">{props.tagline}</span>
        </div>
        <span
          aria-hidden
          className={cn(
            "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border",
            props.selected ? "border-primary bg-primary text-primary-foreground" : "border-border",
          )}
        >
          {props.selected ? <CheckIcon className="size-3" /> : null}
        </span>
      </div>
      <p className="text-2xs leading-relaxed text-muted-foreground">{props.description}</p>
    </button>
  );
}

export function CoilThemeSettingsSection() {
  const gt = useGT();
  const m = useMessages();
  const todayIso = useLocalTodayIso();
  const settings = useCoilThemeStore((state) => state.settings);
  const customStickers = useCoilThemeStore((state) => state.customStickers);
  const assetsLoaded = useCoilThemeStore((state) => state.assetsLoaded);
  const setThemeId = useCoilThemeStore((state) => state.setThemeId);
  const setRoleId = useCoilThemeStore((state) => state.setRoleId);
  const setQuietMode = useCoilThemeStore((state) => state.setQuietMode);
  const setStageAlwaysAnimate = useCoilThemeStore((state) => state.setStageAlwaysAnimate);
  const setAutoNagOverdue = useCoilThemeStore((state) => state.setAutoNagOverdue);
  const setCustomRoleNames = useCoilThemeStore((state) => state.setCustomRoleNames);
  const setCustomSticker = useCoilThemeStore((state) => state.setCustomSticker);
  const clearCustomSticker = useCoilThemeStore((state) => state.clearCustomSticker);
  const clearAllCustomStickers = useCoilThemeStore((state) => state.clearAllCustomStickers);
  const exportThemePack = useCoilThemeStore((state) => state.exportThemePack);
  const importThemePack = useCoilThemeStore((state) => state.importThemePack);

  const [studioOpen, setStudioOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"info" | "warning">("info");

  const batchInputRef = useRef<HTMLInputElement>(null);
  const slotInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const pendingSlotRef = useRef<CoilStickerKey | null>(null);

  const companion = resolveCoilCompanion(settings);
  const names = coilRoleNames(settings);
  const isLuluLumei = companion.isActive;
  const customCount = Object.keys(customStickers).length;

  const setFeedback = (text: string, tone: "info" | "warning" = "info") => {
    setNoticeTone(tone);
    setNotice(text);
  };

  const packErrorText = (error: CoilThemePackError): string => {
    switch (error) {
      case "invalid_json":
        return gt`主题包不是有效的 JSON 文件`;
      case "not_theme_pack":
        return gt`这不是 Coil 主题包文件`;
      case "unsupported_version":
        return gt`主题包版本暂不支持`;
      case "invalid_settings":
        return gt`主题包里的设置不完整或已损坏`;
      case "invalid_stickers":
        return gt`主题包里的贴纸无效或超出 1.5MB 限制`;
    }
  };

  const handleBatchFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setBusy(true);
    setNotice(null);
    const run = async () => {
      let replaced = 0;
      let skipped = 0;
      for (const file of files) {
        const key = matchStickerKeyFromFilename(file.name);
        if (key === null) {
          skipped += 1;
          continue;
        }
        const dataUrl = await readCoilStickerFileAsDataUrl(file);
        if (dataUrl === null) {
          skipped += 1;
          continue;
        }
        const stored = await setCustomSticker(key, dataUrl);
        if (stored) replaced += 1;
        else skipped += 1;
      }
      setBusy(false);
      if (replaced === 0) {
        setFeedback(
          skipped > 0
            ? gt`没有匹配到可用的贴纸：请检查文件名或图片格式（PNG / WebP / GIF，≤ 1.5MB）`
            : gt`没有选择贴纸文件`,
          "warning",
        );
        return;
      }
      setFeedback(
        skipped > 0
          ? gt`已替换 ${{ replaced }} 个槽位，跳过 ${{ skipped }} 个未匹配或超限的文件`
          : gt`已替换 ${{ replaced }} 个贴纸槽位`,
      );
    };
    void run();
  };

  const openSlotPicker = (key: CoilStickerKey) => {
    pendingSlotRef.current = key;
    slotInputRef.current?.click();
  };

  const handleSlotFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const key = pendingSlotRef.current;
    pendingSlotRef.current = null;
    if (file === undefined || key === null) return;
    if (!isSupportedCoilStickerFile(file)) {
      setFeedback(gt`图片需为 PNG、WebP 或 GIF，且不超过 1.5MB`, "warning");
      return;
    }
    setBusy(true);
    setNotice(null);
    void readCoilStickerFileAsDataUrl(file).then((dataUrl) => {
      if (dataUrl === null) {
        setBusy(false);
        setFeedback(gt`无法读取这张图片`, "warning");
        return;
      }
      return setCustomSticker(key, dataUrl).then((stored) => {
        setBusy(false);
        if (!stored) {
          setFeedback(gt`保存贴纸失败`, "warning");
          return;
        }
        setFeedback(gt`已替换该槽位的贴纸`);
      });
    });
  };

  const handleResetSlot = (key: CoilStickerKey) => {
    setNotice(null);
    void clearCustomSticker(key).then(() => {
      setFeedback(gt`已恢复内置贴纸`);
    });
  };

  const handleResetAll = () => {
    if (customCount === 0 || busy) return;
    setBusy(true);
    setNotice(null);
    void clearAllCustomStickers().then(() => {
      setBusy(false);
      setFeedback(gt`已重置全部 ${{ count: customCount }} 个自定义槽位`);
    });
  };

  const handleExportPack = () => {
    const json = exportThemePack();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `coil-theme-${todayIso}.coil-theme.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setFeedback(gt`已导出主题包（设置与 ${{ count: customCount }} 个自定义贴纸）`);
  };

  const handlePackFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    setBusy(true);
    setNotice(null);
    void file
      .text()
      .then((raw) => importThemePack(raw))
      .then((result) => {
        setBusy(false);
        if (!result.ok) {
          setFeedback(packErrorText(result.error), "warning");
          return;
        }
        setStudioOpen(true);
        setFeedback(gt`主题包已导入`);
      })
      .catch(() => {
        setBusy(false);
        setFeedback(gt`无法读取主题包文件`, "warning");
      });
  };

  const renderSlotTile = (character: CoilCharacterId, slot: CoilStickerSlot) => {
    const key = coilStickerKey(character, slot);
    const slotLabel = m(SLOT_LABEL_MESSAGES[slot]);
    const hasCustom = customStickers[key] !== undefined;
    return (
      <div
        key={key}
        className={cn(
          "flex min-w-0 flex-col items-center gap-1 rounded-xl border p-2",
          hasCustom ? "border-primary/45 bg-primary/5" : "border-border/60 bg-card",
        )}
      >
        <button
          type="button"
          aria-label={gt`替换 ${{ name: slotLabel }} 贴纸`}
          onClick={() => openSlotPicker(key)}
          className="flex size-14 items-center justify-center rounded-lg outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <CoilCompanionAvatar character={character} slot={slot} size={52} />
        </button>
        <span className="max-w-full truncate text-2xs text-muted-foreground">{slotLabel}</span>
        <Button
          type="button"
          size="micro"
          variant="ghost-muted"
          disabled={!hasCustom || busy}
          onClick={() => handleResetSlot(key)}
          aria-label={gt`重置 ${{ name: slotLabel }} 贴纸`}
        >
          <RotateCcwIcon aria-hidden />
          <T>重置</T>
        </Button>
      </div>
    );
  };

  const coupleLabel = m(msg("双人全清"));
  const coupleKey = "couple:nap";
  const hasCustomCouple = customStickers[coupleKey] !== undefined;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <ImagePlusIcon aria-hidden className="size-4 text-primary" />
          <T>外观与搭档主题</T>
        </h3>
        <p className="text-xs text-muted-foreground">
          <T>默认极简保持 Coil 原样；噜噜与噜妹会陪着你记下每件小事。</T>
        </p>
      </div>

      <div role="radiogroup" aria-label={gt`外观与搭档主题`} className="grid gap-3 sm:grid-cols-2">
        <ThemePickerCard
          selected={settings.themeId === "minimal"}
          name={gt`默认极简`}
          tagline="Coil Minimal"
          description={gt`保持 Coil 原本的安静、利落与像素级克制。`}
          preview={<CoilIcon aria-hidden className="size-8 text-muted-foreground" />}
          onSelect={() => setThemeId("minimal")}
        />
        <ThemePickerCard
          selected={settings.themeId === "lulu-lumei"}
          name={gt`噜噜与噜妹`}
          tagline={gt`双角色互动`}
          description={gt`会记小本本、递小橘子、陪你泡橘子澡的双角色搭档。`}
          preview={
            <>
              <CoilCompanionAvatar character="lulu" slot="idle" size={46} />
              <CoilCompanionAvatar character="lumei" slot="celebrate" size={46} />
            </>
          }
          onSelect={() => setThemeId("lulu-lumei")}
        />
      </div>

      {isLuluLumei ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/15 p-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              <T>我的角色</T>
            </span>
            <ToggleGroup
              aria-label={gt`我的角色`}
              size="sm"
              className="w-full *:flex-1"
              value={[settings.roleId]}
              onValueChange={(next) => {
                const value = next[0];
                if (value === "lumei" || value === "lulu") setRoleId(value);
              }}
            >
              <Toggle value="lumei">{coilRoleOptionLabel(settings, "lumei", m)}</Toggle>
              <Toggle value="lulu">{coilRoleOptionLabel(settings, "lulu", m)}</Toggle>
            </ToggleGroup>
            <p className="text-2xs text-muted-foreground">
              <T>换角色只影响界面里的称呼和气泡，不会改动发给 Agent 的工程提示词。</T>
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-2xs font-medium text-muted-foreground">
                <T>噜噜的昵称</T>
              </span>
              <Input
                size="sm"
                maxLength={16}
                value={settings.customRoleNames.lulu}
                placeholder={gt`噜噜`}
                aria-label={gt`噜噜的昵称`}
                onChange={(event) => setCustomRoleNames({ lulu: event.target.value })}
              />
            </label>
            <label className="grid gap-1">
              <span className="text-2xs font-medium text-muted-foreground">
                <T>噜妹的昵称</T>
              </span>
              <Input
                size="sm"
                maxLength={16}
                value={settings.customRoleNames.lumei}
                placeholder={gt`噜妹`}
                aria-label={gt`噜妹的昵称`}
                onChange={(event) => setCustomRoleNames({ lumei: event.target.value })}
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 py-2">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-medium text-foreground">
                <T>安静模式</T>
              </span>
              <span className="text-2xs text-muted-foreground">
                <T>自动记录和收回气泡静音，只有戳一戳才会回应。</T>
              </span>
            </span>
            <Switch
              checked={settings.quietMode}
              aria-label={gt`安静模式`}
              onCheckedChange={(checked) => setQuietMode(checked)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 py-2">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-medium text-foreground">
                <T>拖延自动贴催办章</T>
              </span>
              <span className="text-2xs text-muted-foreground">
                <T>过期未动的「今天」事项自动贴上摆烂提醒章</T>
              </span>
            </span>
            <Switch
              checked={settings.autoNagOverdue !== false}
              aria-label={gt`拖延自动贴催办章`}
              onCheckedChange={(checked) => setAutoNagOverdue(checked)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 py-2">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-medium text-foreground">
                <T>顶部剧场常驻动图</T>
              </span>
              <span className="text-2xs text-muted-foreground">
                <T>开启后顶部主搭档循环播放动图（默认仅悬停与触发时播 2.8 秒，更省电）</T>
              </span>
            </span>
            <Switch
              checked={settings.stageAlwaysAnimate === true}
              aria-label={gt`顶部剧场常驻动图`}
              onCheckedChange={(checked) => setStageAlwaysAnimate(checked)}
            />
          </div>

          <Collapsible open={studioOpen} onOpenChange={setStudioOpen}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <ChevronDownIcon
                aria-hidden
                className={cn("size-3.5 shrink-0 transition-transform", studioOpen && "rotate-180")}
              />
              <T>自定义标准噜噜 & 噜妹贴纸（17 槽位）</T>
              <span className="flex-1" />
              {customCount > 0 ? (
                <span className="text-2xs font-normal text-primary">
                  <T>
                    已自定义 <Var>{customCount}</Var> 个
                  </T>
                </span>
              ) : (
                <span className="text-2xs font-normal text-muted-foreground">
                  <T>内置 17 张可替换</T>
                </span>
              )}
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="mt-2 flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/15 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    onClick={() => batchInputRef.current?.click()}
                  >
                    {busy ? <Spinner size="xs" /> : <FolderUpIcon aria-hidden />}
                    <T>批量导入贴纸</T>
                  </Button>
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    onClick={handleExportPack}
                  >
                    <DownloadIcon aria-hidden />
                    <T>导出主题包 (.coil-theme.json)</T>
                  </Button>
                  <Button
                    type="button"
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    onClick={() => packInputRef.current?.click()}
                  >
                    <UploadIcon aria-hidden />
                    <T>导入主题包</T>
                  </Button>
                  <span className="flex-1" />
                  <Button
                    type="button"
                    size="compact"
                    variant="ghost-muted"
                    disabled={busy || customCount === 0}
                    onClick={handleResetAll}
                  >
                    <RotateCcwIcon aria-hidden />
                    <T>全部重置</T>
                  </Button>
                </div>

                <p className="text-2xs leading-relaxed text-muted-foreground">
                  <T>
                    支持 PNG / WebP / GIF（每张 ≤ 1.5MB）。批量导入按文件名自动匹配，例如
                    lulu-idle.png、lumei-waiting.png、couple-nap.png、噜妹-夸夸.png。
                  </T>
                </p>

                <input
                  ref={batchInputRef}
                  type="file"
                  multiple
                  accept={COIL_STICKER_ACCEPT}
                  className="sr-only"
                  aria-label={gt`选择要批量导入的贴纸图片`}
                  onChange={handleBatchFiles}
                />
                <input
                  ref={slotInputRef}
                  type="file"
                  accept={COIL_STICKER_ACCEPT}
                  className="sr-only"
                  aria-label={gt`选择替换的贴纸图片`}
                  onChange={handleSlotFile}
                />
                <input
                  ref={packInputRef}
                  type="file"
                  accept={COIL_THEME_PACK_ACCEPT}
                  className="sr-only"
                  aria-label={gt`选择主题包文件`}
                  onChange={handlePackFile}
                />

                {notice !== null ? (
                  <Alert variant={noticeTone} size="compact">
                    <AlertDescription>{notice}</AlertDescription>
                  </Alert>
                ) : null}

                {!assetsLoaded ? (
                  <p className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                    <Spinner size="xs" />
                    <T>正在读取本机贴纸…</T>
                  </p>
                ) : null}

                {(["lulu", "lumei"] as const).map((character) => (
                  <div key={character} className="flex flex-col gap-1.5">
                    <h4 className="text-2xs font-semibold text-muted-foreground">
                      {names[character]} · 8
                    </h4>
                    <div className="grid grid-cols-4 gap-2">
                      {COIL_STICKER_SLOTS.map((slot) => renderSlotTile(character, slot))}
                    </div>
                  </div>
                ))}

                <div className="flex flex-col gap-1.5">
                  <h4 className="text-2xs font-semibold text-muted-foreground">
                    {coupleLabel} · 1
                  </h4>
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-2",
                      hasCustomCouple
                        ? "border-primary/45 bg-primary/5"
                        : "border-border/60 bg-card",
                    )}
                  >
                    <button
                      type="button"
                      aria-label={gt`替换双人全清贴纸`}
                      onClick={() => openSlotPicker(coupleKey)}
                      className="flex h-16 w-28 shrink-0 items-center justify-center rounded-lg outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_img]:max-h-16"
                    >
                      <CoilCoupleIllustration className="w-24" />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-2xs font-medium text-foreground">
                        <T>双人全清 · 橘子温泉</T>
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        <T>所有事项清空时的空状态插画</T>
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="compact"
                      variant="ghost-muted"
                      disabled={!hasCustomCouple || busy}
                      onClick={() => handleResetSlot(coupleKey)}
                    >
                      <RotateCcwIcon aria-hidden />
                      <T>重置</T>
                    </Button>
                  </div>
                </div>

                <p className="text-2xs text-muted-foreground">
                  <T>贴纸只保存在此设备的浏览器 IndexedDB 中，不会上传，也不会发给 Agent。</T>
                </p>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </div>
      ) : null}
    </section>
  );
}
