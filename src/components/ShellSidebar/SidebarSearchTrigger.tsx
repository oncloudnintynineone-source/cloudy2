"use client";

/**
 * The sidebar's search trigger.
 *
 * ⌘/Ctrl-K already opens event search from every route (the shell binds it),
 * but the only *visible* way in was the header button on the calendar at `lg`+.
 * Printing the shortcut inside the trigger is what turns a hidden shortcut into
 * a discoverable affordance — the search itself is unchanged: the same
 * shell-owned modal, opened from this button's own rect so it still zooms out of
 * the trigger, and the same near-signal chunk preload.
 */

import { Kbd, Tooltip, UnstyledButton } from "@mantine/core";
import { useOs } from "@mantine/hooks";
import { IconSearch } from "@tabler/icons-react";

import { preloadEventSearchBody } from "@/components/EventSearchModal";
import type { Rect } from "@/lib/motion/origin";

export function SidebarSearchTrigger({
  collapsed,
  onOpen,
}: {
  collapsed: boolean;
  onOpen: (rect: Rect | null) => void;
}) {
  // The shortcut glyph follows the platform, so the trigger never teaches the
  // wrong key on Windows and Linux. macOS stacks the modifiers with no space
  // (⌘K); every other platform spells the word, which needs the gap to stay
  // readable inside the chip.
  const mac = useOs() === "macos";
  const mod = mac ? "⌘" : "Ctrl";
  const kbd = mac ? "⌘K" : "Ctrl K";
  const open = (target: HTMLElement) => onOpen(target.getBoundingClientRect());
  const warm = () => preloadEventSearchBody();

  const button = (
    <UnstyledButton
      className={`c2-side-search${collapsed ? " c2-side-search--rail" : ""}`}
      aria-label={`Search events (${mod}+K)`}
      onClick={(event) => open(event.currentTarget)}
      onPointerEnter={warm}
      onFocus={warm}
      onPointerDown={warm}
      onTouchStart={warm}
    >
      <IconSearch size={18} className="c2-side-search__icon" />
      {!collapsed && (
        <>
          <span className="c2-side-search__label">Search events</span>
          <Kbd className="c2-side-search__kbd">{kbd}</Kbd>
        </>
      )}
    </UnstyledButton>
  );

  return collapsed ? (
    <Tooltip label={`Search events · ${kbd}`} position="right" withArrow>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
