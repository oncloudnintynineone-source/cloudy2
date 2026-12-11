import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { BASE_PAGES, SETTINGS_SUBTABS, resolveLaunchTarget } from "@/lib/ui/uiState";
import { PAGE_ZOOM_LEVELS, viewportMetaContent } from "@/lib/ui/pageZoom";
import { COLD_START_WAIT_LINES } from "@/lib/loading/waitCopy";

/**
 * The PWA launch shell is a static HTML file served straight from the service
 * worker precache on every launch (see docs/pwa-offline.md §1.5.1), so its
 * redirect logic has to be inline JS — it cannot import `resolveLaunchTarget`.
 * That duplication is the risk these tests exist to contain: they parse the
 * shell and hold it to the same route whitelist the server uses, plus the two
 * structural properties the fix depends on.
 */
const SHELL_HTML = readFileSync(new URL("../../../public/loading.html", import.meta.url), "utf8");

function shellRoutes(): string[] {
  const match = /<script type="application\/json" id="c2-launch-routes">([\s\S]*?)<\/script>/.exec(
    SHELL_HTML,
  );
  if (!match) throw new Error("launch shell is missing its #c2-launch-routes block");
  return JSON.parse(match[1]) as string[];
}

describe("PWA launch shell", () => {
  it("whitelists exactly the routes resolveLaunchTarget can return", () => {
    expect(new Set(shellRoutes())).toEqual(new Set([...BASE_PAGES, ...SETTINGS_SUBTABS]));
  });

  it("is the launch's only resolver: the SW route never redirects away from it", () => {
    // The launch route must answer `/` with this shell, unconditionally. A
    // redirect there replaces the guaranteed paint with a *second* navigation,
    // and on a cold launch the only thing on screen while that one waits on the
    // network is the Android splash — the exact bug this page exists to kill.
    // (The route cannot peek at the remembered page instead either: `Cookie` is
    // a forbidden request header, appended after service-worker interception,
    // so `request.headers` never carries it.)
    const sw = readFileSync(new URL("../../../src/app/sw.ts", import.meta.url), "utf8");
    const start = sw.indexOf("async function handleLaunchRequest");
    const end = sw.indexOf("function isLaunchRequest");
    expect(start).toBeGreaterThan(-1);
    const body = sw.slice(start, end);
    expect(body).toContain("matchPrecache(LAUNCH_SHELL_URL)");
    expect(body).not.toContain("Response.redirect");
    expect(body.toLowerCase()).not.toContain("cookie");
  });

  it("renders one plain loading block, not a view-shaped skeleton", () => {
    // Dashboard views are on-demand tabs whose renderer kind is only known
    // after the server resolves the active tab, so the launch shell can no
    // longer shape its skeleton to the remembered view. It paints one neutral
    // block matching dashboard/loading.tsx's plain box instead (which also
    // reads correctly when the launch redirects to parade/contacts/settings).
    expect(SHELL_HTML).toContain('id="c2-main"');
    expect(SHELL_HTML).toContain("plainbox");
    expect(SHELL_HTML).not.toContain("data-variant=");
    expect(SHELL_HTML).not.toContain("data-view=");
  });

  it("carries the brand overlay mirroring the route skeleton", () => {
    // The cold start must read as one continuous surface: the precached app
    // icon breathing over the loading line, identical in intent to the
    // `c2-boot-brand` overlay in ColdStartBrandOverlay (the client component
    // `DashboardShellSkeleton` renders inside the plain box). Pin both sides
    // so neither can drift silently.
    expect(SHELL_HTML).toContain('class="boot-brand"');
    expect(SHELL_HTML).toContain('src="/icon.svg"');
    expect(SHELL_HTML).toContain("Waking from Deep Sleep");
    const overlay = readFileSync(
      new URL("../../../src/components/ColdStartBrandOverlay.tsx", import.meta.url),
      "utf8",
    );
    expect(overlay).toContain("c2-boot-brand");
    expect(overlay).toContain("Waking from Deep Sleep");
  });

  it("pins the rotating cold-start subline to COLD_START_WAIT_LINES", () => {
    // Both halves of the cold-start surface rotate the same lines: the React
    // overlay renders RotatingWaitLines with COLD_START_WAIT_LINES, and this
    // static shell embeds the same list as #c2-boot-lines and rotates it on
    // the same cadence. Deep-equal the two so copy can never drift.
    const match = /<script type="application\/json" id="c2-boot-lines">([\s\S]*?)<\/script>/.exec(
      SHELL_HTML,
    );
    if (!match) throw new Error("launch shell is missing its #c2-boot-lines block");
    expect(JSON.parse(match[1])).toEqual([...COLD_START_WAIT_LINES]);
    // The span starts on the first line (no blank gap before the first swap).
    expect(SHELL_HTML).toContain(
      `id="c2-boot-rotate">${COLD_START_WAIT_LINES[0]}</span>`,
    );
    // Rotation mirrors the React cadence and reduced-motion guard.
    expect(SHELL_HTML).toContain("}, 2800);");
    expect(SHELL_HTML).toContain('matchMedia("(prefers-reduced-motion: reduce)")');
    const overlay = readFileSync(
      new URL("../../../src/components/ColdStartBrandOverlay.tsx", import.meta.url),
      "utf8",
    );
    expect(overlay).toContain("RotatingWaitLines");
    expect(overlay).toContain("COLD_START_WAIT_LINES");
  });

  it("follows the app's manual color-scheme override", () => {
    // The app (defaultColorScheme="auto") persists a ThemeToggle choice under
    // this localStorage key; the shell's head script must apply it pre-paint
    // so the skeleton doesn't flash the wrong scheme.
    expect(SHELL_HTML).toContain('localStorage.getItem("mantine-color-scheme-value")');
    expect(SHELL_HTML).toContain("data-c2-scheme");
  });

  it("only lists routes that resolveLaunchTarget accepts unchanged", () => {
    for (const route of shellRoutes()) {
      expect(resolveLaunchTarget(route, "admin")).toBe(route);
    }
  });

  it("falls back to the same default as the server", () => {
    expect(SHELL_HTML).toContain('var DEFAULT_TARGET = "/dashboard"');
    expect(resolveLaunchTarget(undefined, "user")).toBe("/dashboard");
  });

  it("defers the redirect past a presented frame", () => {
    // The whole point of the shell is that it paints before navigating away —
    // redirecting pre-paint means the Android splash never lifts, which is the
    // exact bug this page fixes. Two nested rAFs guarantee a presented frame.
    const nested = /requestAnimationFrame\(\s*function\s*\(\)\s*\{\s*requestAnimationFrame\(/.test(
      SHELL_HTML,
    );
    expect(nested).toBe(true);
    expect(SHELL_HTML).toContain("location.replace(target)");
  });

  it("does not fetch the start URL (that round trip is what we removed)", () => {
    expect(SHELL_HTML).not.toContain("fetch(");
  });

  it("bottom nav uses Chrome's edge-to-edge fast path", () => {
    // Mantine's hydrated footer pads with the *live* inset, which Chrome reads
    // as a signal to keep its bottom chin (clamping the viewport). The shell
    // mirrors the app's fast-path override — grow by the max inset, pull down
    // with `calc(live - max)` — so the launch paints to the same edge the app
    // settles into (see globals.css and docs/pwa-offline.md).
    expect(SHELL_HTML).toContain("--c2-max-bottom: env(safe-area-max-inset-bottom");
    expect(SHELL_HTML).toMatch(
      /bottom:\s*calc\(env\(safe-area-inset-bottom,\s*0px\)\s*-\s*var\(--c2-max-bottom\)\)/,
    );
  });

  it("mirrors the live header and scrolling-rail chrome", () => {
    // The header's old "Cloudy2" title + three generic icons no longer match
    // the live shell (pinned-events pill left, refresh + profile right), and
    // the footer is now a fixed-width scrolling rail. Keep the static shell's
    // shapes in step so the handoff doesn't visibly reflow.
    expect(SHELL_HTML).toContain('class="hdr-pill"');
    expect(SHELL_HTML).toContain('class="hdr-ctl"');
    expect(
      (SHELL_HTML.match(/class="hdr-ctl"[\s\S]*?<\/div>/)?.[0].match(/sk sk-pulse/g) ?? []).length,
    ).toBe(2);
    expect(SHELL_HTML).toContain("flex: 0 0 72px");
    expect(SHELL_HTML.match(/class="item"/g) ?? []).toHaveLength(5);
    expect(SHELL_HTML).not.toContain("<h1>Cloudy2</h1>");
  });
});

// --- Runtime smoke test -------------------------------------------------
//
// Static parsing can't catch a runtime throw in the shell's inline script.
// That happened once: `VIEW_VALUES` was declared inside the skeleton-builder
// IIFE, so the redirect IIFE threw `ReferenceError` on the first use and
// aborted `location.replace` — the launch landed on the skeleton and never
// left it. These tests execute the shell's actual script under a minimal DOM
// shim (via `node:vm`, no browser) and assert the navigation always fires.

interface ShellElement {
  className: string;
  style: Record<string, string>;
  textContent: string;
  appendChild(): void;
  setAttribute(name: string, value: string): void;
}

function shellMainScript(): string {
  const blocks = Array.from(
    SHELL_HTML.matchAll(/<script(?![^>]*\btype=)[^>]*>([\s\S]*?)<\/script>/g),
  );
  const main = blocks.find((b) => b[1].includes("location.replace"));
  if (!main) throw new Error("launch shell is missing its redirect script");
  return main[1];
}

/** Mirrors encodeUiState's codec for the `cloudy2.ui` cookie. */
function uiCookie(state: Record<string, unknown>): string {
  const b64 = btoa(JSON.stringify(state))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `cloudy2.ui=${encodeURIComponent(b64)}`;
}

/** Run the shell's main script with a DOM shim, then pump the two deferred
 *  animation frames so `location.replace` either fires or the test fails. */
function runShellScript(cookie: string | null) {
  const replaced: string[] = [];
  const attrsById = new Map<string, Record<string, string>>();
  const element = (id?: string): ShellElement => {
    const attrs: Record<string, string> = {};
    if (id) attrsById.set(id, attrs);
    return {
      className: "",
      style: {},
      textContent: "",
      appendChild() {},
      setAttribute(name: string, value: string) {
        attrs[name] = value;
      },
    };
  };
  const rafQueue: Array<() => void> = [];
  runInNewContext(shellMainScript(), {
    document: {
      createElement: () => element(),
      getElementById: (id: string) =>
        id === "c2-launch-routes" ? { textContent: JSON.stringify(shellRoutes()) } : element(id),
      cookie: cookie ?? "",
      documentElement: { setAttribute() {} },
    },
    location: { replace: (url: string) => replaced.push(url) },
    requestAnimationFrame: (cb: () => void) => rafQueue.push(cb),
    atob,
    btoa,
    TextDecoder,
    Uint8Array,
  });
  rafQueue.splice(0).forEach((cb) => cb());
  rafQueue.splice(0).forEach((cb) => cb());
  return { replaced, attrsById };
}

describe("launch shell redirect executes", () => {
  it("always leaves the skeleton — redirects to /dashboard with no remembered page", () => {
    expect(runShellScript(null).replaced).toEqual(["/dashboard"]);
  });

  it("redirects to the remembered page", () => {
    expect(runShellScript(uiCookie({ lastPage: "/parade-state" })).replaced).toEqual([
      "/parade-state",
    ]);
  });
});

// --- Page zoom -------------------------------------------------------------

/** The shell's own pristine viewport meta, read from the file so the fixtures
 *  cannot drift from it. */
const SHELL_VIEWPORT = /<meta name="viewport" content="([^"]*)"/.exec(SHELL_HTML)?.[1] ?? "";

function shellZoomScript(): string {
  const blocks = Array.from(
    SHELL_HTML.matchAll(/<script(?![^>]*\btype=)[^>]*>([\s\S]*?)<\/script>/g),
  );
  const zoom = blocks.find((block) => block[1].includes("initial-scale"));
  if (!zoom) throw new Error("launch shell is missing its page-zoom script");
  return zoom[1];
}

/** Run the shell's page-zoom copy against a viewport meta and return the
 *  resulting content. */
function runZoomScript(cookie: string | null, metaContent: string): string {
  return runZoomOn(shellZoomScript(), cookie, metaContent);
}

describe("launch shell page zoom", () => {
  it("rewrites the viewport meta exactly like the app's head script, per level", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      if (level === 1) continue; // 100% is the untouched case, covered below
      expect(runZoomScript(uiCookie({ pageZoom: level }), SHELL_VIEWPORT)).toBe(
        viewportMetaContent(level, SHELL_VIEWPORT),
      );
    }
  });

  it("leaves the shell at the browser default with nothing remembered", () => {
    for (const cookie of [null, "", uiCookie({ pageZoom: 1 }), uiCookie({ lastPage: "/contacts" })]) {
      expect(runZoomScript(cookie, SHELL_VIEWPORT)).toBe(SHELL_VIEWPORT);
    }
  });

  it("never restricts user scaling", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      const content = runZoomScript(uiCookie({ pageZoom: level }), SHELL_VIEWPORT);
      expect(content).not.toContain("user-scalable");
      expect(content).not.toContain("maximum-scale");
    }
  });

  it("rewrites every viewport meta, like the app's copy does", () => {
    // The app document carries two viewport metas (Next's stream plus React's
    // hydration copy) and Blink lets the last one win, so both the head script
    // and this mirror rewrite all of them. The shell has one — the loop is
    // symmetry with the copy it mirrors, and this pins that it stays a loop.
    const contents = runZoomAll(shellZoomScript(), uiCookie({ pageZoom: 1.5 }), SHELL_VIEWPORT, 2);
    expect(contents).toEqual([
      viewportMetaContent(1.5, SHELL_VIEWPORT),
      viewportMetaContent(1.5, SHELL_VIEWPORT),
    ]);
  });
});

