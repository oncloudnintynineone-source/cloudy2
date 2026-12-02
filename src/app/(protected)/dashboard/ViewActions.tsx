"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ActionIcon, Menu } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDotsVertical, IconPencil, IconShare, IconTrash } from "@tabler/icons-react";

import { showToastNotification } from "@/components/ToastNotification";
import { useMotion } from "@/components/MotionProvider";
import { ROW_ACTION_ICON_SIZE, ROW_ACTION_SIZE } from "@/components/reorderUpDown";
import {
  changeDashboardViewKind,
  deleteDashboardView,
  renameDashboardView,
  reorderDashboardViews,
} from "@/lib/dashboardViews/actions";
import type { DashboardViewKind, DashboardViewTab } from "@/lib/dashboardViews/views";
import {
  isReorderArrowsEnabled,
  isReorderDragEnabled,
  type ReorderDrag,
} from "@/lib/settings/featureFlags";
import { moveToIndex, swapAdjacent, useReorderRows } from "@/lib/ui/reorderRows";
import { ViewActionDialogs } from "./ViewActionDialogs";

/**
 * The view gallery IS the management surface (docs/dashboard-views.md §1.1):
 * the old Manage-views modal and view-list popover are gone, and the two
 * affordances — drag-to-reorder and the per-card ⋮ menu (Share / Edit / Delete)
 * — live on the desktop tab strip and in the view gallery that every view
 * trigger opens.
 *
 * This provider owns the single source of truth both lists read: the optimistic
 * reorder engine (one `useReorderRows` over the account's tabs, so a drag in
 * either list repaints both) and the three nested dialogs. It is mounted once
 * by `DashboardViewImpl`; the strip tabs, the gallery cards and the gallery
 * shell consume it through `useViewActions()`.
 */

export interface ViewActionsValue {
  /** Tabs in strip order — authoritative order plus any optimistic override. */
  displayTabs: readonly DashboardViewTab[];
  /** Attach to an ancestor of the strip's `data-flip-container` list. */
  reorderContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Drag path: move a tab to an absolute index (optimistic + persisted). */
  moveTo: (id: string, toIndex: number) => Promise<boolean>;
  /** Chevron path (only when the locked reorder mode ever re-enables them). */
  move: (id: string, delta: 1 | -1) => Promise<boolean>;
  /** True while a reorder write is in flight. */
  reorderBusy: boolean;
  /** One of the Edit/Share/Delete dialogs is open above the gallery. */
  dialogOpen: boolean;
  /** Drag handles render (locked `reorderDrag` mode). */
  dragEnabled: boolean;
  /** Chevron pairs render (locked off; kept for the shared recipe). */
  arrowsEnabled: boolean;
  /** The account owns stored views — the only gate on the manage affordances. */
  canManageViews: boolean;
  openEdit: (tab: DashboardViewTab) => void;
  openShare: (tab: DashboardViewTab) => void;
  openDelete: (tab: DashboardViewTab) => void;
  openAddView: () => void;
  /** Switch to a tab (gallery card tap); `force` re-reads after a CRUD change,
   *  `fromOverview` suppresses the tab-switch nudge because the card fly-in owns
   *  the motion. */
  navigate: (
    tab: Pick<DashboardViewTab, "id" | "kind">,
    options?: { force?: boolean; fromOverview?: boolean },
  ) => void;
  /** Warm a tab's renderer chunk + prefetch its URL on row intent. */
  onTabIntent: (tab: Pick<DashboardViewTab, "id" | "kind">) => void;
}

export const ViewActionsContext = createContext<ViewActionsValue | null>(null);

export function useViewActions(): ViewActionsValue {
  const ctx = useContext(ViewActionsContext);
  if (ctx === null) {
    throw new Error("useViewActions must be used inside <ViewActionsProvider>");
  }
  return ctx;
}

export interface ViewActionsProviderProps {
  /** The account's tabs in strip order. */
  tabs: DashboardViewTab[];
  /** The tab currently rendered behind any dialog. */
  activeView: DashboardViewTab;
  canManageViews: boolean;
  /** Reorder interaction (Settings → Feature Flags). */
  reorderDrag: ReorderDrag;
  /** A list mutation landed (rename/reorder/non-active delete) — refresh. */
  onMutated: () => void;
  /** A view (and its remembered preview) was deleted. */
  onViewDeleted?: (tabId: string) => void;
  /** Patch one tab's definition (name/type) in the held snapshot so the strip
   *  and the gallery repaint instantly, before the follow-up re-read lands. */
  onApplyViewTab: (tab: DashboardViewTab) => void;
  /** Navigate to a tab (or the active tab's new kind after an edit). `force`
   *  forces a server re-read for a CRUD navigation whose tab list changed. */
  onNavigateToView: (
    tab: Pick<DashboardViewTab, "id" | "kind">,
    options?: { force?: boolean; fromOverview?: boolean },
  ) => void;
  /** Switch to a tab and open its filter dialog (the Edit dialog's Filters). */
  onEditFilters: (tab: DashboardViewTab) => void;
  /** Open the quick "Add view" dialog (the strip's + flow). */
  onAddView: () => void;
  /** Warm a tab's renderer chunk + prefetch its target URL on hover/focus/press. */
  onTabIntent: (tab: Pick<DashboardViewTab, "id" | "kind">) => void;
  children: ReactNode;
}

