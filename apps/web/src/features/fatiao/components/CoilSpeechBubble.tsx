import { useMessages } from "gt-react";

import { cn } from "../../../lib/utils";
import { CoilAnimatedSticker } from "../themes/CoilAnimatedSticker";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { getCoilMemeSticker } from "../themes/stickerCatalog";
import { useCoilThemeStore } from "../themes/themeStore";

export function CoilSpeechBubble() {
  const m = useMessages();
  const bubble = useCoilThemeStore((state) => state.bubble);
  const dismissBubble = useCoilThemeStore((state) => state.dismissBubble);
  if (bubble === null) return null;
  const hasSticker = bubble.stickerId !== undefined;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-12 z-40 flex justify-center px-4 sm:justify-end sm:px-5">
      <button
        type="button"
        onClick={dismissBubble}
        data-coil-bubble-reaction={hasSticker ? "true" : "false"}
        className={cn(
          "coil-bubble pointer-events-auto inline-flex max-w-[min(26rem,86vw)] items-center gap-2 rounded-2xl border border-border/70 bg-popover/95 px-3 py-2 text-left text-xs leading-relaxed text-popover-foreground shadow-lg backdrop-blur",
          hasSticker && "items-start py-2.5",
        )}
      >
        {bubble.stickerId !== undefined ? (
          <CoilAnimatedSticker
            stickerId={bubble.stickerId}
            size={56}
            burstKey={bubble.id}
            playOnHover={false}
            rounded="xl"
            label={m(getCoilMemeSticker(bubble.stickerId).label)}
            className="coil-bubble-sticker shrink-0"
          />
        ) : (
          <CoilCompanionAvatar character={bubble.character} slot={bubble.slot} size={28} />
        )}
        <span
          className={cn(
            "min-w-0 whitespace-pre-wrap break-words",
            hasSticker ? "pt-1.5" : "pt-0.5",
          )}
        >
          {bubble.text}
        </span>
      </button>
    </div>
  );
}
