"use client";

import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import { ActionIcon, Box, Group, Loader, Tabs, Text, Tooltip } from "@mantine/core";
import { IconChevronDown, IconPlus } from "@tabler/icons-react";

import { RailEdgeControl } from "@/components/RailEdgeControl";
import { SortableList, SortableRow } from "@/components/SortableRow";
import { useScrollEdges } from "@/lib/ui/scrollEdges";
import { useDashboardTabStatus } from "./DashboardDataContext";
import { useViewActions, ViewRowMenu } from "./ViewActions";
import { ViewListPopover } from "./ViewListPopover";
import { VIEW_TAB_META } from "./viewMeta";
import type { DashboardViewTab } from "@/lib/dashboardViews/views";

/**
 * The desktop view rail — and, since the Manage-views modal merged into it, the
 * management surface at this size (docs/dashboard-views.md §1.1). It renders
 * inside the chrome's single desktop row, beside the period label and the date
 * controls, which makes it the row's **only flexible element**: it takes what
 * the date controls leave and pans horizontally when there are more views than
 * fit, with the shared edge affordance (`RailEdgeControl` + `useScrollEdges`,
 * the bottom-nav / Settings-strip idiom) signalling the clipped side. The
 * trailing chevron opens the same manageable popover the mobile pill and the
 * compact navigator trigger open, and it sits **outside** the scroller — so an
 * overflowed rail is manageable without panning it, and ⌄ stays reachable.
 * Each tab is a sortable row: a drag handle leads and the ⋮ menu (Share / Edit /
 * Delete) trails, both revealed on hover/focus and always shown on touch
 * (`.c2-tab-affordance` in globals.css — the affordances reserve their width, so
 * revealing never shifts the rail).
 *
 * Extracted from `DashboardView` so it reads the shared `ViewActions` context
 * (the optimistic reorder engine both lists share) without re-rendering the
 * whole view.
 */

/**
 * The rail's edge fade: the shared control ramps from the surface colour across
 * its whole 44px band, which is right over the bottom nav's opaque footer and
 * its icon tiles. Here the outer two-thirds stay fully opaque and only the
 * inner third ramps, so the chevron (centred in the band) sits on a clean wash
 * and the clipped tab label dissolves beneath it.
 */
const railEdgeFade = (side: "left" | "right") =>
  `linear-gradient(to ${side === "left" ? "right" : "left"}, var(--mantine-color-default) 0%, var(--mantine-color-default) 68%, transparent 100%)`;

export interface ViewTabStripProps {
  /** The optimistic active tab id (leads the server-resolved active view). */
  activeId: string;
  /** Switch to a tab (the optimistic `switchTab`). */
  onSwitch: (tab: DashboardViewTab) => void;
  /** Warm a tab's renderer chunk + prefetch its target URL on hover/focus/press. */
  onIntent: (tab: DashboardViewTab) => void;
  /** Layout hooks from the chrome row (its flex basis / min-width live here). */
  className?: string;
}

