import { subOneDay } from "@/lib/events/datetime";

import {
  MAX_PREVIEW_BLOCKS,
  viewPreviewDays,
  type PreviewTone,
  type StoredViewPreview,
} from "./viewPreview";

/**
 * Pure layout for a remembered view preview (docs/dashboard-views.md §1.1).
 *
 * Every card preview uses the same 120×80 canvas as the per-kind wireframes in
 * `viewThumbnails.tsx`, so a live preview and a never-opened fallback read as
 * the same object. This module turns a stored marker into plain rects/lines —
 * no React, no DOM — so the thumbnail geometry is unit-testable and the SVG
 * component stays a dumb mapper.
 *
 * Tones are the app's entry-highlight semantics: mine (amber), external
 * (purple), other (neutral). Per-type colours are deliberately not carried in a
 * thumbnail — they would not survive at this size and would bloat the marker.
 */

export const PREVIEW_CANVAS = { width: 120, height: 80 } as const;

/** The inner body the wireframes draw inside their outer card frame. */
const BODY = { x: 6, y: 17, w: 108, h: 57 } as const;

/** Month cells are capped at the 3 bars the real grid shows per day. */
const MONTH_BARS_PER_DAY = 3;

/** All-day lane height at the top of a week/day preview. */
const ALL_DAY_HEIGHT = 4;

export interface PreviewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: PreviewTone;
  /** Fill opacity for tint surfaces (default 1 for bars). */
  opacity?: number;
}

export interface PreviewLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
}

export interface PreviewLayout {
  cells: PreviewRect[];
  lines: PreviewLine[];
  blocks: PreviewRect[];
}

/** Minutes since midnight from a naive `YYYY-MM-DD HH:mm:ss` value. */
function minutesOf(value: string): number {
  const hours = Number(value.slice(11, 13));
  const minutes = Number(value.slice(14, 16));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }
  return hours * 60 + minutes;
}

/** Every `YYYY-MM-DD` between `start` and `end`, inclusive, bounded. */
function daysInRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cursor = start;
  for (let i = 0; i < 400 && cursor <= end; i += 1) {
    out.push(cursor);
    cursor = nextDay(cursor);
  }
  return out;
}

function nextDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  return next.toISOString().slice(0, 10);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** The last day a stored event occupies (all-day ends are exclusive). */
function lastDayOf(event: StoredViewPreview["events"][number]): string {
  const startDay = event.start.slice(0, 10);
  const endDay = event.end.slice(0, 10);
  if (endDay <= startDay) {
    return startDay;
  }
  return event.allDay ? subOneDay(endDay) : endDay;
}

/**
 * The event's days that fall inside the preview window, clamped. Multi-day
 * events are included on every covered day, which is what makes the month bars
 * and the week all-day lane continuous. Empty when the event misses the window.
 */
function coveredWindowDays(
  event: StoredViewPreview["events"][number],
  windowStart: string,
  windowEnd: string,
): string[] {
  const startDay = event.start.slice(0, 10);
  const lastDay = lastDayOf(event);
  const from = startDay < windowStart ? windowStart : startDay;
  const to = lastDay > windowEnd ? windowEnd : lastDay;
  return to < from ? [] : daysInRange(from, to);
}

/** Vertical grid lines for `cols` columns across the body. */
function verticalLines(cols: number): PreviewLine[] {
  const lines: PreviewLine[] = [];
  const width = BODY.w / cols;
  for (let i = 1; i < cols; i += 1) {
    lines.push({
      x1: BODY.x + i * width,
      y1: BODY.y,
      x2: BODY.x + i * width,
      y2: BODY.y + BODY.h,
      opacity: 0.22,
    });
  }
  return lines;
}

