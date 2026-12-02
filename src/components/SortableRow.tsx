"use client";

import { type ReactNode } from "react";
import { ActionIcon, Tooltip } from "@mantine/core";
import { IconGripVertical } from "@tabler/icons-react";
import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";

import { ROW_ACTION_ICON_SIZE, ROW_ACTION_SIZE } from "@/components/reorderUpDown";
import { resolveDragMove } from "@/lib/ui/reorderRows";

/**
 * Shared drag-to-reorder plumbing (Settings → Feature Flags: `reorderDrag`).
 *
 * `SortableList` wraps one rendered list in a `DragDropProvider` and turns a
 * completed drop into a `(id, toIndex)` callback. `SortableRow` is the per-row
 * component (it must be a component, not a hook call inside `.map`, to obey the
 * Rules of Hooks) and renders through a function child so each surface can
 * attach the ref to its own element (`Paper`, `Table.Tr`, …). `DragHandle` is
 * the grip the user actually drags.
 *
 * Drag is purely additive: the up/down chevrons (`ReorderUpDown`) stay as the
 * keyboard/screen-reader alternative, and passing `enabled={false}` (the
 * flag's default) leaves the surface exactly as it was.
 */

interface SortableListProps {
  /** Current display keys, in order. */
  keys: readonly string[];
  /** Completed drop → move the row to `toIndex`. */
  onMove: (id: string, toIndex: number) => void;
  /** Fires when a drag starts (hosts use it to suspend outside-click close). */
  onDragStart?: () => void;
  /** Fires after a drag ends, before the resolved move is applied. */
  onDragEnd?: () => void;
  children: ReactNode;
}

/** One `DragDropProvider` per rendered list (each mobile/desktop twin has its
 *  own). Cheap and inert until a `DragHandle` is dragged. */
export function SortableList({
  keys,
  onMove,
  onDragStart,
  onDragEnd,
  children,
}: SortableListProps) {
  const handleDragEnd = (event: DragEndEvent) => {
    onDragEnd?.();
    const move = resolveDragMove(keys, event);
    if (move) {
      onMove(move.id, move.toIndex);
    }
  };
  return (
    <DragDropProvider onDragStart={onDragStart} onDragEnd={handleDragEnd}>
      {children}
    </DragDropProvider>
  );
}

export interface SortableRowRender {
  /** Attach to the row element. */
  ref: (element: Element | null) => void;
  /** The drag handle, or null when drag is disabled. */
  handle: ReactNode;
  isDragging: boolean;
}

/**
 * Structural copy of dnd-kit's sortable transition input. `@dnd-kit/react` does
 * not re-export the type and `@dnd-kit/dom` is not a direct dependency, so the
 * shape is mirrored here — it is passed straight through to `useSortable`.
 */
export interface SortableRowTransition {
  duration?: number;
  easing?: string;
  idle?: boolean;
}

interface SortableRowProps {
  id: string;
  index: number;
  /** Accessible name for the drag handle (usually the row label). */
  name: string;
  enabled: boolean;
  /** Optional handle size for denser rows (defaults to `ROW_ACTION_SIZE`). */
  handleSize?: number;
  /** Optional handle icon size (defaults to `ROW_ACTION_ICON_SIZE`). */
  handleIconSize?: number;
  /** Motion-token reorder transition (grid cards pass the profile's cadence). */
  transition?: SortableRowTransition | null;
  /** Optional roving-tabindex value for the handle (grid composites pass -1). */
  handleTabIndex?: number;
  children: (parts: SortableRowRender) => ReactNode;
}

export function SortableRow({
  id,
  index,
  name,
  enabled,
  handleSize,
  handleIconSize,
  transition,
  handleTabIndex,
  children,
}: SortableRowProps) {
  const { ref, handleRef, isDragging } = useSortable({
    id,
    index,
    disabled: !enabled,
    transition,
  });
  const handle = enabled ? (
    <DragHandle
      handleRef={handleRef}
      name={name}
      size={handleSize}
      iconSize={handleIconSize}
      tabIndex={handleTabIndex}
    />
  ) : null;
  return <>{children({ ref, handle, isDragging })}</>;
}

interface DragHandleProps {
  handleRef: (element: Element | null) => void;
  name: string;
  /** Handle box size; defaults to the shared `ROW_ACTION_SIZE`. */
  size?: number;
  /** Icon size; defaults to the shared `ROW_ACTION_ICON_SIZE`. */
  iconSize?: number;
  /** Roving-tabindex value; undefined keeps the native button tab stop. */
  tabIndex?: number;
}

/** The grip. `touch-action: none` lets the pointer sensor start a drag on
 *  touch instead of scrolling; click propagation is stopped so a handle tap
 *  never triggers the row's own open/edit handler. */
export function DragHandle({ handleRef, name, size, iconSize, tabIndex }: DragHandleProps) {
  return (
    <Tooltip label="Drag to reorder" position="top">
      <ActionIcon
        ref={handleRef}
        variant="subtle"
        color="gray"
        size={size ?? ROW_ACTION_SIZE}
        tabIndex={tabIndex}
        aria-label={`Drag ${name} to reorder`}
        onClick={(event) => event.stopPropagation()}
        style={{ cursor: "grab", touchAction: "none" }}
      >
        <IconGripVertical size={iconSize ?? ROW_ACTION_ICON_SIZE} />
      </ActionIcon>
    </Tooltip>
  );
}
