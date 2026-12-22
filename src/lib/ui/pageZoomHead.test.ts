import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import {
  BASE_VIEWPORT_META,
  PAGE_ZOOM_LEVELS,
  VIEWPORT_BASE_ATTR,
  viewportMetaContent,
} from "@/lib/ui/pageZoom";
import { PAGE_ZOOM_HEAD_SCRIPT } from "@/lib/ui/pageZoomScript";
import { encodeUiState } from "@/lib/ui/uiState";

/**
 * The pre-paint script inlined into `<head>` is a hand-written copy of
 * `viewportMetaContent`'s rules (it runs before any bundle exists), so the copy
 * is the risk these tests contain: they execute the real script string against a
 * minimal DOM and hold its output to the pure function's, for every level.
 */

interface FakeMeta {
  attrs: Record<string, string>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  parentNode: { removeChild(node: FakeMeta): void } | null;
}

function makeMeta(attrs: Record<string, string>): FakeMeta {
  const node: FakeMeta = {
    attrs,
    getAttribute: (name) => (name in node.attrs ? node.attrs[name] : null),
    setAttribute: (name, value) => {
      node.attrs[name] = value;
    },
    parentNode: null,
  };
  node.parentNode = { removeChild: () => {} };
  return node;
}

interface RunResult {
  /** The meta the document started with (null when the document had none). */
  existing: FakeMeta | null;
  /** Every meta the document held when the script ran. */
  metas: FakeMeta[];
  /** Nodes appended to <head> by the script. */
  appended: FakeMeta[];
  /** Nodes detached from their parent by the script. */
  detached: FakeMeta[];
  /** Append a node to <head> after the run, the way React's metadata renderer
   *  does during hydration. */
  appendToHead(node: FakeMeta): void;
  /** Deliver the pending head mutations to the script's observer. */
  flushMutations(): void;
}

function runScript(
  cookie: string | null,
  initialContent: string | null,
  options: { extraMetas?: number } = {},
): RunResult {
  const existing = initialContent === null ? null : makeMeta({ content: initialContent });
  const appended: FakeMeta[] = [];
  const detached: FakeMeta[] = [];
  const detach = (node: FakeMeta) => detached.push(node);
  if (existing) existing.parentNode = { removeChild: detach };
  // The live collection: <head> children answering to the selector, which the
  // script re-reads on every mutation it observes.
  const metas: FakeMeta[] = [];
  if (existing) metas.push(existing);
  for (let i = 0; i < (options.extraMetas ?? 0); i++) metas.push(makeMeta({ content: initialContent! }));
  const observers: Array<{ cb: () => void; target: unknown }> = [];
  class FakeMutationObserver {
    target: unknown = null;
    constructor(private readonly cb: () => void) {}
    observe(target: unknown): void {
      this.target = target;
      observers.push({ cb: this.cb, target });
    }
    disconnect(): void {}
  }
  runInNewContext(PAGE_ZOOM_HEAD_SCRIPT, {
    document: {
      cookie: cookie ?? "",
      head: {
        appendChild: (node: FakeMeta) => {
          appended.push(node);
          metas.push(node);
        },
      },
      querySelector: (selector: string) => (selector.includes("viewport") ? (metas[0] ?? null) : null),
      querySelectorAll: (selector: string) => (selector.includes("viewport") ? metas : []),
      createElement: () => {
        const created = makeMeta({});
        created.parentNode = { removeChild: detach };
        return created;
      },
    },
    MutationObserver: FakeMutationObserver,
    atob,
    TextDecoder,
    Uint8Array,
  });
  return {
    existing,
    metas,
    appended,
    detached,
    appendToHead: (node) => {
      metas.push(node);
    },
    flushMutations: () => observers.forEach((observer) => observer.cb()),
  };
}

function uiCookie(state: Record<string, unknown>): string {
  return `cloudy2.ui=${encodeUiState(state)}`;
}

