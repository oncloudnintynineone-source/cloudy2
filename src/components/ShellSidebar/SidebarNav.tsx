"use client";

/**
 * The desktop sidebar (`AppShell.Navbar`), in its two width modes.
 *
 * Six zones top to bottom — identity, search, primary nav (labelled groups), the
 * quiet utility row, and one account row that carries the collapse toggle. Only
 * the primary groups scroll: the brand, search, utility row and footer stay
 * pinned, so a short window can never clip a destination.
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
import {
  IconBook,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
} from "@tabler/icons-react";
import { useState } from "react";

import { GuideSheet } from "@/components/GuideSheet";
import type { NavItem } from "@/components/navChrome";
import { SidebarAction, SidebarItem } from "@/components/ShellSidebar/SidebarItem";
import { SidebarBrand } from "@/components/ShellSidebar/SidebarBrand";
import { SidebarSearchTrigger } from "@/components/ShellSidebar/SidebarSearchTrigger";
import type { Rect } from "@/lib/motion/origin";
import type { SidebarGroup } from "@/lib/ui/sidebarNav";

export interface SidebarNavProps {
  groups: SidebarGroup<NavItem>[];
  /** The quiet row at the foot of the scroll area (Settings for admins). */
  utility: NavItem[];
  collapsed: boolean;
  isActive: (item: NavItem) => boolean;
  onTap: (href: string) => void;
  onToggleCollapsed: () => void;
  onOpenSearch: (rect: Rect | null) => void;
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
  onOpenSearch,
  account,
}: SidebarNavProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  // The shortcut hint follows the platform, matching the search trigger.
  const mod = useOs() === "macos" ? "⌘" : "Ctrl";
  const toggleWord = collapsed ? "Expand" : "Collapse";

  return (
    <div className={`c2-side${collapsed ? " c2-side--rail" : ""}`}>
      <div className="c2-side__top">
        <SidebarBrand collapsed={collapsed} />
        <SidebarSearchTrigger collapsed={collapsed} onOpen={onOpenSearch} />
      </div>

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

      <div className="c2-side__utility">
        <ul className="c2-side__list" aria-label="Help and settings">
          <li>
            <SidebarAction
              collapsed={collapsed}
              icon={<IconBook size={18} />}
              label="Guide"
              onClick={() => setGuideOpen(true)}
            />
          </li>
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

      <div className="c2-side__footer">
        {account}
        <Tooltip label={`${toggleWord} sidebar · ${mod}B`} position="top" withArrow>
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
      </div>

      <GuideSheet opened={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
