"use client";

import { useLayoutEffect, useRef } from "react";

import { useMotion } from "@/components/MotionProvider";
import { flyFromRect, flyTransformCss } from "@/lib/motion/flyFromRect";
import type { Rect } from "@/lib/motion/origin";
import type { DashboardViewTab } from "@/lib/dashboardViews/views";
import type { StoredViewPreview } from "@/lib/dashboard/viewPreview";

import { ViewPreview } from "./ViewPreview";

/**
 * The selected card's surface expanding to fill the viewport (docs/dashboard-
 * views.md §1.1).
 *
 * A portal clone rather than the in-modal card element, so the panel's own exit
 * transition can run simultaneously. It carries the preview only: the card's
 * text would balloon under the scale and vanish anyway, while the thumbnail
 * reads as the view opening up. `pointer-events: none`, so the grid underneath
 * is interactive at once. Extracted from the gallery shell so the shell stays a
 * surface/orchestration component (<200 lines).
 */
export function ViewSwitchFly({
  rect,
  tab,
  preview,
  onDone,
}: {
  rect: Rect;
  tab: DashboardViewTab;
  preview: StoredViewPreview | null;
  onDone: () => void;
}) {
  const motion = useMotion();
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const transform = flyFromRect(rect, {
      w: window.innerWidth,
      h: window.innerHeight,
    });
    if (!element || !transform || motion.duration.emphasized <= 0) {
      onDone();
      return;
    }
    const animation = element.animate(
      [
        { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
        { transform: flyTransformCss(transform), opacity: 1, offset: 0.66 },
        { transform: flyTransformCss(transform), opacity: 0, offset: 1 },
      ],
      {
        duration: motion.duration.emphasized,
        easing: motion.easing.inOut,
        fill: "forwards",
      },
    );
    let cancelled = false;
    const finish = () => {
      if (!cancelled) {
        onDone();
      }
    };
    animation.finished.then(finish, finish);
    return () => {
      cancelled = true;
      animation.cancel();
    };
  }, [motion, onDone, rect]);

  return (
    <div
      ref={ref}
      className="c2-view-fly"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      aria-hidden
    >
      <ViewPreview preview={preview} kind={tab.kind} className="c2-view-fly-thumb" />
    </div>
  );
}
