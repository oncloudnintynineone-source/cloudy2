/**
 * The parity test — the executable form of the promise this surface makes.
 *
 * Two directions, both checked against the filesystem rather than against a
 * hand-maintained list, because a list is exactly the thing that drifts:
 *
 * 1. **Registry ↔ route files.** Every capability has a route file that exports
 *    its verb, and every verb exported by a route file under `/api/v1` belongs to
 *    a capability. A route that exists but is not in the registry is invisible to
 *    the docs and to a test author; a capability with no route is a documented
 *    lie. Both fail here.
 * 2. **Actions ↔ registry.** Every export of every `"use server"` module is
 *    either exposed by a capability, deferred to a named later slice, excluded
 *    with a reason, or not an action at all. Adding an action and forgetting the
 *    registry therefore fails CI, which is the only way the "the API can do
 *    nothing the UI cannot" half of the promise stays true as the app grows.
 *
 * The registry is imported, not re-declared, so this test cannot pass by
 * agreeing with itself. It deliberately does **not** import the handler map:
 * doing so would load every domain module (and the DB proxy) into a unit test,
 * and `Record<CapabilityId, Endpoint>` in `src/lib/api/handlers/index.ts`
 * already makes a missing handler a compile error.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import {
  DEFERRED_ACTION,
  EXCLUDED_ACTION,
  NOT_AN_ACTION,
} from "@/lib/api/action-decisions";
import { CAPABILITIES, capabilityKey } from "@/lib/api/capabilities";
import { isTestApiEnabled } from "@/lib/api/run-gate";

const ROOT = process.cwd();
const API_ROOT = "src/app/api/v1";

// ---------------------------------------------------------------------------
// Filesystem + parsing helpers
// ---------------------------------------------------------------------------

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(path));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(path);
    }
  }
  return out;
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(join(ROOT, path), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

/** True when the file's first statement is the `"use server"` directive. */
function isServerModule(path: string): boolean {
  const source = parse(path);
  const first = source.statements[0];
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use server"
  );
}

/** True for an arrow, a `function`, or an `async` version of either. */
function isFunctionLike(node: ts.Node): boolean {
  return (
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isAsExpression(node)
  );
}

/** The names in an `export { a, b }` clause; nothing for any other statement. */
function reexportedNames(statement: ts.Statement): string[] {
  if (!ts.isExportDeclaration(statement) || !statement.exportClause) {
    return [];
  }
  return ts.isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map((element) => element.name.text)
    : [];
}

/**
 * The names a module exports as a callable.
 *
 * Types, interfaces and plain data exports are skipped: the parity promise is
 * about things a user can *do*. `export { a, b }` and `export const x = async …`
 * both count, because both are reachable from a client.
 */
function exportedFunctions(path: string): string[] {
  const names = new Set<string>();
  for (const statement of parse(path).statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!exported) {
      continue;
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      names.add(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declarator of statement.declarationList.declarations) {
        const init = declarator.initializer;
        if (declarator.name && ts.isIdentifier(declarator.name) && init && isFunctionLike(init)) {
          names.add(declarator.name.text);
        }
      }
    } else {
      for (const name of reexportedNames(statement)) {
        names.add(name);
      }
    }
  }
  return [...names];
}

/**
 * Exported values of a `"use server"` module that are not *written* as functions
 * but could still **be** one at runtime.
 *
 * `export const doThing = audited(async () => …)` is a call expression, and
 * `export const doThing = otherFn` is an alias; both are callable from a client
 * exactly as a declared action is. `exportedFunctions` cannot see either, so
 * without this second walk the parity promise would silently stop covering a
 * whole syntactic shape -- and a green check that stopped looking is worse than
 * no check, because it reads as a verdict.
 *
 * Literals, object literals and arrays are excluded on purpose: a server module
 * exposes functions, so a constant is not a capability waiting to be noticed.
 */
function exportedOpaqueValues(path: string): string[] {
  const names = new Set<string>();
  for (const statement of parse(path).statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!exported || !ts.isVariableStatement(statement)) {
      continue;
    }
    for (const declarator of statement.declarationList.declarations) {
      const init = declarator.initializer;
      const couldBeFunction =
        init !== undefined &&
        !isFunctionLike(init) &&
        (ts.isCallExpression(init) || ts.isPropertyAccessExpression(init) || ts.isIdentifier(init));
      if (couldBeFunction && ts.isIdentifier(declarator.name)) {
        names.add(declarator.name.text);
      }
    }
  }
  return [...names];
}

