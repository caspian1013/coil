import { useEffect, useRef, useState, type RefObject } from "react";
import { useGT, useMessages, T } from "gt-react";
import { CheckIcon, ChevronDownIcon, PlusIcon, SunIcon } from "lucide-react";

import { Button } from "../../../components/ui/button";
import { Kbd } from "../../../components/ui/kbd";
import {
  Menu,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { textDirection } from "../../../textDirection";
import type { FatiaoProjectOption } from "../projectOptions";
import { coilQuickPlaceholder, resolveCoilCompanion } from "../themes/copy";
import { CoilCompanionAvatar } from "../themes/luluLumeiArt";
import { useCoilThemeStore } from "../themes/themeStore";
import type { CoilStickerSlot } from "../themes/types";

export interface FatiaoQuickComposerProps {
  readonly text: string;
  readonly onTextChange: (text: string) => void;
  readonly splitLines: ReadonlyArray<string> | null;
  readonly onSplitLinesChange: (lines: ReadonlyArray<string> | null) => void;
  readonly onSubmit: (input: {
    readonly text: string;
    readonly lines?: ReadonlyArray<string>;
  }) => void;
  readonly projectValue: string;
  readonly projectOptions: ReadonlyArray<FatiaoProjectOption>;
  readonly onProjectChange: (value: string) => void;
  readonly today: boolean;
  readonly onTodayChange: (next: boolean) => void;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly busy?: boolean;
}

export function FatiaoQuickComposer(props: FatiaoQuickComposerProps) {
  const gt = useGT();
  const m = useMessages();
  const coilSettings = useCoilThemeStore((state) => state.settings);
  const triggerBubble = useCoilThemeStore((state) => state.triggerBubble);
  const coilCompanion = resolveCoilCompanion(coilSettings);
  const coilActive = coilCompanion.isActive;
  const [composerFocused, setComposerFocused] = useState(false);
  const [notedPulse, setNotedPulse] = useState(false);
  const notedTimerRef = useRef<number | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the brief "noted" avatar pulse when the composer unmounts
  useEffect(() => {
    return () => {
      if (notedTimerRef.current !== null) window.clearTimeout(notedTimerRef.current);
    };
  }, []);

  const pulseNoted = () => {
    setNotedPulse(true);
    if (notedTimerRef.current !== null) window.clearTimeout(notedTimerRef.current);
    notedTimerRef.current = window.setTimeout(() => {
      notedTimerRef.current = null;
      setNotedPulse(false);
    }, 1_100);
  };

  const avatarSlot: CoilStickerSlot = notedPulse
    ? "noted"
    : composerFocused || props.text.trim().length > 0
      ? "listen"
      : "idle";
  const placeholder = coilActive ? coilQuickPlaceholder(coilSettings, m) : gt`随手记一件事…`;
  const selectedProject =
    props.projectOptions.find((option) => option.key === props.projectValue) ??
    props.projectOptions[0];
  const selectedLabel = selectedProject?.label ?? "";
  const unassignedOption = props.projectOptions.find((option) => option.isUnassigned) ?? null;
  const assignedOptions = props.projectOptions.filter((option) => !option.isUnassigned);

  return (
    <section className="flex flex-col rounded-xl border border-border/80 bg-card shadow-2xs transition-[border-color,box-shadow] focus-within:border-primary/45 focus-within:shadow-xs">
      <form
        className="flex items-center gap-2 px-3 py-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit({ text: props.text });
          if (coilActive && props.text.trim().length > 0) pulseNoted();
        }}
      >
        <PlusIcon aria-hidden className="size-4 shrink-0 text-primary" />
        <input
          ref={props.inputRef}
          value={props.text}
          maxLength={180}
          placeholder={placeholder}
          aria-label={coilActive ? placeholder : gt`随手记一件事`}
          autoComplete="off"
          dir="auto"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          onFocus={() => setComposerFocused(true)}
          onBlur={() => setComposerFocused(false)}
          onChange={(event) => {
            props.onTextChange(event.target.value);
            props.onSplitLinesChange(null);
            if (notedPulse) setNotedPulse(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
              event.preventDefault();
            }
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text/plain");
            const lines = pasted
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean);
            if (lines.length > 1) {
              event.preventDefault();
              props.onTextChange(lines.join("  "));
              props.onSplitLinesChange(lines);
            } else {
              props.onSplitLinesChange(null);
            }
          }}
        />
        <span className="pointer-fine:flex hidden items-center">
          <Kbd>/</Kbd>
        </span>
        {coilActive ? (
          <CoilCompanionAvatar
            character={coilCompanion.companionCharacter}
            slot={avatarSlot}
            size={36}
            label={gt`戳一下搭档`}
            onClick={() => triggerBubble("poke")}
            className="-me-0.5"
          />
        ) : null}
        <Button
          type="submit"
          size="sm"
          disabled={
            props.busy === true ||
            (props.text.trim().length === 0 && (props.splitLines?.length ?? 0) === 0)
          }
        >
          <T>记下</T>
        </Button>
      </form>
      {props.splitLines !== null && props.splitLines.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/50 bg-muted/25 px-3 py-2 text-xs">
          <span className="text-muted-foreground">
            {gt`检测到 ${{ count: props.splitLines.length }} 行文本`}
          </span>
          <span className="flex-1" />
          <Button
            type="button"
            size="micro"
            variant="ghost-muted"
            disabled={props.busy === true}
            onClick={() => props.onSubmit({ text: props.text })}
          >
            <T>按 1 条记下</T>
          </Button>
          <Button
            type="button"
            size="micro"
            variant="outline"
            disabled={props.busy === true}
            onClick={() =>
              props.onSubmit({
                text: props.text,
                lines: props.splitLines ?? [],
              })
            }
          >
            {gt`拆为 ${{ count: props.splitLines.length }} 条`}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 px-2.5 py-1.5">
        <Menu>
          <MenuTrigger
            render={
              <button
                type="button"
                aria-label={gt`归属项目`}
                className="inline-flex h-6 max-w-44 items-center gap-1.5 rounded-full px-2 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          >
            {selectedProject === undefined ? (
              <T>未分配</T>
            ) : selectedProject.isUnassigned ? (
              <>
                <span
                  aria-hidden
                  className={`inline-block size-1.5 shrink-0 rounded-full bg-current ${selectedProject.colorClassName}`}
                />
                <span>
                  <T>未分配</T>
                </span>
              </>
            ) : (
              <>
                <span
                  aria-hidden
                  className={`inline-block size-1.5 shrink-0 rounded-full bg-current ${selectedProject.colorClassName}`}
                />
                <span className="truncate" dir={textDirection(selectedLabel) ?? "auto"}>
                  {selectedLabel}
                </span>
              </>
            )}
            <ChevronDownIcon aria-hidden className="size-3 shrink-0 opacity-60" />
          </MenuTrigger>
          <MenuPopup align="start" side="top" width="content">
            {unassignedOption !== null ? (
              <MenuItem onClick={() => props.onProjectChange(unassignedOption.key)}>
                <span
                  aria-hidden
                  className={`inline-block size-1.5 shrink-0 rounded-full bg-current ${unassignedOption.colorClassName}`}
                />
                <MenuItemLabel>
                  <T>未分配</T>
                </MenuItemLabel>
                {selectedProject?.key === unassignedOption.key ? (
                  <CheckIcon aria-hidden className="ms-auto size-3.5" />
                ) : null}
              </MenuItem>
            ) : null}
            {assignedOptions.length > 0 && unassignedOption !== null ? <MenuSeparator /> : null}
            {assignedOptions.map((option) => (
              <MenuItem key={option.key} onClick={() => props.onProjectChange(option.key)}>
                <span
                  aria-hidden
                  className={`inline-block size-1.5 shrink-0 rounded-full bg-current ${option.colorClassName}`}
                />
                <MenuItemLabel dir={textDirection(option.label) ?? "auto"}>
                  {option.label}
                </MenuItemLabel>
                {selectedProject?.key === option.key ? (
                  <CheckIcon aria-hidden className="ms-auto size-3.5" />
                ) : null}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
        <button
          type="button"
          aria-pressed={props.today}
          onClick={() => props.onTodayChange(!props.today)}
          className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-2xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
            props.today
              ? "border-warning/30 bg-warning/15 text-warning-foreground"
              : "border-border/60 text-muted-foreground hover:bg-accent/50 hover:text-foreground"
          }`}
        >
          <SunIcon aria-hidden className="size-3.5" />
          <T>今天</T>
        </button>
      </div>
    </section>
  );
}