export function ViewActionsProvider({
  tabs,
  activeView,
  canManageViews,
  reorderDrag,
  onMutated,
  onViewDeleted,
  onApplyViewTab,
  onNavigateToView,
  onEditFilters,
  onAddView,
  onTabIntent,
  children,
}: ViewActionsProviderProps) {
  const dragEnabled = isReorderDragEnabled(reorderDrag);
  const arrowsEnabled = isReorderArrowsEnabled(reorderDrag);

  // "Edit view" dialog draft (name + kind in one place).
  const [editing, setEditing] = useState<DashboardViewTab | null>(null);
  const [editName, setEditName] = useState("");
  const [editKind, setEditKind] = useState<DashboardViewKind>("month");
  const [editBusy, setEditBusy] = useState(false);

  const [deleting, setDeleting] = useState<DashboardViewTab | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [sharing, setSharing] = useState<DashboardViewTab | null>(null);

  const {
    displayRows: displayTabs,
    containerRef,
    move,
    moveTo,
    busy,
  } = useReorderRows({
    rows: tabs,
    keyOf: (tab) => tab.id,
    predict: (current, id, delta) => swapAdjacent(current, (tab) => tab.id, id, delta),
    persist: async (next) => {
      const result = await reorderDashboardViews(next.map((view) => view.id));
      if (result.ok) {
        onMutated();
        return true;
      }
      notifications.show({ color: "red", message: result.error });
      return false;
    },
    predictMove: (current, id, toIndex) => moveToIndex(current, (tab) => tab.id, id, toIndex),
    persistOrder: async (next) => {
      const result = await reorderDashboardViews(next.map((view) => view.id));
      if (result.ok) {
        onMutated();
        return true;
      }
      notifications.show({ color: "red", message: result.error });
      return false;
    },
  });

  const openEdit = useCallback((tab: DashboardViewTab) => {
    setEditing(tab);
    setEditName(tab.name);
    setEditKind(tab.kind);
  }, []);

  const openShare = useCallback((tab: DashboardViewTab) => setSharing(tab), []);
  const openDelete = useCallback((tab: DashboardViewTab) => setDeleting(tab), []);

  async function submitEdit() {
    if (!editing || editBusy) {
      return;
    }
    const name = editName.trim();
    if (name.length === 0) {
      return;
    }
    const target = editing;
    const kindChanged = editKind !== target.kind;
    const nameChanged = name !== target.name;
    if (!kindChanged && !nameChanged) {
      setEditing(null);
      return;
    }
    setEditBusy(true);
    try {
      // Kind first: `changeDashboardViewKind` may adopt the new kind's default
      // name when the tab still carries the old default, so a custom name typed
      // here must be applied afterwards to win.
      let updatedTab: DashboardViewTab | null = null;
      if (kindChanged) {
        const result = await changeDashboardViewKind(target.id, { kind: editKind });
        if (!result.ok) {
          notifications.show({ color: "red", message: result.error });
          return;
        }
        if (result.tab) {
          updatedTab = result.tab;
        }
      }
      if (nameChanged) {
        const result = await renameDashboardView(target.id, { name });
        if (!result.ok) {
          notifications.show({ color: "red", message: result.error });
          return;
        }
        if (result.tab) {
          updatedTab = result.tab;
        }
      }
      showToastNotification({ title: "View updated" });
      setEditing(null);
      // Paint the new name/kind into the strip and the gallery immediately; the
      // revalidate below reconciles against the server.
      if (updatedTab) {
        onApplyViewTab(updatedTab);
      }
      if (kindChanged && target.id === activeView.id) {
        // A kind change on the active tab re-navigates to the same id under its
        // new kind, so the dashboard re-renders through the usual tab-switch
        // period rules (Month → anchored starts today, anchored → Month keeps
        // the month…). `switchTab` also forces a server re-read, since the
        // request key is definition-blind and the same id would otherwise look
        // already covered. A name-only edit (or any inactive edit) just
        // refreshes.
        onNavigateToView({ id: target.id, kind: editKind });
      } else {
        onMutated();
      }
    } finally {
      setEditBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleting || deletingBusy) {
      return;
    }
    setDeletingBusy(true);
    try {
      const result = await deleteDashboardView(deleting.id);
      if (!result.ok) {
        notifications.show({ color: "red", message: result.error });
        return;
      }
      showToastNotification({ title: "View deleted" });
      const target = deleting;
      onViewDeleted?.(target.id);
      setDeleting(null);
      const remaining = tabs.filter((tab) => tab.id !== target.id);
      if (target.id === activeView.id && remaining.length > 0) {
        // Force a re-read: the held tab list still contains the deleted row, so
        // a data-equivalent next tab would swap locally and leave it behind.
        onNavigateToView(remaining[0], { force: true });
      } else {
        onMutated();
      }
    } finally {
      setDeletingBusy(false);
    }
  }

  const value = useMemo<ViewActionsValue>(
    () => ({
      displayTabs,
      reorderContainerRef: containerRef,
      moveTo,
      move,
      reorderBusy: busy,
      dragEnabled,
      arrowsEnabled,
      canManageViews,
      dialogOpen: editing !== null || sharing !== null || deleting !== null,
      openEdit,
      openShare,
      openDelete,
      openAddView: onAddView,
      navigate: onNavigateToView,
      onTabIntent,
    }),
    [
      displayTabs,
      containerRef,
      moveTo,
      move,
      busy,
      dragEnabled,
      arrowsEnabled,
      canManageViews,
      editing,
      sharing,
      deleting,
      openEdit,
      openShare,
      openDelete,
      onAddView,
      onNavigateToView,
      onTabIntent,
    ],
  );

  return (
    <ViewActionsContext.Provider value={value}>
      {children}
      <ViewActionDialogs
        editing={editing}
        editName={editName}
        editKind={editKind}
        editBusy={editBusy}
        onEditNameChange={setEditName}
        onEditKindChange={setEditKind}
        onCancelEdit={() => setEditing(null)}
        onSubmitEdit={() => void submitEdit()}
        onEditFilters={(tab) => {
          setEditing(null);
          onEditFilters(tab);
        }}
        onShareFromEdit={(tab) => {
          setEditing(null);
          setSharing(tab);
        }}
        sharing={sharing}
        onCloseShare={() => setSharing(null)}
        deleting={deleting}
        deletingBusy={deletingBusy}
        onCancelDelete={() => setDeleting(null)}
        onConfirmDelete={() => void confirmDelete()}
      />
    </ViewActionsContext.Provider>
  );
}

