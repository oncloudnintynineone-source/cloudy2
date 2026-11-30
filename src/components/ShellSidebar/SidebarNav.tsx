"use client";

/**
 * The desktop sidebar (`AppShell.Navbar`), in its two width modes.
 *
 * Three zones top to bottom — the primary nav (labelled groups), the quiet
 * utility row (Settings, admins only) and one account row. The collapse toggle
 * belongs to none of them: it hangs as a drawer handle on the divider between
 * the column and the content (1.459), centred on the seam it moves — never over
 * a nav row. The brand
 * and the search trigger that used to sit above the nav were removed in 1.456:
 * the column is chrome around destinations, and search belongs in the header's
 * top right where it is visible on every page.
 * Only the groups scroll, so a short window can never clip Settings or the
 * account row.
 *
 * Rules this surface lives by (docs/desktop-responsive.md §1.2):
 * - The 240px column and the 64px rail are the same tree: collapsing changes
 *   what is *printed*, never what exists, so focus order and the accessible
 *   names survive the resize. Labels leave the tree (rather than fading to zero
 *   width) so a row can never wrap mid-animation.
 * - Group labels are decorative duplicates: each group is a real list carrying
 *   `aria-label`, mirroring the Settings tab strip's labelled groups.
 * - In the rail, groups stay visible as clusters split by a hairline — the
 *   structure is the reason for grouping, so it does not go away with the words.
 * - Every rail control wears a right-side tooltip; expanded rows need none.
 */

import { Tooltip, UnstyledButton } from "@mantine/core";
import { useOs } from "@mantine/hooks";
import { IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand } from "@tabler/icons-react";

import type { NavItem } from "@/components/navChrome";
import { SidebarItem } from "@/components/ShellSidebar/SidebarItem";
import type { SidebarGroup } from "@/lib/ui/sidebarNav";

export interface SidebarNavProps {
  groups: SidebarGroup<NavItem>[];
  /** The quiet trailing row (Settings for admins; empty for everyone else). */
  utility: NavItem[];
  collapsed: boolean;
  isActive: (item: NavItem) => boolean;
  onTap: (href: string) => void;
  onToggleCollapsed: () => void;
  /** The account row — the shell's single `UserMenu` instance at `lg`+. */
  account: React.ReactNode;
}

export function SidebarNav({
  groups,
  utility,
  collapsed,
  isActive,
  onTap,
  onToggleCollapsed,
  account,
}: SidebarNavProps) {
  // The shortcut hint follows the platform.
  const mod = useOs() === "macos" ? "⌘" : "Ctrl";
  const toggleWord = collapsed ? "Expand" : "Collapse";

  return (
    <div className={`c2-side${collapsed ? " c2-side--rail" : ""}`}>
      <div className="c2-side__scroll">
        {groups.map((group, index) => (
          <div className="c2-side__group" key={group.id}>
            {!collapsed && (
              <div className="c2-side__group-label" aria-hidden>
                {group.label}
              </div>
            )}
            <ul className="c2-side__list" aria-label={group.label}>
              {group.items.map((item) => (
                <li key={item.href}>
                  <SidebarItem
                    item={item}
                    active={isActive(item)}
                    collapsed={collapsed}
                    onTap={() => onTap(item.href)}
                  />
                </li>
              ))}
            </ul>
            {/* Rail: the cluster break stands in for the labels. */}
            {collapsed && index < groups.length - 1 && (
              <div className="c2-side__sep" aria-hidden />
            )}
          </div>
        ))}
      </div>

      {/* The collapse toggle hangs on the divider between the column and the
          content (1.459), vertically centred — a drawer handle on the seam it
          moves, never over a nav row. Absolutely positioned, so it never joins
          the tab order out of place — it sits here, right after the nav, so
          keyboard order is nav → toggle → Settings → account. */}
      <Tooltip label={`${toggleWord} sidebar · ${mod}B`} position="right" withArrow>
        <UnstyledButton
          className="c2-side__toggle"
          onClick={onToggleCollapsed}
          aria-label={`${toggleWord} sidebar (${mod}+B)`}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <IconLayoutSidebarLeftExpand size={20} />
          ) : (
            <IconLayoutSidebarLeftCollapse size={20} />
          )}
        </UnstyledButton>
      </Tooltip>

      {/* No hairline or padding for an empty zone — a non-admin has no row here
          at all, so the nav sits straight on the account row. */}
      {utility.length > 0 && (
        <div className="c2-side__utility">
          <ul className="c2-side__list" aria-label="Settings">
            {utility.map((item) => (
              <li key={item.href}>
                <SidebarItem
                  item={item}
                  active={isActive(item)}
                  collapsed={collapsed}
                  onTap={() => onTap(item.href)}
                  busyKey="side-utility"
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="c2-side__footer">{account}</div>
    </div>
  );
}
