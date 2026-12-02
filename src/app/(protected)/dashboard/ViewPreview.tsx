import { memo } from "react";

import type { DashboardViewKind } from "@/lib/dashboardViews/views";
import type { PreviewTone, StoredViewPreview } from "@/lib/dashboard/viewPreview";
import {
  PREVIEW_CANVAS,
  buildViewPreviewLayout,
} from "@/lib/dashboard/viewPreviewLayout";

import { Shell, VIEW_THUMBNAILS } from "./viewThumbnails";

/**
 * One view's card preview (docs/dashboard-views.md §1.1).
 *
 * A remembered marker is drawn as a data-driven miniature on the same 120×80
 * canvas as the static wireframes; a view this device has never opened (or a
 * marker whose stored kind no longer matches the tab, e.g. a type edited
 * elsewhere) falls back to the per-kind wireframe. Both are meaningful content,
 * so the card never shows a loading skeleton for its preview.
 *
 * Tones are the app's existing entry-highlight semantics (mine / external /
 * other) and ride the same Mantine colour ramp as the grids.
 */

const TONE_COLORS: Record<PreviewTone, string> = {
  // `purple` is NOT one of Mantine's palette colours (violet/grape are), so a
  // `--mantine-color-purple-*` reference would resolve to an invalid fill and
  // paint black. The app's external-event highlight uses the same `violet`
  // palette (globals.css), so the thumbnail and the grid agree.
  mine: "var(--mantine-color-accent-5)",
  external: "var(--mantine-color-violet-5)",
  other: "currentColor",
};

export interface ViewPreviewProps {
  /** The remembered marker, or null when the view has never been opened here. */
  preview: StoredViewPreview | null;
  /** The tab's current kind (a mismatch falls back to the wireframe). */
  kind: DashboardViewKind;
  /** Extra wrapper class (card thumbnail vs the select fly layer). */
  className?: string;
}

export const ViewPreview = memo(function ViewPreview({
  preview,
  kind,
  className,
}: ViewPreviewProps) {
  const wrapperClass = className ? `c2-viewp-thumb ${className}` : "c2-viewp-thumb";
  const usable = preview !== null && preview.kind === kind;
  if (!usable) {
    return (
      <span className={wrapperClass} style={{ color: "var(--mantine-color-gray-6)" }}>
        {VIEW_THUMBNAILS[kind]}
      </span>
    );
  }

  const layout = buildViewPreviewLayout(preview);
  return (
    <span className={wrapperClass} style={{ color: "var(--mantine-color-gray-6)" }}>
      <svg
        viewBox={`0 0 ${PREVIEW_CANVAS.width} ${PREVIEW_CANVAS.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
        aria-hidden="true"
        focusable="false"
      >
        <Shell />
        {layout.cells.map((cell, index) => (
          <rect
            key={`cell-${index}`}
            x={cell.x}
            y={cell.y}
            width={cell.w}
            height={cell.h}
            fill={TONE_COLORS[cell.tone]}
            fillOpacity={cell.opacity ?? 1}
          />
        ))}
        {layout.lines.map((line, index) => (
          <line
            key={`line-${index}`}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke="currentColor"
            strokeOpacity={line.opacity}
          />
        ))}
        {layout.blocks.map((block, index) => {
          // "Other" bars are context, not emphasis: keep mine/external
          // readable at thumbnail size.
          const opacity = (block.opacity ?? 1) * (block.tone === "other" ? 0.45 : 1);
          return (
            <rect
              key={`block-${index}`}
              x={block.x}
              y={block.y}
              width={block.w}
              height={block.h}
              fill={TONE_COLORS[block.tone]}
              fillOpacity={opacity}
            />
          );
        })}
      </svg>
    </span>
  );
});
