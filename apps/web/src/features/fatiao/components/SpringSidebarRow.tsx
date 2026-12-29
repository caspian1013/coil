import { useLocation, useNavigate } from "@tanstack/react-router";
import { useGT, T } from "gt-react";
import { OrbitIcon } from "lucide-react";

import { Button } from "../../../components/ui/button";
import { SidebarMenuButton } from "../../../components/ui/sidebar";
import { useFatiaoMineCount } from "../useFatiao";

export function SpringSidebarRow() {
  const gt = useGT();
  const navigate = useNavigate();
  const mineCount = useFatiaoMineCount();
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
            void navigate({ to: "/spring", search: { view: "board" } });
          }}
          className="min-w-0 flex-1"
          aria-label={gt`发条`}
        >
          <OrbitIcon aria-hidden />
          <span className="truncate group-data-[collapsible=icon]:hidden">
            <T>发条</T>
          </span>
        </SidebarMenuButton>
        <Button
          type="button"
          size="micro"
          variant="ghost"
          className="group-data-[collapsible=icon]:hidden"
          aria-label={gt`等我：${{ count: mineCount }} 张卡片`}
          onClick={() => {
            void navigate({ to: "/spring", search: { view: "mine" } });
          }}
        >
          <span
            className={`rounded px-1.5 text-2xs font-semibold tabular-nums ${
              mineCount > 0 ? "bg-primary/15 text-primary" : "text-muted-foreground"
            }`}
          >
            {mineCount}
          </span>
        </Button>
      </div>
    </div>
  );
}
