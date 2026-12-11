"use client";

import {
  cloneElement,
  isValidElement,
  useMemo,
  useState,
  type MouseEvent,
  type ReactElement,
} from "react";
import { Divider, Group, Loader, Popover, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconCheck, IconPlus } from "@tabler/icons-react";
import { useMotion } from "@/components/MotionProvider";
import { useDashboardTabStatus } from "./DashboardDataContext";
import { ViewActionsContext, useViewActions, ViewRowMenu } from "./ViewActions";
import { SortableList, SortableRow } from "@/components/SortableRow";
import { DASHBOARD_VIEW_KIND_LABELS, type DashboardViewTab } from "@/lib/dashboardViews/views";
import { VIEW_TAB_META } from "./viewMeta";

/**
 * The view list as a popover — the manageable twin of the desktop tab strip
 * (docs/dashboard-views.md §1.1). Three triggers open it: the mobile control
 * pill's view button (`top-end`), the compact desktop navigator's view trigger
 * (`bottom-start`), and the desktop strip's All-views chevron (`bottom-end`),
 * so one component serves every screen size.
 *
 * Each row carries the management affordances the old Manage-views modal used
 * to own: a drag handle (the locked drag-only reorder mode), the row body
 * (kind icon + name, tap = switch), the per-view load state + active tick, and
 * the ⋮ menu (Share / Edit / Delete). An Add-view row replaces the old
 * Add-view / Manage-views menu entries. Accounts without stored views see the
 * plain switch list — same rows, no affordances.
 */

const POPOVER_TRANSITION: Record<string, "pop-top-left" | "pop-top-right" | "pop-bottom-right"> = {
  "bottom-start": "pop-top-left",
  "bottom-end": "pop-top-right",
  "top-end": "pop-bottom-right",
};

export interface ViewListPopoverProps {
  /** The trigger element; gets the open/close toggle merged into its `onClick`. */
  target: ReactElement;
  position: "top-end" | "bottom-start" | "bottom-end";
  /** The optimistic active tab id (leads the server-resolved active view). */
  activeId: string;
}

export function ViewListPopover({ target, position, activeId }: ViewListPopoverProps) {
  const motion = useMotion();
  const actions = useViewActions();
  const [opened, setOpened] = useState(false);
  const close = () => setOpened(false);

  // Mantine only wires the toggle click for *uncontrolled* popovers
  // (PopoverTarget.mjs attaches `onClick` solely when `!ctx.controlled`), so a
  // controlled popover must toggle its own target — merged here so the caller's
  // own handler (if any) still runs. Outside-click and Escape still close it.
  const toggleTarget = isValidElement<{ onClick?: (event: MouseEvent) => void }>(target)
    ? cloneElement(target, {
        onClick: (event: MouseEvent) => {
          target.props.onClick?.(event);
          setOpened((open) => !open);
        },
      })
    : target;

  // Fold the popover away before any ⋮ action's dialog opens, so the dialog is
  // never stacked on a popover that would close on its first outside click.
  const localActions = useMemo(
    () => ({
      ...actions,
      openEdit: (tab: DashboardViewTab) => {
        close();
        actions.openEdit(tab);
      },
      openShare: (tab: DashboardViewTab) => {
        close();
        actions.openShare(tab);
      },
      openDelete: (tab: DashboardViewTab) => {
        close();
        actions.openDelete(tab);
      },
    }),
    [actions],
  );

  const { displayTabs, canManageViews, dragEnabled, moveTo } = actions;

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position={position}
      withinPortal
      shadow="md"
      width={264}
      transitionProps={{
        transition: POPOVER_TRANSITION[position] ?? "pop-top-left",
        duration: motion.duration.popover,
        timingFunction: motion.easing.out,
      }}
      styles={{
        dropdown: { maxHeight: "min(60vh, 380px)", overflowY: "auto" },
      }}
    >
      <Popover.Target>{toggleTarget}</Popover.Target>
      <Popover.Dropdown p={4}>
        <ViewActionsContext.Provider value={localActions}>
          <SortableList
            keys={displayTabs.map((tab) => tab.id)}
            onMove={(id, toIndex) => void moveTo(id, toIndex)}
          >
            <Stack gap={0} data-flip-container>
              {displayTabs.map((tab, index) => (
                <ViewListRow
                  key={tab.id}
                  tab={tab}
                  index={index}
                  active={tab.id === activeId}
                  tabCount={displayTabs.length}
                  showAffordances={canManageViews}
                  dragEnabled={dragEnabled}
                  onSwitch={() => {
                    close();
                    actions.navigate(tab);
                  }}
                  onIntent={() => actions.onTabIntent(tab)}
                  beforeAction={close}
                />
              ))}
            </Stack>
          </SortableList>
          {canManageViews && (
            <>
              <Divider my={4} />
              <UnstyledButton
                onClick={() => {
                  close();
                  actions.openAddView();
                }}
                style={{
                  width: "100%",
                  padding: "10px 8px",
                  borderRadius: "var(--mantine-radius-sm)",
                }}
              >
                <Group gap="xs" wrap="nowrap">
                  <IconPlus size={16} aria-hidden />
                  <Text size="sm" fw={600}>
                    Add view
                  </Text>
                </Group>
              </UnstyledButton>
            </>
          )}
        </ViewActionsContext.Provider>
      </Popover.Dropdown>
    </Popover>
  );
}

