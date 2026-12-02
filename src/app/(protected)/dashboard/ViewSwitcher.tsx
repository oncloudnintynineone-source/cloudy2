"use client";

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";
import { Button, Group, Text } from "@mantine/core";
import { useMediaQuery, useViewportSize } from "@mantine/hooks";
import { IconPlus } from "@tabler/icons-react";

import { MotionModal } from "@/components/MotionModal";
import { useMotion } from "@/components/MotionProvider";
import { NARROW_MEDIA_QUERY } from "@/lib/theme";
import { modalZoomTransitionProps } from "@/lib/motion/transitions";
import type { Rect } from "@/lib/motion/origin";
import { lowEndTierActive, prefersReducedMotion } from "@/lib/ui/viewTransition";
import type { DashboardViewTab } from "@/lib/dashboardViews/views";
import type { StoredViewPreview } from "@/lib/dashboard/viewPreview";

import { useViewActions } from "./ViewActions";
import { ViewGalleryGrid } from "./ViewGalleryGrid";
import { ViewSwitchFly } from "./ViewSwitchFly";

/**
 * The view gallery — one surface behind every view trigger
 * (docs/dashboard-views.md §1.1).
 *
 * The old view-list popover listed names; this shows each saved view as a card
 * with a remembered miniature of what it last showed, its ⋮ management menu and
 * a drag handle, and selecting a card animates that card out into the grid. The
 * panel grows from the tapped trigger (`modalZoomTransitionProps`, the app's
 * existing zoom-from-origin idiom); the calendar dims behind it.
 *
 * This component owns the surface, the trigger-origin state, the card selection
 * and the fly orchestration. The card grid (roving keyboard focus) and the fly
 * layer are separate components; management stays in `ViewActionsProvider`. An
 * open Edit/Share/Delete dialog suspends the gallery's own Escape/outside close
 * so the two surfaces cannot fold away together.
 */

export interface ViewSwitcherProps {
  /** The trigger element; gets the open/close handler merged into its `onClick`. */
  target: ReactElement;
  /** The optimistic active tab id (leads the server-resolved active view). */
  activeId: string;
  /** Remembered markers by tab id (device store / in-memory map). */
  previews: ReadonlyMap<string, StoredViewPreview>;
  /** The active view's live marker, built from the currently rendered data. */
  activePreview: StoredViewPreview | null;
  /** The device store's first read has settled. */
  previewsHydrated: boolean;
}

interface FlyState {
  rect: Rect;
  tab: DashboardViewTab;
  preview: StoredViewPreview | null;
}

const GALLERY_MAX_WIDTH = 1040;

