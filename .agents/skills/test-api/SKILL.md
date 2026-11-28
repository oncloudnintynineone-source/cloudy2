---
name: test-api
description: Drives this app over HTTP through /api/v1, the UI/API parity surface. Use when testing a user or admin capability end to end, signing in as staff/admin/break-glass, calling the API from curl or PowerShell, running pnpm test:api, writing a test under tests/api, or adding or changing an endpoint under src/app/api/v1.
---

# 1. Test API — `/api/v1`

## Table of contents

- [1.1 When to reach for this surface](#11-when-to-reach-for-this-surface)
- [1.2 What this skill deliberately does not carry](#12-what-this-skill-deliberately-does-not-carry)
- [2. Before the first call](#2-before-the-first-call)
- [3. Signing in](#3-signing-in)
- [4. Reading a response](#4-reading-a-response)
- [5. Running the HTTP suite](#5-running-the-http-suite)
- [6. Writing a new HTTP test](#6-writing-a-new-http-test)
- [7. Adding or changing an endpoint](#7-adding-or-changing-an-endpoint)
- [8. Known gaps — do not "fix" these](#8-known-gaps--do-not-fix-these)
- [9. Where the truth lives](#9-where-the-truth-lives)

## 1.1 When to reach for this surface

`/api/v1` exists so a test can drive every user and admin capability over HTTP
through one standardized route. Its promise has two halves, and the second is what
makes the first trustworthy: whatever the interface can do, the API can do — and
whatever the interface cannot do, the API cannot do either. An API wider than the
UI lets a test pass by producing a state no user could ever reach, which means the
bug it was hunting was never in the path it exercised. Parity is a **test-validity**
property, not a tidiness rule.

| You want to | Use |
| --- | --- |
| Assert app behaviour end to end — guards, validation, audit, side effects | This surface |
| Test a pure rule, a parser, a projection | A `src/**/*.test.ts` unit test under `pnpm test` |
| Check what a screen looks like | A browser, not the API |

The rule that overrides everything below: **if the interface cannot do it, the
endpoint must not exist.** Never add an endpoint to make a test easier.

Design, rationale and the full contract: `docs/api-parity.md`.

## 1.2 What this skill deliberately does not carry

**No endpoint table.** `src/lib/api/capabilities.ts` already is one, and it is checked
against the filesystem on every `pnpm test`; a second copy here would be a second thing
to keep true, which is exactly the drift the surface exists to prevent. §9 says where to
read the real one.

## 2. Before the first call

- **The gate.** `ENABLE_TEST_API=1` in `.env.local` (or on the dev preview). Without
  it every `/api/v1/**` route answers **404** — the same answer production gives,
  deliberately indistinguishable from a path that never existed. A 404 on a route you
  are sure is registered means the gate, not the route.
- **Production cannot be switched on.** The gate is that variable **and** the absence
  of `K_SERVICE`, which Cloud Run sets. Never `NODE_ENV`: Vercel builds the dev preview
  as a *production* build, so `NODE_ENV` is `"production"` there too.
- **Serve it.** `pnpm dev`.
- **There are no API tokens.** A caller signs in through NextAuth exactly as a browser
  does and sends the session cookie. The API has no privilege path the UI lacks.

## 3. Signing in

NextAuth v4 credentials, three steps, nothing to mint:

1. `GET /api/auth/csrf` → `csrfToken` + the csrf cookie.
2. `POST /api/auth/callback/credentials` (form-encoded, `redirect: manual`) with
   `csrfToken`, `callbackUrl`, `mode`, `phone`, `secret` → `next-auth.session-token`.
3. Send that cookie on every `/api/v1` call.

`mode` is `staff` or `admin`. Staff sends `secret` as `[phone][keyword]`; admin sends
the shared PIN with a `phone`, or a **blank** `phone` with the break-glass root secret,
which needs no roster row and so survives a wiped database. Dev credentials are in
`.env.local`.

Every **write** also needs `x-cloudy2-api: 1`. A missing header earns **401, not 403** —
the caller has not yet proven who it is.

Full copy-paste recipes: `docs/api-parity.md` §6.2 (curl) and §6.3 (PowerShell).

## 4. Reading a response

Every response is JSON — including the 404 for a path that does not exist — and every
one is `no-store`.

```jsonc
{ "ok": true, "eventTypes": [ /* … */ ] }
{ "ok": false, "error": "Missing required field \"name\"", "code": "MALFORMED", "field": "name" }
```

Branch on `code`. `error` is prose for a human and is not contractual; `field` is
omitted, not `null`, when no single input is to blame.

| `code` | Status | Who is at fault |
| --- | --- | --- |
| `MALFORMED` | 400 | Caller: bad JSON, unknown key, wrong type, missing required field, non-UUID id |
| `UNAUTHORIZED` | 401 | No session, or no CSRF header on a write |
| `FORBIDDEN` | 403 | Signed in without the role the capability asks for |
| `NOT_FOUND` | 404 | Not a capability, or the action could not find the row |
| `METHOD_NOT_ALLOWED` | 405 | Real path, wrong verb — `Allow` names the one to use |
| `CONFLICT` | 409 | The write collides with existing state |
| `DEPENDENCY` | 502 | Google, or another dependency, refused |
| `VALIDATION` | 422 | A well-formed request the app itself refused |
| `INTERNAL` | 500 | A bug |

Two of those decide what an assertion should say, and getting them backwards writes a
test that proves nothing:

- **400 `MALFORMED`** means the *boundary* refused the request. No action ran and
  **nothing was audited**. A test asserting 400 is testing its own request, not the app.
- **422 `VALIDATION`** means the action ran and refused, for the reason the form would
  give. A test asserting 422 is testing the product.

Guards a capability can declare: `session`, `admin`, `kah` (KAH members and admins, the
`/kah-status` rule). The four refusals raised before any action are `missing-header` 401,
`no-session` 401, `not-admin` 403, `not-kah` 403.

## 5. Running the HTTP suite

```bash
pnpm test:api
```

Runs `tests/api/**` under `vitest.api.config.ts` — files **sequential** (they share one
dev preview and their writes are not independent), 30 s test and hook timeouts. It is
**not** part of `pnpm test` and **not** in CI: a suite needing a signed-in admin against
a seeded database is a tool, not a gate, and making it a gate teaches the team to ignore
a red build.

Credentials come from the **shell**, never from `.env.local`:

| Variable | Default | Meaning |
| --- | --- | --- |
| `API_BASE_URL` | `http://localhost:3000` | The app to hit |
| `API_ADMIN_PHONE` + `API_ADMIN_PIN` | — | A named admin |
| `API_ROOT_SECRET` | — | Break-glass root; no roster row, so it works against a fresh database |

```powershell
$env:API_BASE_URL   = "https://<preview-url>"
$env:API_ADMIN_PHONE = "…"
$env:API_ADMIN_PIN   = "…"
pnpm test:api
```

The suite **skips itself** rather than failing when it cannot run, and prints one
distinct sentence for "no app", "surface gated off" and "no credentials" — a skipped
test that explains nothing is how a suite stops being trusted. If you extend the skip
logic, keep that property.

- `contract.test.ts` — the behaviours every endpoint shares: gate, guard, CSRF header,
  verb, boundary, envelope, `no-store`.
- `eventTypes.test.ts` — a full round-trip on the one resource that is pure Postgres.

## 6. Writing a new HTTP test

Use `tests/api/helpers.ts`. Never hand-roll `fetch` or the login dance — a test that
mints its own JWT is testing its own secret instead of the app's guard.

```ts
import { afterAll, describe, expect, it } from "vitest";

import { appIsUp, call, expectOk, explainSkip, login, RUN } from "./helpers";

const up = await appIsUp();
let skip: string | false = up ? false : "no app at API_BASE_URL — start `pnpm dev` or set it";
let admin = "";
if (up) {
  try {
    admin = await login();
  } catch (error) {
    skip = (error as Error).message;
  }
}
skip = explainSkip(skip);

const NAME = `API Group ${RUN}`;
let groupId = "";

const idOf = async (name: string) =>
  String(((await expectOk("GET", "/api/v1/event-type-groups", { cookie: admin })).groups as {
    id: string;
    name: string;
  }[]).find((row) => row.name === name)?.id ?? "");

describe("event-type groups", () => {
  // Delete what you create. The delete is idempotent, so this is harmless after a
  // clean run and is the only thing keeping the row out of a shared dev preview.
  afterAll(async () => {
    if (skip || !groupId) return;
    await call("DELETE", `/api/v1/event-type-groups/${groupId}`, { cookie: admin }).catch(
      () => undefined,
    );
  });

  it.skipIf(skip)("creates and renames a group", async () => {
    await expectOk("POST", "/api/v1/event-type-groups", { cookie: admin, body: { name: NAME } });
    groupId = await idOf(NAME);
    // skipIf is decided at collection time, so a dependency is asserted, not skipped.
    expect(groupId, "the create did not succeed").toMatch(/^[0-9a-f-]{36}$/);
    await expectOk("PUT", `/api/v1/event-type-groups/${groupId}`, {
      cookie: admin,
      body: { name: `${NAME} renamed` },
    });
  });
});
```

- **A create returns `201 {ok:true}` and no id.** Re-read the list and find your row by
  its `RUN`-suffixed name, as above. The surface projects what a screen shows, and no
  screen needs a just-created id back from a POST it did not make.
- **`it.skip(cond)` is not callable in vitest 4 — `it.skipIf(cond)` is.** `skipIf` is
  decided at *collection* time, before any request runs, so a step that depends on an
  earlier one cannot skip itself at runtime. Assert the dependency instead
  (`expect(id).toMatch(/^[0-9a-f-]{36}$/)`), so a failed create fails once, clearly.
- **`call(..., { apiHeader: false })`** tests the CSRF guard; **omitting `cookie`** tests the
  session guard. Both already live in `contract.test.ts` — add a case there, not here.
- Cross-cutting behaviour belongs in `contract.test.ts` **once**. Repeating it in a
  resource suite is duplication; a new endpoint that breaks it breaks that file.
- **Delete what you create**, in an `afterAll`. Where no delete exists — **users** — suffix
  created names with `RUN` instead, so reruns do not collide on the shortname and phone
  unique indexes, which would look like a product bug.
- Prefer **event types and event-type groups** for a round-trip. A department provisions
  a real Google calendar and an event writes copies into every tagged calendar; an event
  type is pure Postgres, so a failed run orphans nothing in Google.
- **Webhooks fire on every successful write and cannot be suppressed.** A test that
  silences them is testing a system the UI does not have.
- **`cachedConfig` has a 60-second TTL** for users, departments and event types, so
  read-after-write is not immediate.

## 7. Adding or changing an endpoint

The six steps are `docs/api-parity.md` §9. The invariants that actually bite:

- **`notFound()` throws.** Keep it outside any `try`, or the catch turns a 404 into a 500.
- The route guard exists so `requireAdmin()`'s `redirect()` never reaches a fetch caller
  (a JSON client following a 302 to `/login` gets a baffling 200-with-HTML). The action's
  own guard then runs a **second** time and stays authoritative. Both stay; removing
  either one makes the surface weaker.
- `src/lib/api/capabilities.ts` is **data only** — no imports, no functions, no
  `Response` — because that is what lets the parity test read it beside the action
  modules and the route files. Decisions for actions that are *not* exposed go in
  `src/lib/api/action-decisions.ts` as deferred, excluded, or not-an-action.
- An input spec mirrors what the form **actually submits**, including `""` where a
  cleared select submits `""`. Default nothing the action owns.
- Path parameters are only ever `{id}` or `{eventId}`, and both are UUIDs.
- A route file is `dynamic = "force-dynamic"`, `runtime = "nodejs"`, and one exported
  function per verb, each a one-line `handle(...)` call.

`pnpm test` fails, on purpose, when: an `action` reference is stale; a route file is
orphaned; a `uiRoute` names no real `page.tsx`; or a `"use server"` export — including
one that is **wrapped or aliased** rather than declared — carries no recorded decision.
Adding an action without deciding its HTTP status is not something you can forget.

## 8. Known gaps — do not "fix" these

Each is a place where the API is **not wider** than the UI, which is the direction that
matters. They are recorded so nobody invents an endpoint for one.

| Gap | Why it stays |
| --- | --- |
| No `DELETE /users/{id}` | The user row menu has no delete. A roster row is disabled, not removed. |
| No event-type reorder | The UI drags **groups**; a type's order inside a group is not a thing an admin can set. |
| No admin-secret endpoints | `ADMIN_PIN` / `ADMIN_INITIAL_PASSWORD` are env-managed and reconciled from env on every login. |
| Webhooks cannot be suppressed | Every successful write dispatches, from the action. |
| No `GET /departments/{id}/access` | The only read of access writes Google ACL reconciliation. Use `POST …/access/sync`. |

Two facts a test author meets:

- **`guard: session` on `GET /api/v1/events` means *signed in*, not *their events*.**
  `listCalendars()` takes no user and `readCalendarRange` authorizes nothing, because the
  dashboard's own filter already offers every calendar to every signed-in user and
  `user_calendar_access` deliberately does not gate it. That is parity, not an escalation.
- **`createDepartment` provisions the Google calendar before the database transaction**,
  so a failed create can orphan a real calendar. Pre-existing UI behaviour, reported and
  deliberately not fixed; recorded as a `note` on `departments.create` in the registry.

## 9. Where the truth lives

- `src/lib/api/capabilities.ts` — the whole surface as data. Read it directly for the
  authoritative list of 44 capabilities; it is data-only precisely so you can.
- `docs/api-parity.md` §5 — the same list as tables, per resource.
- `src/lib/api/action-decisions.ts` — what is deliberately *not* exposed, and why.
- `tests/api/` — worked examples of everything above.

When these disagree, the registry wins and the prose is the bug — fix the prose.
