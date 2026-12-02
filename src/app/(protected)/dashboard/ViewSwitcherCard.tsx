"use client";

import { memo, useRef } from "react";
import { Loader, UnstyledButton } from "@mantine/core";

import { SortableRow } from "@/components/SortableRow";
import { useMotion } from "@/components/MotionProvider";
import { useDashboardTabStatus } from "./DashboardDataContext";
import { ViewRowMenu } from "./ViewActions";
import { ViewPreview } from "./ViewPreview";
import { VIEW_TAB_META } from "./viewMeta";
import {
  DASHBOARD_VIEW_KIND_LABELS,
  type DashboardViewTab,
} from "@/lib/dashboardViews/views";
import {
  previewPeriodLabel,
  viewCardStatusLabel,
  type StoredViewPreview,
} from "@/lib/dashboard/viewPreview";

/**
 * One view in the gallery (docs/dashboard-views.md §1.1).
 *
 * A sortable node whose body is the select target; the drag handle and the ⋮
 * management menu are siblings positioned on the preview's top corners — never
 * nested in the select button — so all three remain separate, keyboard-reachable
 * controls. Everything the card says is derived from the live tab (name, kind)
 * plus the remembered marker (period, freshness, preview); a marker whose kind
 * no longer matches the tab is treated as "not opened yet" and shows the
 * wireframe.
 *
 * Memoized because the gallery can hold 20 cards and a per-view load tick must
 * not repaint them all: the status line is the only part subscribed to the tab
 * status map (the rail's `DashboardTab` trick). `tabbable` implements the
 * roving-tabindex grid — only the focused card's three controls are Tab stops.
 */

export interface ViewSwitcherCardProps {
  tab: DashboardViewTab;
  index: number;
  active: boolean;
  preview: StoredViewPreview | null;
  /** The device preview store's first read has settled. */
  previewsHydrated: boolean;
  dragEnabled: boolean;
  canManage: boolean;
  tabCount: number;
  /** The roving-tabindex owner (one Tab stop per card). */
  tabbable: boolean;
  /** Select the view; the rect feeds the expand-into-the-grid fly layer. */
  onSelect: (tab: DashboardViewTab, rect: DOMRect) => void;
  /** Warm this tab's renderer chunk + prefetch its URL. */
  onTabIntent: (tab: DashboardViewTab) => void;
}

export const ViewSwitcherCard = memo(function ViewSwitcherCard({
  tab,
  index,
  active,
  preview,
  previewsHydrated,
  dragEnabled,
  canManage,
  tabCount,
  tabbable,
  onSelect,
  onTabIntent,
}: ViewSwitcherCardProps) {
  const motion = useMotion();
  const menuRef = useRef<HTMLSpanElement | null>(null);
  const meta = VIEW_TAB_META[tab.kind];
  const showKind = tab.name !== DASHBOARD_VIEW_KIND_LABELS[tab.kind];
  const previewMatches = preview !== null && preview.kind === tab.kind;
  const period = previewMatches
    ? previewPeriodLabel(preview.kind, preview.month, preview.date, preview.weekStartsOn)
    : null;
  const metaLine = [showKind ? meta.label : null, period].filter(Boolean).join(" · ");
  const status = viewCardStatusLabel({
    active,
    hasPreview: previewMatches,
    savedAt: previewMatches ? preview.savedAt : 0,
    hydrated: previewsHydrated,
  });

  return (
    <SortableRow
      id={tab.id}
      index={index}
      name={tab.name}
      enabled={dragEnabled}
      handleSize={40}
      handleIconSize={18}
      handleTabIndex={tabbable ? 0 : -1}
      transition={{ duration: motion.duration.standard, easing: motion.easing.out }}
    >
      {({ ref, handle }) => (
        <div
          ref={ref}
          className="c2-view-card"
          data-active={active || undefined}
          data-card-index={index}
          role="listitem"
        >
          {/* DOM order matches the visual order (handle → body → menu) so the
              keyboard tab sequence inside the focused card is handle, card, ⋮. */}
          {handle && (
            <span className="c2-view-card-control c2-view-card-control--start">{handle}</span>
          )}
          <UnstyledButton
            className="c2-view-card-body"
            tabIndex={tabbable ? 0 : -1}
            // Mantine's dialog focus trap lands here on open (the active card).
            data-autofocus={active ? "" : undefined}
            onClick={(event) => onSelect(tab, event.currentTarget.getBoundingClientRect())}
            onPointerEnter={() => onTabIntent(tab)}
            onFocus={() => onTabIntent(tab)}
            onPointerDown={() => onTabIntent(tab)}
            onTouchStart={() => onTabIntent(tab)}
            aria-current={active ? "true" : undefined}
          >
            <ViewPreview preview={preview} kind={tab.kind} className="c2-view-card-thumb" />
            <span className="c2-view-card-name" title={tab.name}>
              {tab.name}
            </span>
            {metaLine !== "" && <span className="c2-view-card-meta">{metaLine}</span>}
            <ViewCardStatus tabId={tab.id} status={status} />
          </UnstyledButton>
          {canManage && (
            <span
              ref={menuRef}
              className="c2-view-card-control c2-view-card-control--end"
            >
              <ViewRowMenu
                tab={tab}
                tabCount={tabCount}
                size={40}
                iconSize={18}
                tabIndex={tabbable ? 0 : -1}
                // Make the card's own ⋮ the last active element before the
                // dialog opens, so Mantine's returnFocus lands back here.
                beforeAction={() =>
                  menuRef.current?.querySelector<HTMLElement>("button")?.focus()
                }
              />
            </span>
          )}
        </div>
      )}
    </SortableRow>
  );
});

/**
 * The card's status line. Only this component subscribes to the per-tab load
 * map, so a background view load re-renders one line instead of every card.
 * The status words come from the pure `viewCardStatusLabel`; a tab-data load
 * takes precedence ("Loading" + spinner).
 */
function ViewCardStatus({ tabId, status }: { tabId: string; status: string }) {
  const loading = useDashboardTabStatus()[tabId] === "loading";
  const previewPending = status === "Loading preview";
  return (
    <span className="c2-view-card-status" aria-busy={loading || previewPending || undefined}>
      {loading && <Loader size={9} color="accent" aria-hidden />}
      {loading ? "Loading" : status}
    </span>
  );
}
