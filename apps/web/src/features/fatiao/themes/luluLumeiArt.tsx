import type { ReactNode } from "react";

import { cn } from "../../../lib/utils";
import coupleNapUrl from "./assets/lulu-lumei/couple-nap.webp";
import luluCelebrateUrl from "./assets/lulu-lumei/lulu-celebrate.webp";
import luluIdleUrl from "./assets/lulu-lumei/lulu-idle.webp";
import luluListenUrl from "./assets/lulu-lumei/lulu-listen.webp";
import luluNapUrl from "./assets/lulu-lumei/lulu-nap.webp";
import luluNotedUrl from "./assets/lulu-lumei/lulu-noted.webp";
import luluSecretUrl from "./assets/lulu-lumei/lulu-secret.webp";
import luluWaitingUrl from "./assets/lulu-lumei/lulu-waiting.webp";
import luluWorkingUrl from "./assets/lulu-lumei/lulu-working.webp";
import lumeiCelebrateUrl from "./assets/lulu-lumei/lumei-celebrate.webp";
import lumeiIdleUrl from "./assets/lulu-lumei/lumei-idle.webp";
import lumeiListenUrl from "./assets/lulu-lumei/lumei-listen.webp";
import lumeiNapUrl from "./assets/lulu-lumei/lumei-nap.webp";
import lumeiNotedUrl from "./assets/lulu-lumei/lumei-noted.webp";
import lumeiSecretUrl from "./assets/lulu-lumei/lumei-secret.webp";
import lumeiWaitingUrl from "./assets/lulu-lumei/lumei-waiting.webp";
import lumeiWorkingUrl from "./assets/lulu-lumei/lumei-working.webp";
import { useCoilThemeStore } from "./themeStore";
import {
  coilStickerKey,
  type CoilCharacterId,
  type CoilStickerKey,
  type CoilStickerSlot,
} from "./types";

export const DEFAULT_COIL_STICKERS: Readonly<Record<CoilStickerKey, string>> = {
  "lulu:idle": luluIdleUrl,
  "lulu:listen": luluListenUrl,
  "lulu:noted": luluNotedUrl,
  "lulu:working": luluWorkingUrl,
  "lulu:waiting": luluWaitingUrl,
  "lulu:celebrate": luluCelebrateUrl,
  "lulu:nap": luluNapUrl,
  "lulu:secret": luluSecretUrl,
  "lumei:idle": lumeiIdleUrl,
  "lumei:listen": lumeiListenUrl,
  "lumei:noted": lumeiNotedUrl,
  "lumei:working": lumeiWorkingUrl,
  "lumei:waiting": lumeiWaitingUrl,
  "lumei:celebrate": lumeiCelebrateUrl,
  "lumei:nap": lumeiNapUrl,
  "lumei:secret": lumeiSecretUrl,
  "couple:nap": coupleNapUrl,
};

export interface CoilCompanionAvatarProps {
  readonly character: CoilCharacterId;
  readonly slot: CoilStickerSlot;
  readonly size?: number;
  readonly className?: string;
  readonly onClick?: () => void;
  readonly label?: string;
}

export function CoilCompanionAvatar(props: CoilCompanionAvatarProps) {
  const key = coilStickerKey(props.character, props.slot);
  const customUrl = useCoilThemeStore((state) => state.customStickers[key]);
  const defaultSrc = DEFAULT_COIL_STICKERS[key];
  const size = props.size ?? 36;
  const art =
    customUrl !== undefined ? (
      <img
        src={customUrl}
        alt=""
        draggable={false}
        decoding="async"
        className="size-full rounded-lg object-contain"
      />
    ) : (
      <img
        src={defaultSrc}
        alt=""
        draggable={false}
        decoding="async"
        className="size-full rounded-full object-cover ring-1 ring-border/70 shadow-2xs"
      />
    );
  if (props.onClick !== undefined) {
    return (
      <button
        type="button"
        aria-label={props.label}
        onClick={props.onClick}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full p-0 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95",
          props.className,
        )}
        style={{ width: size, height: size }}
      >
        {art}
      </button>
    );
  }
  return (
    <span
      aria-hidden={props.label === undefined}
      role={props.label === undefined ? undefined : "img"}
      aria-label={props.label}
      className={cn("inline-flex shrink-0 items-center justify-center", props.className)}
      style={{ width: size, height: size }}
    >
      {art}
    </span>
  );
}

export interface CoilCoupleIllustrationProps {
  readonly className?: string;
  readonly onClick?: () => void;
  readonly label?: string;
}

export function CoilCoupleIllustration(props: CoilCoupleIllustrationProps) {
  const customUrl = useCoilThemeStore((state) => state.customStickers["couple:nap"]);
  const art =
    customUrl !== undefined ? (
      <img
        src={customUrl}
        alt=""
        draggable={false}
        decoding="async"
        className="block h-auto w-full rounded-2xl object-contain"
      />
    ) : (
      <img
        src={coupleNapUrl}
        alt=""
        draggable={false}
        decoding="async"
        className="block aspect-[3/2] w-full rounded-2xl border border-border/60 object-cover shadow-sm"
      />
    );
  const content: ReactNode = art;
  if (props.onClick !== undefined) {
    return (
      <button
        type="button"
        aria-label={props.label}
        onClick={props.onClick}
        className={cn(
          "block cursor-pointer rounded-2xl p-0 outline-none transition-transform focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-[0.98]",
          props.className,
        )}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      className={cn("block", props.className)}
      {...(props.label === undefined
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": props.label })}
    >
      {content}
    </div>
  );
}