describe("page-zoom head script", () => {
  it("rewrites the meta exactly like viewportMetaContent, for every level", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      const result = runScript(uiCookie({ pageZoom: level }), BASE_VIEWPORT_META);
      const expected = viewportMetaContent(level, BASE_VIEWPORT_META);
      if (level === 1) {
        expect(result.existing?.attrs.content).toBe(BASE_VIEWPORT_META);
        expect(result.detached).toHaveLength(0);
        expect(result.appended).toHaveLength(0);
        continue;
      }
      expect(result.existing?.attrs.content).toBe(expected);
      // Mutated in place: the node belongs to Next's metadata renderer, and
      // detaching one of those nodes is the crash SystemBarSync exists to
      // avoid — so nothing may ever be detached or re-appended here.
      expect(result.detached).toHaveLength(0);
      expect(result.appended).toHaveLength(0);
      expect(result.existing?.attrs[VIEWPORT_BASE_ATTR]).toBe(BASE_VIEWPORT_META);
    }
  });

  it("rewrites every viewport meta the document has", () => {
    // The app document carries two: the one Next streams and the one React's
    // metadata renderer appends during hydration. Blink merges viewport metas in
    // document order, so a pristine second copy wins and silently un-does the
    // first — measured in Chrome 158, which is why the rewrite is a loop.
    const expected = viewportMetaContent(1.5, BASE_VIEWPORT_META);
    const result = runScript(uiCookie({ pageZoom: 1.5 }), BASE_VIEWPORT_META, { extraMetas: 1 });
    expect(result.metas).toHaveLength(2);
    expect(result.metas.map((meta) => meta.attrs.content)).toEqual([expected, expected]);
    expect(result.detached).toHaveLength(0);
  });

  it("re-applies to a meta appended after the first pass", () => {
    // The whole reason for the MutationObserver: React lands its own viewport
    // meta after hydration, i.e. after this script has already run.
    const expected = viewportMetaContent(1.5, BASE_VIEWPORT_META);
    const result = runScript(uiCookie({ pageZoom: 1.5 }), BASE_VIEWPORT_META);
    const late = makeMeta({ content: BASE_VIEWPORT_META });
    result.appendToHead(late);
    expect(late.attrs.content).toBe(BASE_VIEWPORT_META);
    result.flushMutations();
    expect(late.attrs.content).toBe(expected);
    expect(late.attrs[VIEWPORT_BASE_ATTR]).toBe(BASE_VIEWPORT_META);
    // And the pass is idempotent: flushing again changes nothing.
    result.flushMutations();
    expect(late.attrs.content).toBe(expected);
  });

  it("snaps an off-ladder remembered level to the nearest rung", () => {
    const result = runScript(uiCookie({ pageZoom: 1.4 }), BASE_VIEWPORT_META);
    expect(result.existing?.attrs.content).toBe(viewportMetaContent(1.5, BASE_VIEWPORT_META));
  });

  it("leaves the document alone when nothing is remembered", () => {
    for (const cookie of [null, "", "other=1", "cloudy2.ui="]) {
      const result = runScript(cookie, BASE_VIEWPORT_META);
      expect(result.existing?.attrs.content).toBe(BASE_VIEWPORT_META);
      expect(result.detached).toHaveLength(0);
      expect(result.appended).toHaveLength(0);
    }
  });

  it("survives a tampered cookie without touching the meta", () => {
    // The script deliberately does not replay decodeUiState's version rules —
    // all it can ever produce is a rung of the ladder, so a garbage value
    // degrades to "no change" and a stray number to the nearest level.
    const b64url = (value: string) =>
      Buffer.from(value, "utf8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    for (const cookie of [
      "cloudy2.ui=not-base64-!!",
      "cloudy2.ui=" + b64url("{}"),
      "cloudy2.ui=" + b64url(JSON.stringify({ v: [3, 8], pageZoom: "wide" })),
      "cloudy2.ui=" + b64url(JSON.stringify({ v: [3, 8], pageZoom: null })),
    ]) {
      const result = runScript(cookie, BASE_VIEWPORT_META);
      expect(result.existing?.attrs.content).toBe(BASE_VIEWPORT_META);
      expect(result.detached).toHaveLength(0);
    }
  });

  it("creates the meta when the document has none yet", () => {
    const result = runScript(uiCookie({ pageZoom: 1.5 }), null);
    expect(result.appended).toHaveLength(1);
    const created = result.appended[0];
    expect(created.attrs.name).toBe("viewport");
    expect(created.attrs.content).toBe(viewportMetaContent(1.5, ""));
    expect(created.attrs[VIEWPORT_BASE_ATTR]).toBe(BASE_VIEWPORT_META);
  });

  it("is idempotent: an already-correct meta is left attached", () => {
    const zoomed = viewportMetaContent(1.5, BASE_VIEWPORT_META);
    const result = runScript(uiCookie({ pageZoom: 1.5 }), zoomed);
    expect(result.detached).toHaveLength(0);
    expect(result.appended).toHaveLength(0);
    expect(result.existing?.attrs.content).toBe(zoomed);
  });

  it("normalises an already-zoomed meta instead of recording it as its base", () => {
    // A meta that arrived zoomed with no recorded base must not become its
    // own pristine base — that made stepping back to 100% a no-op.
    const result = runScript(uiCookie({ pageZoom: 1.5 }), "initial-scale=1.75, viewport-fit=cover");
    expect(result.existing?.attrs.content).toBe("initial-scale=1.5, viewport-fit=cover");
    expect(result.existing?.attrs[VIEWPORT_BASE_ATTR]).toBe(
      "width=device-width, initial-scale=1, viewport-fit=cover",
    );
  });

  it("restores from the recorded base, not from the zoomed content", () => {
    // A document whose live meta is already zoomed but whose remembered level
    // is 100% must not be touched — the pristine base lives on the attribute.
    const zoomed = viewportMetaContent(1.5, BASE_VIEWPORT_META);
    const result = runScript(uiCookie({ pageZoom: 1 }), zoomed);
    expect(result.existing?.attrs.content).toBe(zoomed);
    expect(result.detached).toHaveLength(0);
  });
});