function monthLayout(preview: StoredViewPreview): PreviewLayout {
  const days = viewPreviewDays(
    preview.kind,
    preview.month,
    preview.date,
    preview.weekStartsOn,
  );
  const rows = Math.max(4, Math.ceil(days.length / 7));
  const cellW = BODY.w / 7;
  const cellH = BODY.h / rows;
  const cells: PreviewRect[] = [];
  const blocks: PreviewRect[] = [];

  for (let index = 0; index < days.length; index += 1) {
    const day = days[index];
    const count = preview.dayCounts[day] ?? 0;
    if (count <= 0) {
      continue;
    }
    const col = index % 7;
    const row = Math.floor(index / 7);
    cells.push({
      x: BODY.x + col * cellW,
      y: BODY.y + row * cellH,
      w: cellW,
      h: cellH,
      tone: "other",
      opacity: Math.min(0.08 + count * 0.045, 0.3),
    });
  }

  const lines = verticalLines(7);
  for (let i = 1; i < rows; i += 1) {
    lines.push({
      x1: BODY.x,
      y1: BODY.y + i * cellH,
      x2: BODY.x + BODY.w,
      y2: BODY.y + i * cellH,
      opacity: 0.16,
    });
  }

  const barsByDay = new Map<string, number>();
  for (const event of preview.events) {
    if (blocks.length >= MAX_PREVIEW_BLOCKS) {
      break;
    }
    for (const day of coveredWindowDays(event, days[0], days[days.length - 1])) {
      const index = days.indexOf(day);
      if (index < 0) {
        continue;
      }
      const barIndex = barsByDay.get(day) ?? 0;
      if (barIndex >= MONTH_BARS_PER_DAY) {
        continue;
      }
      barsByDay.set(day, barIndex + 1);
      const col = index % 7;
      const row = Math.floor(index / 7);
      blocks.push({
        x: BODY.x + col * cellW + 1,
        y: BODY.y + row * cellH + 2 + barIndex * 2.8,
        w: Math.max(1, cellW - 2),
        h: 1.7,
        tone: event.tone,
      });
      if (blocks.length >= MAX_PREVIEW_BLOCKS) {
        break;
      }
    }
  }

  return { cells, lines, blocks };
}

function weekLayout(preview: StoredViewPreview): PreviewLayout {
  const days = viewPreviewDays(
    preview.kind,
    preview.month,
    preview.date,
    preview.weekStartsOn,
  );
  const cols = Math.max(1, days.length);
  const colW = BODY.w / cols;
  const allDayBottom = BODY.y + ALL_DAY_HEIGHT;
  const timeTop = allDayBottom + 1;
  const timeHeight = BODY.y + BODY.h - timeTop;

  const lines = verticalLines(cols);
  lines.push({
    x1: BODY.x,
    y1: allDayBottom,
    x2: BODY.x + BODY.w,
    y2: allDayBottom,
    opacity: 0.3,
  });
  for (let i = 1; i < 5; i += 1) {
    const y = timeTop + (timeHeight / 5) * i;
    lines.push({ x1: BODY.x, y1: y, x2: BODY.x + BODY.w, y2: y, opacity: 0.12 });
  }

  const blocks: PreviewRect[] = [];
  for (const event of preview.events) {
    if (blocks.length >= MAX_PREVIEW_BLOCKS) {
      break;
    }
    for (const day of coveredWindowDays(event, days[0], days[days.length - 1])) {
      const index = days.indexOf(day);
      if (index < 0) {
        continue;
      }
      const x = BODY.x + index * colW + 0.75;
      if (event.allDay) {
        blocks.push({
          x,
          y: BODY.y + 0.75,
          w: Math.max(1, colW - 1.5),
          h: ALL_DAY_HEIGHT - 1.5,
          tone: event.tone,
        });
        continue;
      }
      const start = minutesOf(event.start);
      const rawEnd = minutesOf(event.end);
      // An event whose end reads at/before its start (a midnight close, or a
      // clipped multi-day timed event) still needs a legible block.
      const end =
        rawEnd > start
          ? rawEnd
          : event.end.slice(0, 10) > event.start.slice(0, 10)
            ? 1440
            : Math.min(1440, start + 30);
      const top = timeTop + (start / 1440) * timeHeight;
      const height = clamp(((end - start) / 1440) * timeHeight, 1.5, timeHeight);
      blocks.push({
        x,
        y: top,
        w: Math.max(1, colW - 1.5),
        h: Math.min(height, timeTop + timeHeight - top),
        tone: event.tone,
      });
    }
  }

  return { cells: [], lines, blocks };
}

function agendaLayout(preview: StoredViewPreview): PreviewLayout {
  const blocks: PreviewRect[] = [];
  const rowHeight = 8;
  preview.events.slice(0, 6).forEach((event, index) => {
    const y = BODY.y + 2 + index * rowHeight;
    if (y + 5 > BODY.y + BODY.h) {
      return;
    }
    // A date tile plus the event row, mirroring the agenda list's shape.
    blocks.push({ x: BODY.x + 3, y, w: 13, h: 5, tone: "other", opacity: 0.18 });
    blocks.push({ x: BODY.x + 20, y, w: 82, h: 5, tone: event.tone, opacity: 0.9 });
  });
  return { cells: [], lines: [], blocks };
}

/**
 * Build the thumbnail geometry for a stored marker. The view is selected by the
 * marker's own `kind` — a preview always shows what was actually last seen.
 */
export function buildViewPreviewLayout(preview: StoredViewPreview): PreviewLayout {
  if (preview.kind === "month") {
    return monthLayout(preview);
  }
  if (preview.kind === "agenda") {
    return agendaLayout(preview);
  }
  return weekLayout(preview);
}
