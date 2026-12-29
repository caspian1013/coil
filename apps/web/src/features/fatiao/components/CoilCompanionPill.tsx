import { T, useGT, useMessages } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  CitrusIcon,
  HandIcon,
  PaletteIcon,
  Undo2Icon,
  VolumeXIcon,
} from "lucide-react";

import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import {
  coilCompanionStatusLabel,
  coilRoleOptionLabel,
  resolveCoilCompanion,
} from "../themes/copy";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { useCoilThemeStore } from "../themes/themeStore";

export interface CoilCompanionPillProps {
  readonly onOpenSettings: () => void;
  readonly onOpenOrangeNest: () => void;
}

export function CoilCompanionPill(props: CoilCompanionPillProps) {
  const gt = useGT();
  const m = useMessages();
  const settings = useCoilThemeStore((state) => state.settings);
  const setRoleId = useCoilThemeStore((state) => state.setRoleId);
  const setQuietMode = useCoilThemeStore((state) => state.setQuietMode);
  const setThemeId = useCoilThemeStore((state) => state.setThemeId);
  const triggerBubble = useCoilThemeStore((state) => state.triggerBubble);

  const companion = resolveCoilCompanion(settings);
  const statusLabel = coilCompanionStatusLabel(settings, m);

  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={gt`搭档菜单`}
            className="inline-flex h-8 max-w-44 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card/85 px-2 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <CoilCompanionAvatar character={companion.companionCharacter} slot="idle" size={22} />
        <span className="hidden truncate sm:inline">{statusLabel}</span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 opacity-60" />
      </MenuTrigger>
      <MenuPopup align="end" side="bottom" width="content">
        <MenuItem
          onClick={() => {
            setRoleId("lumei");
            triggerBubble("role_switched");
          }}
        >
          <MenuItemLabel>{coilRoleOptionLabel(settings, "lumei", m)}</MenuItemLabel>
          {settings.roleId === "lumei" ? (
            <CheckIcon aria-hidden className="ms-auto size-3.5" />
          ) : null}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setRoleId("lulu");
            triggerBubble("role_switched");
          }}
        >
          <MenuItemLabel>{coilRoleOptionLabel(settings, "lulu", m)}</MenuItemLabel>
          {settings.roleId === "lulu" ? (
            <CheckIcon aria-hidden className="ms-auto size-3.5" />
          ) : null}
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => triggerBubble("poke")}>
          <HandIcon aria-hidden />
          <MenuItemLabel>
            <T>戳一下</T>
          </MenuItemLabel>
        </MenuItem>
        <MenuItem onClick={() => setQuietMode(!settings.quietMode)}>
          <VolumeXIcon aria-hidden />
          <MenuItemLabel>
            <T>安静模式</T>
          </MenuItemLabel>
          {settings.quietMode ? <CheckIcon aria-hidden className="ms-auto size-3.5" /> : null}
        </MenuItem>
        <MenuItem onClick={props.onOpenOrangeNest}>
          <CitrusIcon aria-hidden />
          <MenuItemLabel>
            <T>橘子小窝与表情图鉴</T>
          </MenuItemLabel>
        </MenuItem>
        <MenuItem onClick={props.onOpenSettings}>
          <PaletteIcon aria-hidden />
          <MenuItemLabel>
            <T>自定义贴纸与主题设置</T>
          </MenuItemLabel>
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => setThemeId("minimal")}>
          <Undo2Icon aria-hidden />
          <MenuItemLabel>
            <T>切回默认极简</T>
          </MenuItemLabel>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