export function ViewTabStrip({ activeId, onSwitch, onIntent, className }: ViewTabStripProps) {
  const { displayTabs, dragEnabled, canManageViews, moveTo, openAddView } = useViewActions();

  // The rail pans when the row leaves it less than its content. After a tab
  // change (tab tap, `?view=` deep link, cold start) bring the active tab into
  // view if it sits outside the visible rail; a direct tap is already visible so
  // this is a no-op there. `block: "nearest"` keeps the scroll inside the
  // rail instead of moving the page vertically.
  const tabListElRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const list = tabListElRef.current;
    if (!list) {
      return;
    }
    const active = list.querySelector<HTMLElement>('[data-active="true"]');
    if (!active) {
      return;
    }
    const listRect = list.getBoundingClientRect();
    const tabRect = active.getBoundingClientRect();
    if (tabRect.left < listRect.left || tabRect.right > listRect.right) {
      active.scrollIntoView({
        behavior:
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeId]);
  const edges = useScrollEdges(tabListElRef);

  return (
    <Group align="center" wrap="nowrap" gap={0} className={className}>
      <Box style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <SortableList
          keys={displayTabs.map((tab) => tab.id)}
          onMove={(id, toIndex) => void moveTo(id, toIndex)}
        >
          <Tabs
            value={activeId}
            onChange={(next) => {
              if (!next) return;
              const tab = displayTabs.find((candidate) => candidate.id === next);
              if (tab) onSwitch(tab);
            }}
            aria-label="Calendar view"
            styles={{ tab: { flex: "0 0 auto" } }}
          >
            <Tabs.List ref={tabListElRef} className="c2-view-rail-list">
              {displayTabs.map((tab, index) => (
                <SortableRow
                  key={tab.id}
                  id={tab.id}
                  index={index}
                  name={tab.name}
                  enabled={dragEnabled}
                  handleSize={28}
                  handleIconSize={16}
                >
                  {({ ref, handle }) => (
                    <StripItem innerRef={ref} handle={handle}>
                      <DashboardTab
                        tab={tab}
                        icon={VIEW_TAB_META[tab.kind].icon}
                        onIntent={() => onIntent(tab)}
                        canManage={canManageViews}
                        tabCount={displayTabs.length}
                      />
                    </StripItem>
                  )}
                </SortableRow>
              ))}
              {/* Trailing "Add view" affordance: the last item in the
                scrolling strip, so creating a view is one tap.
                `role="presentation"` keeps the button out of the tablist's
                direct children. */}
              {canManageViews && (
                <Box
                  component="span"
                  role="presentation"
                  style={{ display: "inline-flex", alignItems: "center" }}
                >
                  <Tooltip
                    label="Add view"
                    position="bottom"
                    events={{ hover: true, focus: true, touch: true }}
                  >
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size={36}
                      ml={4}
                      aria-label="Add view"
                      title="Add view"
                      onClick={openAddView}
                      style={{ flex: "0 0 auto" }}
                    >
                      <IconPlus size={18} />
                    </ActionIcon>
                  </Tooltip>
                </Box>
              )}
            </Tabs.List>
          </Tabs>
        </SortableList>
        {/* Edge affordances ride the non-scrolling wrapper (an absolutely
            positioned child of the scroller would scroll away with the tabs).
            `pointer-events: none`, so a faded edge never blocks a tap on a
            half-visible tab; panning is a swipe, a wheel, or a keyboard move to
            the next tab. The fade is a plateau rather than the bottom nav's
            plain ramp: rail items are words, and the shared chevron sits in the
            middle of the band — over a still-crisp label it reads as a typo, so
            the outer two-thirds stay fully opaque and the label dissolves under
            the hint. */}
        <RailEdgeControl side="left" hidden={edges.atStart} fade={railEdgeFade("left")} />
        <RailEdgeControl side="right" hidden={edges.atEnd} hint fade={railEdgeFade("right")} />
      </Box>
      {/* The All-views chevron opens the manageable popover (the same list the
          mobile pill and the compact trigger open): with the modal gone it is
          the overflow path for a long rail — every tab reachable, reorderable,
          and ⋮-able in one place. Outside the scroller, so it never pans away. */}
      {canManageViews && displayTabs.length > 1 && (
        <ViewListPopover
          position="bottom-end"
          activeId={activeId}
          target={
            <ActionIcon
              variant="subtle"
              color="gray"
              size={36}
              ml={4}
              aria-label="All views"
              title="All views"
              style={{ flex: "0 0 auto" }}
            >
              <IconChevronDown size={18} />
            </ActionIcon>
          }
        />
      )}
    </Group>
  );
}

/**
 * One strip item: the sortable wrapper (the dnd-kit node) around the tab. The
 * grip and the ⋮ live *beside* the tab button — never inside it — so the tab
 * stays a valid `<button role="tab">`; the wrapper is `role="presentation"`,
 * the same idiom the Add-view button already uses inside `Tabs.List`.
 */
function StripItem({
  innerRef,
  handle,
  children,
}: {
  innerRef: (element: Element | null) => void;
  handle: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box
      component="span"
      role="presentation"
      ref={innerRef}
      className="c2-view-tab"
      style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}
    >
      {handle && <span className="c2-tab-affordance">{handle}</span>}
      {children}
    </Box>
  );
}

/**
 * One view tab. Extracted and memoized so the frequent per-tab load-state ticks
 * (background preload) re-render only the tab strip — the status comes from its
 * own context, so the whole view doesn't re-render when a tab turns warm. The
 * trailing ⋮ menu is the row's management entry (Share / Edit / Delete).
 */
const DashboardTab = memo(function DashboardTab({
  tab,
  icon,
  onIntent,
  canManage,
  tabCount,
}: {
  tab: DashboardViewTab;
  icon: ReactNode;
  /** Warm the tab's renderer chunk and prefetch its target URL on hover/focus/press. */
  onIntent: () => void;
  /** The account owns stored views — gates the trailing ⋮ menu. */
  canManage: boolean;
  tabCount: number;
}) {
  const tabStatus = useDashboardTabStatus();
  // fresh = solid; loading = a small amber spinner in the tab's top-right corner
  // (the active tab's own read). There is no not-loaded treatment: a tab's data
  // is fetched only when it is tapped, so an unloaded tab reads as a normal tab
  // instead of a greyed-out one. The spinner is absolutely positioned, so the
  // tab is its positioning context (and clips it to the tab's rounded edge).
  const status = tabStatus[tab.id] ?? "fresh";
  return (
    <>
      <Tabs.Tab
        value={tab.id}
        title={tab.name}
        aria-busy={status === "loading" || undefined}
        style={{ position: "relative", overflow: "hidden" }}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        onPointerDown={onIntent}
        onTouchStart={onIntent}
      >
        <Group gap="xs" justify="center" wrap="nowrap" style={{ minWidth: 0 }}>
          {icon}
          <Text
            fw={600}
            size="sm"
            title={tab.name}
            style={{
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {tab.name}
          </Text>
        </Group>
        {status === "loading" && (
          <Loader size={9} color="accent" className="c2-tab-spinner c2-fade-in" aria-hidden />
        )}
      </Tabs.Tab>
      {canManage && (
        <span className="c2-tab-affordance">
          <ViewRowMenu tab={tab} tabCount={tabCount} size={28} iconSize={16} />
        </span>
      )}
    </>
  );
});