/**
 * The per-row ⋮ menu (Share / Edit / Delete) — one source for the desktop strip
 * tab and the gallery card. `beforeAction` lets a host focus its own trigger (or
 * fold itself away) before the action's dialog opens; the gallery uses it to keep
 * focus on the card's ⋮ for the dialog's returnFocus.
 */
export function ViewRowMenu({
  tab,
  tabCount,
  beforeAction,
  size = ROW_ACTION_SIZE,
  iconSize = ROW_ACTION_ICON_SIZE,
  tabIndex,
}: {
  tab: DashboardViewTab;
  /** Total tabs — the last one cannot be deleted. */
  tabCount: number;
  beforeAction?: () => void;
  size?: number;
  iconSize?: number;
  /** Roving-tabindex value for the gallery cards (`-1` when not the focused card). */
  tabIndex?: number;
}) {
  const motion = useMotion();
  const { openShare, openEdit, openDelete } = useViewActions();
  const run = (action: () => void) => () => {
    beforeAction?.();
    action();
  };
  return (
    <Menu
      shadow="md"
      width={200}
      position="bottom-end"
      withinPortal
      // Above the gallery modal (zIndex 200) and its action dialogs (300).
      zIndex={400}
      transitionProps={{
        transition: "pop-top-right",
        duration: motion.duration.popover,
        timingFunction: motion.easing.out,
      }}
    >
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          size={size}
          tabIndex={tabIndex}
          aria-label={`Options for ${tab.name}`}
          style={{ flexShrink: 0 }}
          onClick={(event) => event.stopPropagation()}
        >
          <IconDotsVertical size={iconSize} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label
          style={{
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {tab.name}
        </Menu.Label>
        <Menu.Item leftSection={<IconShare size={16} />} onClick={run(() => openShare(tab))}>
          Share
        </Menu.Item>
        <Menu.Item leftSection={<IconPencil size={16} />} onClick={run(() => openEdit(tab))}>
          Edit
        </Menu.Item>
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={16} />}
          disabled={tabCount === 1}
          onClick={run(() => openDelete(tab))}
        >
          Delete
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