export function ViewSwitcher({
  target,
  activeId,
  previews,
  activePreview,
  previewsHydrated,
}: ViewSwitcherProps) {
  const motion = useMotion();
  const viewport = useViewportSize();
  const isNarrow = useMediaQuery(NARROW_MEDIA_QUERY);
  const {
    displayTabs,
    canManageViews,
    dragEnabled,
    dialogOpen,
    moveTo,
    openAddView,
    navigate,
    onTabIntent,
  } = useViewActions();

  const [opened, setOpened] = useState(false);
  const [originRect, setOriginRect] = useState<Rect | null>(null);
  const [openedAtActiveId, setOpenedAtActiveId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fly, setFly] = useState<FlyState | null>(null);

  const close = useCallback(() => setOpened(false), []);

  // `navigate` (DashboardView's `switchTab`) is re-created on every dashboard
  // render; keep the select handler stable through a ref so memoized cards do
  // not re-render on unrelated chrome updates.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  // Mantine only wires the toggle click for *uncontrolled* modals; a
  // controlled surface toggles its own target. The handler is merged so the
  // caller's own click handler (if any) still runs. `aria-haspopup="dialog"`
  // rides the trigger (the merged props win over the trigger's own).
  const toggleTarget = isValidElement<{
    onClick?: (event: MouseEvent<HTMLElement>) => void;
    "aria-haspopup"?: string;
  }>(target)
    ? cloneElement(target, {
        "aria-haspopup": "dialog",
        onClick: (event: MouseEvent<HTMLElement>) => {
          target.props.onClick?.(event);
          setOriginRect(event.currentTarget.getBoundingClientRect());
          setOpenedAtActiveId(activeId);
          setOpened((open) => !open);
        },
      })
    : target;

  // Fold the gallery away when a create/delete/share-import switches the view
  // while it is open (an explicit card select closes it itself). Adjusting
  // state during render — the codebase's derived-state pattern — rather than an
  // effect avoids a cascading render.
  if (opened && openedAtActiveId !== null && openedAtActiveId !== activeId) {
    setOpened(false);
  }

  const galleryWidth = Math.min(
    GALLERY_MAX_WIDTH,
    Math.max(280, viewport.width - (viewport.width < 640 ? 24 : 48)),
  );
  const transitionProps = useMemo(
    () =>
      modalZoomTransitionProps(
        motion,
        originRect,
        { w: viewport.width, h: viewport.height },
        galleryWidth,
      ),
    [motion, originRect, viewport.width, viewport.height, galleryWidth],
  );

  const previewFor = useCallback(
    (tab: DashboardViewTab): StoredViewPreview | null => {
      if (tab.id === activeId && activePreview !== null) {
        return activePreview;
      }
      return previews.get(tab.id) ?? null;
    },
    [activeId, activePreview, previews],
  );

  const handleSelect = useCallback(
    (tab: DashboardViewTab, rect: DOMRect) => {
      if (tab.id === activeId) {
        close();
        return;
      }
      const preview = previewFor(tab);
      const canFly =
        motion.duration.emphasized > 0 && !prefersReducedMotion() && !lowEndTierActive();
      if (canFly) {
        setFly({ rect, tab, preview });
      }
      close();
      navigateRef.current(tab, canFly ? { fromOverview: true } : undefined);
    },
    [activeId, close, motion.duration.emphasized, previewFor],
  );

  const handleAdd = useCallback(() => {
    close();
    openAddView();
  }, [close, openAddView]);

  const handleFlyDone = useCallback(() => setFly(null), []);

  return (
    <>
      {toggleTarget}
      <MotionModal
        opened={opened}
        onClose={close}
        title={
          <Group
            justify="space-between"
            align="center"
            wrap="nowrap"
            gap="sm"
            style={{ flex: 1, minWidth: 0 }}
          >
            <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
              <Text fw={700} size="md">
                Views
              </Text>
              <Text size="sm" c="dimmed">
                {displayTabs.length}
              </Text>
            </Group>
            {canManageViews && (
              <Button
                variant="default"
                size="compact-md"
                radius="md"
                leftSection={isNarrow ? undefined : <IconPlus size={16} />}
                aria-label="Add view"
                title="Add view"
                onClick={handleAdd}
              >
                {isNarrow ? <IconPlus size={16} /> : "Add view"}
              </Button>
            )}
          </Group>
        }
        centered
        size="auto"
        zIndex={200}
        // While dragging, a drop on the scrim must not close the panel; while an
        // Edit/Share/Delete dialog is above it, neither dismissal may reach the
        // gallery underneath.
        closeOnClickOutside={!dragging && !dialogOpen}
        closeOnEscape={!dragging && !dialogOpen}
        transitionProps={transitionProps}
        styles={{
          content: {
            width: galleryWidth,
            maxWidth: "none",
            maxHeight: "86vh",
            display: "flex",
            flexDirection: "column",
          },
          header: { flexShrink: 0 },
          title: { flex: 1, minWidth: 0 },
          body: { overflowY: "auto", minHeight: 0 },
        }}
      >
        <ViewGalleryGrid
          tabs={displayTabs}
          activeId={activeId}
          previews={previews}
          activePreview={activePreview}
          previewsHydrated={previewsHydrated}
          dragEnabled={dragEnabled}
          canManage={canManageViews}
          onMove={(id, toIndex) => void moveTo(id, toIndex)}
          onSelect={handleSelect}
          onTabIntent={onTabIntent}
          onDragStart={() => setDragging(true)}
          onDragEnd={() => setDragging(false)}
        />
      </MotionModal>
      {fly !== null &&
        typeof document !== "undefined" &&
        createPortal(
          <ViewSwitchFly
            rect={fly.rect}
            tab={fly.tab}
            preview={fly.preview}
            onDone={handleFlyDone}
          />,
          document.body,
        )}
    </>
  );
}
