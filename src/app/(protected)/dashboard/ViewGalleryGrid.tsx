"use client";

import { useEffect, useRef, useState } from "react";

import { SortableList } from "@/components/SortableRow";
import type { DashboardViewTab } from "@/lib/dashboardViews/views";
import type { StoredViewPreview } from "@/lib/dashboard/viewPreview";
import { isGalleryNavKey, nextCardIndex } from "@/lib/ui/viewGalleryNav";

import { ViewSwitcherCard } from "./ViewSwitcherCard";

/**
 * The gallery's card grid — one composite widget (docs/dashboard-views.md §1.1).
 *
 * Roving tabindex: only the focused card's handle, body and ⋮ are Tab stops, so
 * a 20-view gallery is not 60 Tab presses. Arrow keys (and Home/End) move
 * between cards by the grid's rendered column count; the body is the focus
 * target, and Tab moves into that card's controls. `role="list"` gives the
 * collection a name without inventing a grid's row/cell structure over an
 * auto-fill CSS grid.
 *
 * The grid also owns the open-time choreography: the active card is focused by
 * Mantine's focus trap (`data-autofocus` on the card body), and this component
 * scrolls it into view if it sits below the fold.
 */

export interface ViewGalleryGridProps {
  tabs: readonly DashboardViewTab[];
  activeId: string;
  previews: ReadonlyMap<string, StoredViewPreview>;
  activePreview: StoredViewPreview | null;
  previewsHydrated: boolean;
  dragEnabled: boolean;
  canManage: boolean;
  onMove: (id: string, toIndex: number) => void;
  onSelect: (tab: DashboardViewTab, rect: DOMRect) => void;
  onTabIntent: (tab: DashboardViewTab) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

function activeIndex(tabs: readonly DashboardViewTab[], activeId: string): number {
  const index = tabs.findIndex((tab) => tab.id === activeId);
  return index >= 0 ? index : 0;
}

export function ViewGalleryGrid({
  tabs,
  activeId,
  previews,
  activePreview,
  previewsHydrated,
  dragEnabled,
  canManage,
  onMove,
  onSelect,
  onTabIntent,
  onDragStart,
  onDragEnd,
}: ViewGalleryGridProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const interactedRef = useRef(false);
  const [focusedIndex, setFocusedIndex] = useState(() => activeIndex(tabs, activeId));
  const safeFocused = Math.max(0, Math.min(focusedIndex, tabs.length - 1));

  // The active card may be below the fold (20 views). Focus lands on it via the
  // dialog's `data-autofocus`, but the focus trap's scroll and the panel's
  // zoom-in transition race a one-shot layout read, so align the modal body
  // explicitly — immediately and again once the enter transition has settled.
  // Any real interaction (a drag, a wheel, a nav key) cancels the late pass, so
  // it can never yank the body after the user has taken over.
  useEffect(() => {
    const grid = gridRef.current;
    const active = grid?.querySelector<HTMLElement>('[data-active="true"]');
    const body = grid?.closest<HTMLElement>(".mantine-Modal-body");
    if (!grid || !active || !body) return;
    const align = () => {
      if (interactedRef.current) return;
      const inset = 8;
      const bodyRect = body.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const cardIsTaller = activeRect.height > bodyRect.height - inset * 2;
      if (
        activeRect.top < bodyRect.top + inset ||
        (cardIsTaller && activeRect.bottom > bodyRect.bottom)
      ) {
        body.scrollTop += activeRect.top - bodyRect.top - inset;
      } else if (activeRect.bottom > bodyRect.bottom - inset) {
        body.scrollTop += activeRect.bottom - bodyRect.bottom + inset;
      }
    };
    const frame = requestAnimationFrame(align);
    const timer = window.setTimeout(align, 360);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);

  const previewFor = (tab: DashboardViewTab): StoredViewPreview | null => {
    if (tab.id === activeId && activePreview !== null) {
      return activePreview;
    }
    return previews.get(tab.id) ?? null;
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isGalleryNavKey(event.key)) return;
    // Only the card body drives the grid; the handle's keyboard sensor owns
    // its own Arrow keys while a drag is active.
    const target = event.target as HTMLElement;
    if (!target.classList.contains("c2-view-card-body")) return;
    const grid = gridRef.current;
    if (!grid) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
    const next = nextCardIndex(event.key, safeFocused, columns, tabs.length);
    if (next === null) return;
    event.preventDefault();
    interactedRef.current = true;
    setFocusedIndex(next);
    const bodies = grid.querySelectorAll<HTMLElement>(".c2-view-card-body");
    bodies[next]?.focus();
  };

  const handleFocusCapture = (event: React.FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>("[data-card-index]");
    const index = Number(card?.dataset.cardIndex);
    if (Number.isInteger(index) && index >= 0 && index !== focusedIndex) {
      setFocusedIndex(index);
    }
  };

  return (
    <div
      ref={gridRef}
      className="c2-view-gallery-grid"
      role="list"
      aria-label="Saved views"
      onKeyDown={handleKeyDown}
      onFocusCapture={handleFocusCapture}
      onPointerDownCapture={() => {
        interactedRef.current = true;
      }}
      onWheelCapture={() => {
        interactedRef.current = true;
      }}
    >
      <SortableList
        keys={tabs.map((tab) => tab.id)}
        onMove={onMove}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        {tabs.map((tab, index) => (
          <ViewSwitcherCard
            key={tab.id}
            tab={tab}
            index={index}
            active={tab.id === activeId}
            preview={previewFor(tab)}
            previewsHydrated={previewsHydrated}
            dragEnabled={dragEnabled}
            canManage={canManage}
            tabCount={tabs.length}
            tabbable={index === safeFocused}
            onSelect={onSelect}
            onTabIntent={onTabIntent}
          />
        ))}
      </SortableList>
    </div>
  );
}
