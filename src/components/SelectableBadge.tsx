"use client";

import { Badge, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";

export interface SelectableBadgeProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
  /** Marks the signed-in user with the amber "mine" treatment and a "(You)" suffix. */
  self?: boolean;
  /** Optional leading glyph (a quick action like "Myself" reads better with one). */
  icon?: ReactNode;
  /** Overrides the default accessible name ("<label>, selected"). */
  ariaLabel?: string;
  disabled?: boolean;
}

/**
 * The app's one selectable badge: an `UnstyledButton` wrapping a Badge so the
 * control is keyboard-operable and announces its pressed state. Matches the
 * wizard's event-type badges and the user picker's option badges, and is shared
 * by those surfaces so they can't drift apart. (The filter dialog is a consumer
 * as well: it lists each group's options as these chips inside its own two-level
 * sheet — never through a nested picker, and not through `PickerBadges`.)
 *
 * Selected = **amber fill** (`.c2-selectable-badge[data-selected]` in
 * `globals.css` — brand amber + near-black text in both schemes), unselected =
 * the gray light badge. Selection is deliberately a color, not a check glyph:
 * the reserved check slot shifted every unselected label right and its
 * baseline sat off-center (docs/user-picker.md §1.7). `aria-pressed` still
 * carries the state for assistive tech, and filled-vs-tint is a non-colour
 * cue. A `self` badge keeps its mine ring + "(You)" suffix in both states —
 * the amber fill simply replaces the cream tint while selected.
 */
export function SelectableBadge({
  label,
  selected,
  onToggle,
  self = false,
  icon,
  ariaLabel,
  disabled = false,
}: SelectableBadgeProps) {
  return (
    <UnstyledButton
      className="c2-pressable"
      aria-pressed={selected}
      aria-label={
        ariaLabel ?? `${self ? `${label} (You)` : label}${selected ? ", selected" : ""}`
      }
      disabled={disabled}
      onClick={onToggle}
      style={{
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.55 : undefined,
        borderRadius: "var(--mantine-radius-md)",
        maxWidth: "100%",
      }}
    >
      <Badge
        variant={selected ? "filled" : "light"}
        size="lg"
        className={["c2-selectable-badge", self ? "c2-my-badge" : ""].filter(Boolean).join(" ")}
        data-selected={selected || undefined}
        leftSection={icon}
        style={{
          height: "auto",
          minHeight: "var(--c2-chip-height)",
          paddingBlock: 4,
          maxWidth: "100%",
        }}
        styles={{
          label: {
            whiteSpace: "normal",
            lineHeight: 1.25,
            textAlign: "center",
            overflow: "visible",
            textOverflow: "clip",
          },
        }}
      >
        {self ? `${label} (You)` : label}
      </Badge>
    </UnstyledButton>
  );
}
