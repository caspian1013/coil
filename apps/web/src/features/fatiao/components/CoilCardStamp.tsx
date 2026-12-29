import { Popover, PopoverPopup, PopoverTrigger } from "../../../components/ui/popover";
import { Button, type ButtonSize, type ButtonVariant } from "../../../components/ui/button";
import { cn } from "../../../lib/utils";
import { T, msg, useGT, useMessages } from "gt-react";
import { EraserIcon, StampIcon } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePortalContainer } from "../../../components/ui/portal-container";
import {
  MenuItem,
  MenuItemLabel,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
} from "../../../components/ui/menu";
import { resolveCoilCompanion } from "../themes/copy";
import {
  COIL_CARD_STAMP_IDS,
  COIL_MEME_STICKER_IDS,
  getCoilMemeSticker,
  isCoilMemeStickerId,
  isStickerUnlocked,
  type CoilMemeStickerId,
} from "../themes/stickerCatalog";
import { CoilAnimatedSticker } from "../themes/CoilAnimatedSticker";
import { useCoilThemeStore } from "../themes/themeStore";

export type CoilCardStampSize = "list" | "board";

const BADGE_PIXELS: Readonly<Record<CoilCardStampSize, number>> = {
  list: 22,
  board: 28,
};

const PREVIEW_SIZE = 124;

interface StampPreviewAnchor {
  readonly left: number;
  readonly top: number;
  readonly placeAbove: boolean;
}

function useResolvedCardStamp(
  cardId: string,
  isOverdue: boolean,
  isEnded: boolean,
): {
  readonly active: boolean;
  readonly stamp: CoilMemeStickerId | null;
  readonly isAuto: boolean;
  readonly manual: CoilMemeStickerId | undefined;
} {
  const cardStamps = useCoilThemeStore((state) => state.cardStamps);
  const settings = useCoilThemeStore((state) => state.settings);
  const companion = resolveCoilCompanion(settings);
  const manual = cardStamps[cardId];
  const isAuto = manual === undefined && settings.autoNagOverdue !== false && !isEnded && isOverdue;
  const resolved = manual ?? (isAuto ? ("bailan-classic" as const) : undefined);
  return {
    active: companion.isActive,
    stamp: resolved !== undefined && isCoilMemeStickerId(resolved) ? resolved : null,
    isAuto,
    manual,
  };
}

function StampGridContent({
  cardId,
  current,
  onDone,
}: {
  readonly cardId: string;
  readonly current: CoilMemeStickerId | undefined;
  readonly onDone?: () => void;
}) {
  const m = useMessages();
  const setCardStamp = useCoilThemeStore((state) => state.setCardStamp);
  const collection = useCoilThemeStore((state) => state.collection);
  const [showAll, setShowAll] = useState(false);
  const extraStampIds = COIL_MEME_STICKER_IDS.filter(
    (id) => !COIL_CARD_STAMP_IDS.includes(id) && isStickerUnlocked(collection, id),
  );
  const handlePick = (id: CoilMemeStickerId) => {
    setCardStamp(cardId, id);
    onDone?.();
  };
  const renderStampButton = (id: CoilMemeStickerId) => {
    const selected = current === id;
    return (
      <button
        key={id}
        type="button"
        aria-label={m(getCoilMemeSticker(id).label)}
        aria-pressed={selected}
        onClick={() => handlePick(id)}
        className={cn(
          "inline-flex size-8 cursor-pointer items-center justify-center rounded-lg p-0 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95",
          selected ? "bg-primary/15 ring-1 ring-primary" : "bg-muted/30 ring-1 ring-border/60",
        )}
      >
        <CoilAnimatedSticker stickerId={id} size={24} playOnHover rounded="lg" />
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-1.5 p-1">
      <div className="grid grid-cols-4 gap-1">{COIL_CARD_STAMP_IDS.map(renderStampButton)}</div>
      {extraStampIds.length > 0 ? (
        <>
          <Button
            size="micro"
            variant="ghost-muted"
            className="w-full justify-center"
            aria-expanded={showAll}
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll
              ? m(msg("收起已解锁表情"))
              : m(msg`展开全部已解锁 (${{ count: extraStampIds.length }})`)}
          </Button>
          {showAll ? (
            <div className="grid max-h-40 grid-cols-4 gap-1 overflow-y-auto pe-0.5">
              {extraStampIds.map(renderStampButton)}
            </div>
          ) : null}
        </>
      ) : null}
      <Button
        size="micro"
        variant="ghost-muted"
        className="w-full justify-center"
        onClick={() => {
          setCardStamp(cardId, null);
          onDone?.();
        }}
      >
        <EraserIcon aria-hidden />
        <T>清除印章</T>
      </Button>
    </div>
  );
}

export interface CoilCardStampBadgeProps {
  readonly cardId: string;
  readonly isOverdue: boolean;
  readonly isEnded: boolean;
  readonly size: CoilCardStampSize;
}

