import { useMessages } from "gt-react";
import { useEffect, useState } from "react";

import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { cn } from "../../../lib/utils";
import {
  getCachedStickerAnim,
  getCachedStickerPoster,
  getCoilMemeSticker,
  loadStickerAnim,
  loadStickerPoster,
  type CoilMemeStickerId,
} from "./stickerCatalog";

export const COIL_STICKER_BURST_MS = 2_800;

const ROUNDED_CLASS: Readonly<Record<"lg" | "xl" | "2xl" | "full", string>> = {
  lg: "rounded-lg",
  xl: "rounded-xl",
  "2xl": "rounded-2xl",
  full: "rounded-full",
};

export interface CoilAnimatedStickerProps {
  readonly stickerId: CoilMemeStickerId;
  readonly size: number;
  readonly playOnHover?: boolean;
  readonly burstKey?: number;
  readonly loop?: boolean;
  readonly rounded?: "lg" | "xl" | "2xl" | "full";
  readonly className?: string;
  readonly label?: string;
  readonly onClick?: () => void;
}

export function CoilAnimatedSticker(props: CoilAnimatedStickerProps) {
  const m = useMessages();
  const {
    stickerId,
    size,
    playOnHover = true,
    burstKey = 0,
    loop = false,
    rounded = "xl",
    className,
    label,
    onClick,
  } = props;
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const sticker = getCoilMemeSticker(stickerId);

  const [posterLoaded, setPosterLoaded] = useState<{
    readonly stickerId: CoilMemeStickerId;
    readonly url: string;
  } | null>(null);
  const [animLoaded, setAnimLoaded] = useState<{
    readonly stickerId: CoilMemeStickerId;
    readonly url: string;
  } | null>(null);
  const [hoveredId, setHoveredId] = useState<CoilMemeStickerId | null>(null);
  const [expiredBurstToken, setExpiredBurstToken] = useState<string | null>(null);

  const cachedPoster = getCachedStickerPoster(stickerId);
  const cachedAnim = getCachedStickerAnim(stickerId);
  const posterUrl =
    cachedPoster ?? (posterLoaded?.stickerId === stickerId ? posterLoaded.url : null);
  const animUrl = cachedAnim ?? (animLoaded?.stickerId === stickerId ? animLoaded.url : null);
  const hovered = hoveredId === stickerId;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads lazy sticker poster from the module asset cache
  useEffect(() => {
    if (getCachedStickerPoster(stickerId) !== null) return;
    let cancelled = false;
    void loadStickerPoster(stickerId).then((url) => {
      if (!cancelled && url !== null) setPosterLoaded({ stickerId, url });
    });
    return () => {
      cancelled = true;
    };
  }, [stickerId]);

  const burstToken = burstKey > 0 ? `${stickerId}:${burstKey}` : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- expires the bounded 2.8s burst timer
  useEffect(() => {
    if (burstToken === null) return;
    const timer = window.setTimeout(() => {
      setExpiredBurstToken(burstToken);
    }, COIL_STICKER_BURST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [burstToken]);
  const burstActive = burstToken !== null && expiredBurstToken !== burstToken;

  const wantAnim =
    sticker.hasAnim && !reducedMotion && (loop || (playOnHover && hovered) || burstActive);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the lazy animated sticker asset on demand
  useEffect(() => {
    if (!wantAnim) return;
    if (getCachedStickerAnim(stickerId) !== null) return;
    let cancelled = false;
    void loadStickerAnim(stickerId).then((url) => {
      if (!cancelled && url !== null) setAnimLoaded({ stickerId, url });
    });
    return () => {
      cancelled = true;
    };
  }, [stickerId, wantAnim]);

  const displayUrl = wantAnim && animUrl !== null ? animUrl : posterUrl;
  const roundedClass = ROUNDED_CLASS[rounded];
  const hoverHandlers = {
    onPointerEnter: () => setHoveredId(stickerId),
    onPointerLeave: () => setHoveredId((current) => (current === stickerId ? null : current)),
    onFocus: () => setHoveredId(stickerId),
    onBlur: () => setHoveredId((current) => (current === stickerId ? null : current)),
  };
  const media =
    displayUrl === null ? (
      <span
        aria-hidden
        className={cn("block size-full bg-muted/40", roundedClass)}
        data-coil-sticker-skeleton="true"
      />
    ) : (
      <img
        src={displayUrl}
        alt=""
        draggable={false}
        decoding="async"
        className={cn("block size-full object-contain", roundedClass)}
        data-coil-sticker-anim={wantAnim && animUrl !== null ? "true" : "false"}
      />
    );

  if (onClick !== undefined) {
    return (
      <button
        type="button"
        aria-label={label ?? m(sticker.label)}
        onClick={onClick}
        {...hoverHandlers}
        className={cn(
          "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl p-0 outline-none transition-transform focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95",
          className,
        )}
        style={{ width: size, height: size }}
      >
        {media}
      </button>
    );
  }

  return (
    <span
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      {...hoverHandlers}
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {media}
    </span>
  );
}
