"use client";

import { type RefObject, useEffect } from "react";

/**
 * Wheel-to-horizontal-pan for a rail that clips its content
 * (`docs/dashboard-views.md` §1.1).
 *
 * A container with only `overflow-x` does not pan on a plain mouse wheel —
 * the browser hands the vertical delta to the nearest vertically scrollable
 * ancestor, so a wheel over the view rail scrolls the calendar grid instead of
 * revealing the tabs beyond the edge. {@link resolveWheelPan} decides, purely,
 * whether an event is the rail's to consume; {@link useWheelPan} binds it.
 */

/** A wheel event reduced to what the pan decision needs. */
export interface WheelPanInput {
  deltaX: number;
  deltaY: number;
  /** `DOM_DELTA_*`: 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

/** Chrome/Firefox report a line delta of ~1 for a classic mouse wheel. */
const LINE_PX = 16;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The rail's next `scrollLeft`, or `null` when the event is not the rail's to
 * take (the caller must then leave it alone and let the browser behave
 * normally).
 *
 * Deliberate non-goals: a horizontal-dominant wheel is never taken over (a
 * trackpad's two-finger pan already scrolls the rail natively, with inertia and
 * rubber-banding that a `scrollLeft` assignment per event cannot reproduce), and
 * an event that would not move the rail — it is already parked at that extreme —
 * is passed through, so a wheel at the end of the rail scrolls the page exactly
 * as it would anywhere else.
 */
export function resolveWheelPan(input: WheelPanInput): number | null {
  const { deltaX, deltaY, deltaMode, ctrlKey, metaKey, scrollLeft, scrollWidth, clientWidth } =
    input;

  // Pinch-zoom / ⌘-wheel over the rail must still zoom the page.
  if (ctrlKey || metaKey) {
    return null;
  }

  // Nothing clipped: there is no pan to make.
  const max = scrollWidth - clientWidth;
  if (max <= 1) {
    return null;
  }

  // Horizontal intent (or a zero delta) belongs to the browser.
  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    return null;
  }

  const step = deltaMode === 1 ? deltaY * LINE_PX : deltaMode === 2 ? deltaY * clientWidth : deltaY;
  const next = clamp(scrollLeft + step, 0, max);

  // Parked at the extreme this event asks for: hand it back.
  return next === scrollLeft ? null : next;
}

/**
 * Pan `ref`'s horizontal scroller with a vertical mouse wheel.
 *
 * The listener is **native and non-passive** on purpose: React registers
 * `onWheel` passively, so `event.preventDefault()` there is ignored and the
 * page would scroll underneath the rail as well. The pan is applied directly to
 * `scrollLeft` (not `scrollTo({ behavior: "smooth" })`) — one wheel notch is one
 * discrete step, and a smooth scroll per event would queue and lag behind the
 * wheel.
 */
export function useWheelPan(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      const next = resolveWheelPan({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        scrollLeft: el.scrollLeft,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      });
      if (next === null) {
        return;
      }
      event.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ref]);
}
