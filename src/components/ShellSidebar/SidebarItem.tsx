"use client";

/**
 * One sidebar row, in both of its modes.
 *
 * The expanded row is icon + label; the 64px rail is the icon alone with the
 * label on a right-side tooltip. Both are the same `<Link>` with the same
 * accessible name, so collapsing never changes what a screen reader or the
 * keyboard hears, and both carry the optimistic press feedback (`PendingDim`)
 * and the amber count pill (`NavIcon`) the mobile footer already uses.
 *
 * The row is hand-rolled on `UnstyledButton` rather than Mantine's `NavLink`
 * because the active state must survive greyscale: `NavLink`'s vocabulary is a
 * tint (plus accent text), which is colour alone. Here the active row is tint +
 * semibold + a 3px accent bar (`.c2-side-item--active` in globals.css), and the
 * rail keeps the same bar beside a 40px square row — the states are specified in
 * docs/desktop-responsive.md §1.2.
 */

import { Tooltip, UnstyledButton } from "@mantine/core";
import Link from "next/link";

import { NavIcon, PendingDim, navAriaLabel, type NavItem } from "@/components/navChrome";

interface SidebarRowProps {
  active: boolean;
  collapsed: boolean;
  /** Namespace for the shared activity bar's busy key (nav vs. utility rows). */
  busyKey?: string;
}

function rowClassName(active: boolean, collapsed: boolean): string {
  return [
    "c2-side-item",
    active ? "c2-side-item--active" : "",
    collapsed ? "c2-side-item--rail" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** A sidebar destination. */
export function SidebarItem({
  item,
  active,
  collapsed,
  onTap,
  busyKey = "side",
}: SidebarRowProps & {
  item: NavItem;
  onTap: () => void;
}) {
  const row = (
    <UnstyledButton
      component={Link}
      href={item.href}
      onClick={onTap}
      className={rowClassName(active, collapsed)}
      aria-label={navAriaLabel(item)}
      aria-current={active ? "page" : undefined}
    >
      <PendingDim busyKey={`${busyKey}:${item.href}`}>
        <NavIcon item={item} />
      </PendingDim>
      {!collapsed && <span className="c2-side-item__label">{item.label}</span>}
    </UnstyledButton>
  );

  return collapsed ? (
    <Tooltip label={item.label} position="right" withArrow>
      {row}
    </Tooltip>
  ) : (
    row
  );
}

/**
 * A sidebar row that runs an in-app surface instead of navigating (Guide). Same
 * shape, states and tooltip rule as a destination, with `aria-current` dropped
 * because it can never name the current page.
 */
export function SidebarAction({
  icon,
  label,
  collapsed,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  collapsed: boolean;
  onClick: () => void;
}) {
  const row = (
    <UnstyledButton
      onClick={onClick}
      className={rowClassName(false, collapsed)}
      aria-label={label}
    >
      {icon}
      {!collapsed && <span className="c2-side-item__label">{label}</span>}
    </UnstyledButton>
  );

  return collapsed ? (
    <Tooltip label={label} position="right" withArrow>
      {row}
    </Tooltip>
  ) : (
    row
  );
}