// --- Offline documents ------------------------------------------------------

const OFFLINE_HTML = readFileSync(
  new URL("../../../public/offline.html", import.meta.url),
  "utf8",
);
const SW_SOURCE = readFileSync(new URL("../../app/sw.ts", import.meta.url), "utf8");

/** Compare viewport meta contents as unordered property sets. */
function metaPairs(content: string): Set<string> {
  return new Set(
    content
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  );
}

/** Run a page-zoom copy (any of the standalone documents') against one or more
 *  viewport metas and return the resulting contents, in document order. */
function runZoomAll(script: string, cookie: string | null, metaContent: string, metaCount = 1) {
  const nodes = Array.from({ length: metaCount }, () => {
    const attrs: Record<string, string> = { content: metaContent };
    return {
      attrs,
      meta: {
        getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
        setAttribute: (name: string, value: string) => {
          attrs[name] = value;
        },
      },
    };
  });
  runInNewContext(script, {
    document: {
      cookie: cookie ?? "",
      head: { appendChild: () => {} },
      querySelector: () => nodes[0]?.meta ?? null,
      querySelectorAll: () => nodes.map((node) => node.meta),
      createElement: () => nodes[0]?.meta,
    },
    atob,
    TextDecoder,
    Uint8Array,
  });
  return nodes.map((node) => node.attrs.content);
}