/** Every export that has been given a status, from any of the four lists. */
function decidedExports(): Set<string> {
  const decided = new Set<string>();
  for (const capability of CAPABILITIES) {
    if (capability.action) {
      decided.add(capability.action);
    }
  }
  for (const list of [DEFERRED_ACTION, EXCLUDED_ACTION, NOT_AN_ACTION]) {
    for (const entry of list) {
      decided.add(`${entry.module}#${entry.export}`);
    }
  }
  return decided;
}

/** The capability id string passed to `handle("…", …)` in a route file. */
function handledCapabilities(path: string): { method: string; id: string }[] {
  const source = parse(path);
  const out: { method: string; id: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    ) {
      const methodName = node.name.text.toUpperCase();
      const call = findHandleCall(node);
      if (call) {
        out.push({ method: methodName, id: call });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

function findHandleCall(node: ts.Node): string | null {
  let found: string | null = null;
  const visit = (inner: ts.Node): void => {
    if (
      ts.isCallExpression(inner) &&
      ts.isIdentifier(inner.expression) &&
      inner.expression.text === "handle" &&
      inner.arguments[0] !== undefined &&
      ts.isStringLiteral(inner.arguments[0])
    ) {
      found = inner.arguments[0].text;
      return;
    }
    ts.forEachChild(inner, visit);
  };
  visit(node);
  return found;
}

/**
 * Every name a module exports, callable or not.
 *
 * The staleness check below needs this rather than {@link exportedFunctions}: a
 * capability's `action` can name a read helper that is a `cache(() => …)` const
 * (`listEventTypes`), which is not a function *declaration* but is still the
 * name the endpoint calls. What the check asks is only "does that name still
 * exist here".
 */
function exportedNames(path: string): string[] {
  const names = new Set<string>();
  for (const statement of parse(path).statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!exported) {
      continue;
    }
    // `export type X = …` and `export interface X` are erased at runtime, so a
    // registry entry could never call them; skip the whole statement instead of
    // reporting a name that exists only in the type system.
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      continue;
    }
    const reexported = reexportedNames(statement);
    if (reexported.length > 0) {
      for (const name of reexported) {
        names.add(name);
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declarator of statement.declarationList.declarations) {
        if (ts.isIdentifier(declarator.name)) {
          names.add(declarator.name.text);
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      names.add(statement.name.text);
    } else if (ts.isClassDeclaration(statement) && statement.name) {
      names.add(statement.name.text);
    }
  }
  return [...names];
}

/** `/api/v1/events/{eventId}` → `src/app/api/v1/events/[eventId]/route.ts`. */
function routeFileFor(path: string): string {
  return `${API_ROOT}${path.slice("/api/v1".length).replace(/\{[^}]+\}/g, (m) => `[${m.slice(1, -1)}]`)}/route.ts`;
}

// ---------------------------------------------------------------------------
// 1. Registry shape
// ---------------------------------------------------------------------------

describe("capability registry", () => {
  it("has unique ids and unique method+path pairs", () => {
    const ids = CAPABILITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);

    const keys = CAPABILITIES.map((c) => capabilityKey(c.method, c.path));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("names every id as <resource>.<verb> and every path under /api/v1", () => {
    for (const capability of CAPABILITIES) {
      expect(capability.id).toMatch(/^[a-zA-Z][a-zA-Z]*\.[a-zA-Z][a-zA-Z]*$/);
      expect(capability.path.startsWith("/api/v1/")).toBe(true);
      expect(capability.path.endsWith("/")).toBe(false);
      expect(capability.note.length).toBeGreaterThan(0);
    }
  });

  it("addresses every path parameter it declares", () => {
    // A `{param}` the handler never reads is a path that cannot work; the
    // handler map is not imported here, so the cheapest honest check is that the
    // placeholder names are the ones the surface actually uses.
    const known = new Set(["id", "eventId"]);
    for (const capability of CAPABILITIES) {
      for (const match of capability.path.matchAll(/\{([^}]+)\}/g)) {
        expect(known.has(match[1])).toBe(true);
      }
    }
  });

  it("names every GET like a read", () => {
    // The registry is data, so "GET means read" is worth stating as a test: the
    // one operation that reads and writes (the access *sync*) is a POST precisely
    // because it writes. This is a naming rule, not a proof of purity -- what it
    // buys is that a new read verb has to be added to this list on purpose, and
    // the person adding it has to look at why the surface says GET.
    for (const capability of CAPABILITIES) {
      if (capability.method === "GET") {
        expect(capability.id).toMatch(/\.(list|read|calendarAccess|accessRole)$/);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Registry ↔ route files
// ---------------------------------------------------------------------------

describe("route files", () => {
  it("exist for every capability and export its verb", () => {
    const missing: string[] = [];
    for (const capability of CAPABILITIES) {
      const file = routeFileFor(capability.path);
      if (!existsSync(join(ROOT, file))) {
        missing.push(`${capability.id} → ${file} (missing)`);
        continue;
      }
      const exports = handledCapabilities(file);
      const entry = exports.find((e) => e.id === capability.id);
      if (!entry) {
        missing.push(`${capability.id} → ${file} (no handle("${capability.id}") call)`);
      } else if (entry.method !== capability.method) {
        missing.push(
          `${capability.id} → ${file} (exported as ${entry.method}, registered as ${capability.method})`,
        );
      }
    }
    expect(missing).toEqual([]);
  });

  it("export nothing that is not a registered capability", () => {
    const registered = new Map<string, string>(
      CAPABILITIES.map((c) => [c.id, capabilityKey(c.method, c.path)]),
    );
    const routeFiles = walk(API_ROOT).filter((p) => p.endsWith("/route.ts"));
    expect(routeFiles.length).toBeGreaterThan(0);

    const orphans: string[] = [];
    for (const file of routeFiles) {
      for (const { method, id } of handledCapabilities(file)) {
        const key = registered.get(id);
        if (!key) {
          orphans.push(`${file}: handle("${id}") is not in the registry`);
        } else if (!key.startsWith(`${method} `)) {
          orphans.push(`${file}: exports ${method} for ${id}, registered as ${key}`);
        }
      }
    }
    expect(orphans).toEqual([]);
  });

  it("covers every route file it walks (no file exports a verb handle() never sees)", () => {
    // A route file that exports `DELETE` but never calls `handle` would answer
    // with `undefined`, which Next turns into a 500.
    const bad: string[] = [];
    for (const file of walk(API_ROOT).filter((p) => p.endsWith("/route.ts"))) {
      const source = parse(file);
      for (const statement of source.statements) {
        if (!ts.isFunctionDeclaration(statement) || !statement.name) {
          continue;
        }
        if (!findHandleCall(statement)) {
          bad.push(`${file}: ${statement.name.text} does not call handle()`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 3. Actions ↔ registry — the direction that keeps the promise true
// ---------------------------------------------------------------------------

describe("server actions", () => {
  const serverModules = walk("src").filter(isServerModule);

  it("finds the action modules (a silent zero here would make the rest vacuous)", () => {
    expect(serverModules.length).toBeGreaterThan(20);
  });

  it("accounts for every export of every module", () => {
    const decided = decidedExports();

    const unaccounted: string[] = [];
    for (const file of serverModules) {
      const normalized = file.split(sep).join(posix.sep);
      for (const name of exportedFunctions(file)) {
        const ref = `${normalized}#${name}`;
        if (!decided.has(ref)) {
          unaccounted.push(ref);
        }
      }
    }

    // A new `"use server"` export must be *decided about*, not merely added: put
    // it in CAPABILITIES, DEFERRED_ACTION, EXCLUDED_ACTION or NOT_AN_ACTION.
    expect(unaccounted).toEqual([]);
  });

  it("accounts for a wrapped or aliased action, not only a written one", () => {
    // The test above only sees exports that look like functions. This closes the
    // gap for the ones that merely could be: a wrapper call or an alias is just
    // as reachable from a client, so it carries the same obligation to have a
    // recorded status. Nothing in the repo matches today -- that is the point.
    const decided = decidedExports();
    const undecided: string[] = [];
    for (const file of serverModules) {
      const normalized = file.split(sep).join(posix.sep);
      for (const name of exportedOpaqueValues(file)) {
        const ref = `${normalized}#${name}`;
        if (!decided.has(ref)) {
          undecided.push(ref);
        }
      }
    }
    expect(undecided).toEqual([]);
  });

  it("names actions that still exist in the module they name", () => {
    // The other direction: a renamed action leaves a registry entry pointing at
    // nothing, which is how documentation quietly becomes fiction.
    const byModule = new Map<string, Set<string>>();
    const stale: string[] = [];
    const refs = [
      ...CAPABILITIES.filter((c) => c.action).map((c) => ({
        module: c.action as string,
        name: "",
      })),
      ...DEFERRED_ACTION.map((d) => ({ module: d.module, name: d.export })),
      ...EXCLUDED_ACTION.map((d) => ({ module: d.module, name: d.export })),
      ...NOT_AN_ACTION.map((d) => ({ module: d.module, name: d.export })),
    ];

    for (const ref of refs) {
      const [module, name] = ref.module.includes("#")
        ? ref.module.split("#")
        : [ref.module, ref.name];
      if (!existsSync(join(ROOT, module))) {
        stale.push(`${module}#${name} (module gone)`);
        continue;
      }
      let names = byModule.get(module);
      if (!names) {
        names = new Set(exportedNames(module));
        byModule.set(module, names);
      }
      if (!names.has(name)) {
        stale.push(`${module}#${name}`);
      }
    }
    expect(stale).toEqual([]);
  });

  it("gives every deferred and excluded action a reason and a UI route", () => {
    // Form, not padding: a reason is a sentence that ends with a full stop, and
    // a cross-reference ("See createQuickLink.") is a legitimate one. What must
    // never happen is an entry that records no decision at all.
    for (const entry of [...DEFERRED_ACTION, ...EXCLUDED_ACTION]) {
      expect(entry.uiRoute.startsWith("/")).toBe(true);
      const reason = "reason" in entry ? entry.reason : entry.note;
      expect(reason.length).toBeGreaterThanOrEqual(10);
      expect(reason.endsWith(".")).toBe(true);
    }
    for (const entry of DEFERRED_ACTION) {
      expect(entry.slice.length).toBeGreaterThan(0);
    }
  });

  it("points every capability at a UI route that exists", () => {
    const checked = new Map<string, boolean>();
    for (const capability of CAPABILITIES) {
      if (!checked.has(capability.uiRoute)) {
        // A capability's UI route is a page under the protected group (or, for a
        // public landing surface, under `src/app` directly).
        checked.set(
          capability.uiRoute,
          existsSync(join(ROOT, `src/app${capability.uiRoute}/page.tsx`)) ||
            existsSync(join(ROOT, `src/app/(protected)${capability.uiRoute}/page.tsx`)),
        );
      }
      expect(checked.get(capability.uiRoute)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The gate and the status table
// ---------------------------------------------------------------------------

describe("isTestApiEnabled", () => {
  it("is on only when the switch is set and this is not Cloud Run", () => {
    expect(isTestApiEnabled({})).toBe(false);
    expect(isTestApiEnabled({ ENABLE_TEST_API: "1" })).toBe(true);
    expect(isTestApiEnabled({ ENABLE_TEST_API: "1", K_SERVICE: "cloudy2" })).toBe(false);
    // Anything but the exact "1" is off: a typo must not open the surface.
    expect(isTestApiEnabled({ ENABLE_TEST_API: "true" })).toBe(false);
    expect(isTestApiEnabled({ ENABLE_TEST_API: "0" })).toBe(false);
    // NODE_ENV is never consulted, so a production *build* of the dev preview
    // still serves the surface.
    expect(isTestApiEnabled({ ENABLE_TEST_API: "1", NODE_ENV: "production" })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. Path ↔ file mapping sanity
// ---------------------------------------------------------------------------

describe("routeFileFor", () => {
  it("maps a templated path onto Next's bracket segment", () => {
    expect(routeFileFor("/api/v1/events")).toBe(`${API_ROOT}/events/route.ts`);
    expect(routeFileFor("/api/v1/events/{eventId}")).toBe(`${API_ROOT}/events/[eventId]/route.ts`);
    expect(routeFileFor("/api/v1/departments/{id}/access/sync")).toBe(
      `${API_ROOT}/departments/[id]/access/sync/route.ts`,
    );
  });

  it("keeps the static /order path out of the {id} file", () => {
    // Next ranks a static segment above a dynamic one, which is what lets
    // `PUT /departments/order` and `GET /departments/{id}` coexist.
    expect(routeFileFor("/api/v1/departments/order")).toBe(
      `${API_ROOT}/departments/order/route.ts`,
    );
    expect(relative(ROOT, join(ROOT, API_ROOT)).length).toBeGreaterThan(0);
    expect(statSync(join(ROOT, API_ROOT)).isDirectory()).toBe(true);
  });
});