function ViewListRow({
  tab,
  index,
  active,
  tabCount,
  showAffordances,
  dragEnabled,
  onSwitch,
  onIntent,
  beforeAction,
}: {
  tab: DashboardViewTab;
  index: number;
  active: boolean;
  tabCount: number;
  showAffordances: boolean;
  dragEnabled: boolean;
  onSwitch: () => void;
  onIntent: () => void;
  beforeAction: () => void;
}) {
  const meta = VIEW_TAB_META[tab.kind];
  // The kind label only adds information when the name is custom — otherwise it
  // just repeats the name ("Month / Month").
  const showKind = tab.name !== DASHBOARD_VIEW_KIND_LABELS[tab.kind];
  return (
    <SortableRow id={tab.id} index={index} name={tab.name} enabled={dragEnabled}>
      {({ ref, handle }) => (
        <Group
          ref={ref}
          wrap="nowrap"
          gap={2}
          align="center"
          data-flip-id={tab.id}
          style={{
            minHeight: 44,
            borderLeft: active
              ? "3px solid var(--mantine-color-accent-6)"
              : "3px solid transparent",
          }}
        >
          {handle}
          <UnstyledButton
            onClick={onSwitch}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            onPointerDown={onIntent}
            onTouchStart={onIntent}
            style={{
              flex: 1,
              minWidth: 0,
              padding: "6px 6px",
              borderRadius: "var(--mantine-radius-sm)",
            }}
          >
            <Group gap="xs" wrap="nowrap" align="center" style={{ minWidth: 0 }}>
              {meta.icon}
              <Stack gap={0} style={{ minWidth: 0, flex: 1 }}>
                <Text size="sm" fw={active ? 700 : 500} truncate title={tab.name}>
                  {tab.name}
                </Text>
                {showKind && (
                  <Text size="xs" c="dimmed" truncate>
                    {meta.label}
                  </Text>
                )}
              </Stack>
            </Group>
          </UnstyledButton>
          <ViewRowStatus tabId={tab.id} active={active} />
          {showAffordances && (
            <ViewRowMenu
              tab={tab}
              tabCount={tabCount}
              beforeAction={beforeAction}
              size={32}
              iconSize={16}
            />
          )}
        </Group>
      )}
    </SortableRow>
  );
}

/**
 * The row's right slot: the per-view load state (amber spinner, §1.13.2) and
 * the active tick. Extracted so a load tick re-renders only this slot — the
 * same context-subscription trick as `DashboardTab` / the old menu rows.
 */
function ViewRowStatus({ tabId, active }: { tabId: string; active: boolean }) {
  const status = useDashboardTabStatus()[tabId] ?? "fresh";
  if (status !== "loading" && !active) {
    return null;
  }
  return (
    <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }} aria-hidden>
      {status === "loading" && <Loader size={10} color="accent" className="c2-fade-in" />}
      {active && <IconCheck size={14} />}
    </Group>
  );
}