function runZoomOn(script: string, cookie: string | null, metaContent: string): string {
  return runZoomAll(script, cookie, metaContent)[0];
}

function zoomScriptOf(html: string, label: string): string {
  const block = /<script>([\s\S]*?initial-scale[\s\S]*?)<\/script>/.exec(html);
  if (!block) throw new Error(`${label} is missing its page-zoom script`);
  return block[1];
}

/** The service worker's inline offline document with its template literal
 *  evaluated, so the escape rules it is written under are exercised too — a
 *  `\s` that lost its doubling in the source reaches this runner as a plain
 *  `s`, and the cookie regex stops matching. */
function swOfflineHtml(): string {
  const literal = /const OFFLINE_FALLBACK_HTML = `([\s\S]*?)`;/.exec(SW_SOURCE);
  if (!literal) throw new Error("service worker is missing its inline offline document");
  return runInNewContext("`" + literal[1] + "`") as string;
}

describe("offline documents carry the page zoom", () => {
  for (const [label, html] of [
    ["offline page", OFFLINE_HTML],
    ["service worker offline copy", swOfflineHtml()],
  ] as const) {
    it(`zooms the ${label} like the app does`, () => {
      const viewport = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1] ?? "";
      expect(viewport).not.toBe("");
      const script = zoomScriptOf(html, label);
      for (const level of PAGE_ZOOM_LEVELS) {
        const content = runZoomOn(script, uiCookie({ pageZoom: level }), viewport);
        // Compared as property sets: these copies append their initial-scale
        // rather than replacing it in place, and order is meaningless here.
        expect(metaPairs(content)).toEqual(metaPairs(viewportMetaContent(level, viewport)));
        expect(content).not.toContain("user-scalable");
        expect(content).not.toContain("maximum-scale");
      }
      // Nothing remembered, nothing changed.
      for (const cookie of [null, "", uiCookie({ pageZoom: 1 })]) {
        expect(runZoomOn(script, cookie, viewport)).toBe(viewport);
      }
    });
  }
});