export function CoilCardStampBadge(props: CoilCardStampBadgeProps) {
  const m = useMessages();
  const portalContainer = usePortalContainer();
  const { active, stamp, isAuto, manual } = useResolvedCardStamp(
    props.cardId,
    props.isOverdue,
    props.isEnded,
  );
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<StampPreviewAnchor | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const showPreview = () => {
    if (open) return;
    const el = buttonRef.current;
    if (el === null) return;
    const rect = el.getBoundingClientRect();
    const placeAbove = rect.top >= 190;
    const half = PREVIEW_SIZE / 2 + 12;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, half + 8),
      window.innerWidth - half - 8,
    );
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    setPreview({ left, top, placeAbove });
  };
  const hidePreview = () => setPreview(null);

  if (!active || stamp === null) return null;

  const pixels = BADGE_PIXELS[props.size];
  const stickerLabel = m(getCoilMemeSticker(stamp).label);
  const previewLabel = isAuto ? m(msg`拖延提醒 · ${{ label: stickerLabel }}`) : stickerLabel;
  const previewNode =
    preview === null
      ? null
      : createPortal(
          <div
            aria-hidden
            data-coil-stamp-preview="true"
            className="pointer-events-none fixed z-[140] flex w-[148px] flex-col items-center gap-1 rounded-2xl border border-border/70 bg-popover/95 p-2 shadow-lg backdrop-blur"
            style={{
              left: preview.left,
              top: preview.top,
              transform: preview.placeAbove ? "translate(-50%, -100%)" : "translate(-50%, 0)",
            }}
          >
            <CoilAnimatedSticker
              stickerId={stamp}
              size={PREVIEW_SIZE}
              loop
              playOnHover={false}
              rounded="xl"
            />
            <span className="max-w-full truncate text-2xs font-medium text-popover-foreground">
              {previewLabel}
            </span>
          </div>,
          portalContainer ?? document.body,
        );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setPreview(null);
      }}
    >
      <PopoverTrigger
        render={
          <button
            ref={buttonRef}
            type="button"
            aria-label={previewLabel}
            data-coil-card-stamp={isAuto ? "auto" : "manual"}
            onPointerEnter={showPreview}
            onPointerLeave={hidePreview}
            onFocus={showPreview}
            onBlur={hidePreview}
            onClick={hidePreview}
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md bg-card/60 p-0.5 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95",
              isAuto ? "border border-dashed border-warning/80" : "ring-1 ring-border/70",
            )}
            style={{ width: pixels + 4, height: pixels + 4 }}
          />
        }
      >
        <CoilAnimatedSticker stickerId={stamp} size={pixels} playOnHover={false} rounded="lg" />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" sideOffset={6} padding="none" className="w-auto">
        <StampGridContent cardId={props.cardId} current={manual} onDone={() => setOpen(false)} />
      </PopoverPopup>
      {previewNode}
    </Popover>
  );
}

export interface CoilCardStampPickerButtonProps {
  readonly cardId: string;
  readonly className?: string;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
}

export function CoilCardStampPickerButton(props: CoilCardStampPickerButtonProps) {
  const gt = useGT();
  const settings = useCoilThemeStore((state) => state.settings);
  const cardStamps = useCoilThemeStore((state) => state.cardStamps);
  const companion = resolveCoilCompanion(settings);
  const [open, setOpen] = useState(false);

  if (!companion.isActive) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant={props.variant ?? "outline"}
            size={props.size ?? "icon-micro"}
            aria-label={gt`贴印章`}
            className={props.className}
          />
        }
      >
        <StampIcon aria-hidden />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="start" sideOffset={6} padding="none" className="w-auto">
        <StampGridContent
          cardId={props.cardId}
          current={cardStamps[props.cardId]}
          onDone={() => setOpen(false)}
        />
      </PopoverPopup>
    </Popover>
  );
}

export interface CoilCardStampMenuSubProps {
  readonly cardId: string;
}

export function CoilCardStampMenuSub(props: CoilCardStampMenuSubProps) {
  const m = useMessages();
  const settings = useCoilThemeStore((state) => state.settings);
  const cardStamps = useCoilThemeStore((state) => state.cardStamps);
  const setCardStamp = useCoilThemeStore((state) => state.setCardStamp);
  const companion = resolveCoilCompanion(settings);

  if (!companion.isActive) return null;

  const current = cardStamps[props.cardId];
  return (
    <MenuSub>
      <MenuSubTrigger>
        <StampIcon aria-hidden />
        <MenuItemLabel>
          <T>贴个印章</T>
        </MenuItemLabel>
      </MenuSubTrigger>
      <MenuSubPopup>
        <div className="grid grid-cols-4 gap-1 p-1.5">
          {COIL_CARD_STAMP_IDS.map((id) => {
            const selected = current === id;
            return (
              <MenuItem
                key={id}
                aria-label={m(getCoilMemeSticker(id).label)}
                onClick={() => setCardStamp(props.cardId, id)}
              >
                <span
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-lg",
                    selected ? "bg-primary/15 ring-1 ring-primary" : "",
                  )}
                >
                  <CoilAnimatedSticker stickerId={id} size={24} playOnHover rounded="lg" />
                </span>
              </MenuItem>
            );
          })}
        </div>
        <MenuSeparator />
        <MenuItem onClick={() => setCardStamp(props.cardId, null)}>
          <EraserIcon aria-hidden />
          <MenuItemLabel>
            <T>清除印章</T>
          </MenuItemLabel>
        </MenuItem>
      </MenuSubPopup>
    </MenuSub>
  );
}
