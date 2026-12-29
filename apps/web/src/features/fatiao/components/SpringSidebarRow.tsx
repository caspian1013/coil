import { useLocation, useNavigate } from "@tanstack/react-router";
import { useGT, T } from "gt-react";
import { PlusIcon } from "lucide-react";

import { Button } from "../../../components/ui/button";
import { Kbd } from "../../../components/ui/kbd";
import { SidebarMenuButton } from "../../../components/ui/sidebar";
import { SharedTooltipTrigger } from "../../../components/ui/shared-tooltip";
import { isMacPlatform } from "../../../lib/utils";
import { openFatiaoQuickCapture } from "../quickCaptureStore";
import { useFatiaoMineCount } from "../useFatiao";
import { CoilIcon } from "./CoilIcon";

export function SpringSidebarRow() {
  const gt = useGT();
  const navigate = useNavigate();
  const mineCount = useFatiaoMineCount();
  const shortcut = isMacPlatform(navigator.platform) ? "⌘⇧J" : "Ctrl+Shift+J";
  const isOnSpring = useLocation({
    select: (location) => location.pathname === "/spring" || location.pathname === "/spring/",
  });
  return (
    <div className="min-w-0 px-2 pb-1">
      <div className="flex min-w-0 items-center gap-1">
        <SidebarMenuButton
          type="button"
          isActive={isOnSpring}
          onClick={() => {
            void navigate({ to: "/spring", search: { view: "tasks" } });
          }}
          className="min-w-0 flex-1"
          aria-label={gt`Coil`}
        >
          <CoilIcon aria-hidden />
          <span className="truncate group-data-[collapsible=icon]:hidden">
            <T>Coil</T>
          </span>
        </SidebarMenuButton>
        <div className="flex shrink-0 items-center gap-0.5 group-data-[collapsible=icon]:hidden">
          <SharedTooltipTrigger
            side="bottom"
            label={
              <span className="inline-flex items-center gap-1.5">
                <T>随手记一条</T>
                <Kbd>{shortcut}</Kbd>
              </span>
            }
            render={
              <Button
                type="button"
                size="icon-micro"
                variant="ghost-muted"
                aria-label={gt`随手记一条`}
                onClick={openFatiaoQuickCapture}
              />
            }
          >
            <PlusIcon aria-hidden />
          </SharedTooltipTrigger>
          {mineCount > 0 ? (
            <button
              type="button"
              aria-label={gt`等我：${{ count: mineCount }} 张卡片`}
              onClick={() => {
                void navigate({ to: "/spring", search: { view: "mine" } });
              }}
              className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md bg-primary/15 px-1.5 text-2xs font-semibold tabular-nums text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span>
                <T>等我</T>
              </span>
              <span>{mineCount}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
