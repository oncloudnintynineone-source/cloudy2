"use client";

/**
 * The sidebar's identity row.
 *
 * The shell has had no brand presence since the header's logo made way for the
 * pinned-events ticker (`PinnedEventsTicker`), which left the desktop chrome
 * anonymous. The mark lives here instead — the one surface with room for it —
 * and collapses to the mark alone in the 64px rail. `/icon.svg` is the same
 * asset the login card, the launch shell and the WaitOverlay already wear, so
 * the app looks like one product from the first paint to the shell.
 */

import { Image, UnstyledButton } from "@mantine/core";
import Link from "next/link";

export function SidebarBrand({ collapsed }: { collapsed: boolean }) {
  return (
    <UnstyledButton
      component={Link}
      href="/dashboard"
      className={`c2-side-brand${collapsed ? " c2-side-brand--rail" : ""}`}
      aria-label="cloudy2 — Calendar"
    >
      {/* Sized by `.c2-side-brand__mark` (the same idiom as `c2-wait-icon` /
          `c2-boot-icon`): Mantine's Image root is the box the inner image fills,
          so the size belongs in CSS, not on the element. */}
      <Image src="/icon.svg" alt="" className="c2-side-brand__mark" draggable={false} />
      {!collapsed && <span className="c2-side-brand__word">cloudy2</span>}
    </UnstyledButton>
  );
}
