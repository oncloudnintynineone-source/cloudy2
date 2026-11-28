# 1. `/api/v1` — the UI/API parity surface

Every capability this app has, reachable over HTTP; and no capability over HTTP
that the app does not have in its interface.

- Source: [`src/lib/api/`](../src/lib/api/) · routes in
  [`src/app/api/v1/`](../src/app/api/v1/)
- Enforced by: [`src/lib/api/capabilities.test.ts`](../src/lib/api/capabilities.test.ts)
- HTTP harness: [`tests/api/`](../tests/api/) (`pnpm test:api`)

## Table of contents

- [1.1 The promise](#11-the-promise)
- [1.2 What the promise does not say](#12-what-the-promise-does-not-say)
- [2. The gate](#2-the-gate)
  - [2.1 The rule](#21-the-rule)
  - [2.2 Why not `NODE_ENV`](#22-why-not-node_env)
- [3. Request lifecycle](#3-request-lifecycle)
  - [3.1 One request, start to finish](#31-one-request-start-to-finish)
  - [3.2 The four refusals that happen before any action](#32-the-four-refusals-that-happen-before-any-action)
- [4. The contract](#4-the-contract)
  - [4.1 The envelope](#41-the-envelope)
  - [4.2 Status codes](#42-status-codes)
  - [4.3 400 and 422 are different questions](#43-400-and-422-are-different-questions)
  - [4.4 The CSRF header](#44-the-csrf-header)
- [5. Endpoints](#5-endpoints)
  - [5.1 Events](#51-events)
  - [5.2 Roster](#52-roster)
  - [5.3 Departments](#53-departments)
  - [5.4 Event types](#54-event-types)
  - [5.5 KAH groups](#55-kah-groups)
- [6. Driving it](#6-driving-it)
  - [6.1 Sign in](#61-sign-in)
  - [6.2 curl](#62-curl)
  - [6.3 PowerShell](#63-powershell)
- [7. How the promise is kept](#7-how-the-promise-is-kept)
  - [7.1 The parity test](#71-the-parity-test)
  - [7.2 The HTTP suite](#72-the-http-suite)
- [8. Known gaps](#8-known-gaps)
- [9. Adding an endpoint](#9-adding-an-endpoint)

## 1.1 The promise

Tests drive the app through one standardized route. Whatever a user or an
administrator can do in the interface, `POST`/`PUT`/`PATCH`/`DELETE` can do; and
anything the interface cannot do, the API cannot do either.

The second half is the reason the first half is trustworthy. An API that can do
more than the UI is a testing route through the app's blind spots: a test passes
having produced a state no user could ever reach, and the bug it was looking for
was never in the path it exercised. Parity is therefore a **test-validity**
property, not a tidiness rule.

Three consequences worth stating before they surprise anyone:

- **No service layer.** A route calls the same `"use server"` action the button
  calls. There is no second implementation to drift from the first, which is the
  only way the two can be *equal* rather than merely *similar*.
- **No API tokens.** A caller signs in through NextAuth exactly as a browser
  does and sends the session cookie. The API has no privilege path the UI lacks.
- **No new capabilities.** Where the UI has no screen for it, the endpoint does
  not exist — see [§8](#8-known-gaps).

## 1.2 What the promise does not say

- It is not a **public** API. It is a test surface for the dev preview, gated off
  in production ([§2](#2-the-gate)), and it carries no versioning promise beyond
  the `v1` segment.
- It does not **mirror the UI's payloads byte for byte**. Reads project rows by
  hand: `googleCalendarId` never appears in a response, because it is the app's
  private handle on a Google resource and would become a contract on something an
  admin can legitimately change.
- It does not **re-implement a business rule**. The boundary is syntactic —
  shape, type, enum membership, id format. Uniqueness, permissions, chronology
  and Google's opinions all stay in the action, so the API cannot pass or fail a
  rule the UI does not also apply.
- An API write is **indistinguishable in the audit log** from the same UI write.
  There is no `via: "api"` marker: an audit row that says "this only happens from
  the API" would be an admission the two paths differ.

---

## 2. The gate

### 2.1 The rule

```ts
// src/lib/api/run-gate.ts
export function isTestApiEnabled(env: GateEnv = process.env): boolean {
  return env.ENABLE_TEST_API === "1" && !env.K_SERVICE;
}
```

Set `ENABLE_TEST_API=1` on the dev preview. Every `/api/v1/**` route answers
**404** when this returns false — not 403, which would confirm the surface exists
and invite someone to look for a way in.

The check is the **first statement** in `handle()`, outside the `try`, before the
registry is consulted and before the guard runs. A disabled surface should not
cost a session read.

```mermaid
flowchart LR
    A["Request to /api/v1/**"] --> B{"ENABLE_TEST_API=1<br/>and no K_SERVICE?"}
    B -- no --> N["404 notFound()<br/>(indistinguishable from a<br/>path that never existed)"]
    B -- yes --> C{"Capability in the registry<br/>and an endpoint?"}
    C -- no --> N
    C -- yes --> D{"Verb matches?"}
    D -- no --> M["405 + Allow"]
    D -- yes --> E["Guard: header, session,<br/>role"]
    E -- fail --> G["401 / 403"]
    E -- pass --> F["Boundary, then the action"]
```

### 2.2 Why not `NODE_ENV`

Vercel builds the dev preview with a **production** build, so `NODE_ENV` is
`"production"` there too. A gate on it would shut the surface out of the one
environment it exists for. Production is Cloud Run, where `K_SERVICE` is set by
the platform and cannot be forgotten — it is the backstop for a stray
`ENABLE_TEST_API=1` copied into the wrong environment.

`isTestApiEnabled` lives in its own module so the parity test can assert its
truth table without importing `run.ts`, which pulls in the handler map and
therefore every domain module.

---

## 3. Request lifecycle

### 3.1 One request, start to finish

```mermaid
sequenceDiagram
    participant T as Test client
    participant R as route.ts
    participant H as the run handle
    participant G as withApiSession
    participant B as readInput / readQuery
    participant A as the use-server action

    T->>R: PUT /api/v1/event-types/{id}<br/>Cookie + x-cloudy2-api: 1
    R->>H: handle("eventTypes.update", req, {params})
    H->>H: gate → registry → verb
    H->>G: session, admin, header
    G-->>H: session
    H->>B: validate body + path params
    B-->>H: typed input (or 400)
    H->>A: the same call the button makes
    Note over A: requireAdmin() re-runs and is<br/>authoritative; guards, audit,<br/>webhooks and cache effects are<br/>the UI's, unchanged
    A-->>H: {ok:true} | {ok:false, error, code?}
    H-->>T: 200 {ok:true,…} | 4xx/5xx {ok:false,error,code,field?}
```

The action's own `requireAdmin()` runs a **second** time. That is deliberate: the
route guard exists so a `redirect()` never reaches a fetch caller (a JSON client
following a 302 to `/login` gets a baffling 200-with-HTML), and the action's
guard stays the authority. Removing either one makes the surface weaker.

### 3.2 The four refusals that happen before any action

| `reason`           | Status | Meaning                                                                   |
| ------------------ | ------ | ------------------------------------------------------------------------- |
| `missing-header`   | 401    | A write without `x-cloudy2-api: 1` — the CSRF guard                        |
| `no-session`       | 401    | No valid session cookie                                                    |
| `not-admin`        | 403    | Signed in, but the capability is admin-only                                |
| `not-kah`          | 403    | Signed in, but not a KAH member (KAH members and admins only, as in the UI) |

A missing header earns **401**, not 403: the caller has not yet proven who it is.

---

## 4. The contract

### 4.1 The envelope

Every response is JSON, including a 404 for a path that does not exist.

```jsonc
// success
{ "ok": true, "eventTypes": [ /* … */ ] }

// failure
{ "ok": false, "error": "Missing required field \"name\"", "code": "MALFORMED", "field": "name" }
```

`ok` is written **last** when a handler builds a success body, so a projected row
that happens to carry an `ok` key cannot flip the envelope. `field` is omitted,
not `null`, when there is no single field to blame.

### 4.2 Status codes

| Code                 | Status | Who is at fault                                                       |
| -------------------- | ------ | --------------------------------------------------------------------- |
| `MALFORMED`          | 400    | Caller: unknown key, wrong type, missing required field, bad id, bad JSON |
| `UNAUTHORIZED`       | 401    | No session, or no CSRF header on a write                              |
| `FORBIDDEN`          | 403    | Signed in without the role                                             |
| `NOT_FOUND`          | 404    | The path is not a capability, or the action could not find the row     |
| `METHOD_NOT_ALLOWED` | 405    | Real path, wrong verb — `Allow` names the one to use                   |
| `VALIDATION`         | 422    | Well-formed request the **app** refused: the same refusal the form shows |
| `CONFLICT`           | 409    | A unique constraint, or state that moved under the caller              |
| `DEPENDENCY`         | 502    | Google refused; the caller may retry                                   |
| `INTERNAL`           | 500    | A bug. Fixed message, never an exception string                        |

`INTERNAL_ERROR_MESSAGE` is the constant `"The request could not be completed"`.
The real error goes to `console.error` and never to the client.

### 4.3 400 and 422 are different questions

**400 asks "did you mean to send that?"** — the request is not something this
endpoint accepts at all. **422 asks "should you have sent it?"** — the request is
legible and complete, and the app said no for the same reason the form would.

A test that expects 422 and gets 400 has a caller bug; a test that expects 400
and gets 422 has found a rule the boundary forgot to declare. The distinction is
therefore diagnostic, which is the whole reason it is worth two status codes.

### 4.4 The CSRF header

Writes require `x-cloudy2-api: 1`. The app is cookie-authenticated, so a
cross-site form can otherwise ride a live session; a browser will not let a
cross-origin form set a custom header, which is what makes the header a CSRF
guard rather than a decoration. Reads do not require it.

---

## 5. Endpoints

44 capabilities. **Guard** is `session` (any signed-in user), `admin`, or `kah`
(a KAH member or an admin). **Action** is the `"use server"` function the UI
calls and the API calls — the same one.

### 5.1 Events

| Method   | Path                                        | Guard   | Action                          |
| -------- | ------------------------------------------- | ------- | ------------------------------- |
| `GET`    | `/api/v1/events?calendarId&from&to`         | session | `fetchRangeEvents`              |
| `GET`    | `/api/v1/events/{eventId}`                  | session | `resolveEventTarget`            |
| `POST`   | `/api/v1/events`                            | session | `createEvent`                   |
| `PUT`    | `/api/v1/events/{eventId}`                  | session | `updateEvent`                   |
| `DELETE` | `/api/v1/events/{eventId}`                  | session | `deleteEvent`                   |
| `POST`   | `/api/v1/events/{eventId}/registration`     | session | `setEventRegistration`          |
| `DELETE` | `/api/v1/events/{eventId}/registration`     | session | `setEventRegistration`          |

`{eventId}` is a Google event id and is **opaque** — this surface never
re-derives what Google already owns. A copy or an occurrence is addressed by the
query triple `calendarId` + `date` + `scope` (`single` | `following` | `series`);
`GET /events` bounds its window to 31 days so one call cannot fan out across
every calendar and month.

`creatorId` is the one field no body may send. The organizer is fixed to the
acting session user at create and to the stored value on edit
(`resolveEventAuthor`), so a body that could name an organizer would be a
capability the UI does not have.

### 5.2 Roster

| Method  | Path                            | Guard   | Action                 |
| ------- | ------------------------------- | ------- | ---------------------- |
| `GET`   | `/api/v1/users`                 | admin   | `listUsers`            |
| `GET`   | `/api/v1/users/{id}`            | admin   | `listUserAccess`       |
| `POST`  | `/api/v1/users`                 | admin   | `createUser`           |
| `PUT`   | `/api/v1/users/{id}`            | admin   | `updateUser`           |
| `PATCH` | `/api/v1/users/{id}`            | admin   | `setUserStatus`        |
| `GET`   | `/api/v1/contacts`              | session | `listUsers` + departments |
| `GET`   | `/api/v1/me/calendar-access`    | session | `getMyCalendarAccess`  |

`PATCH` is the active/disabled toggle, which is all the row menu offers. There is
**no delete** — the UI has none either ([§8](#8-known-gaps)).

### 5.3 Departments

| Method | Path                                     | Guard | Action                        |
| ------ | ---------------------------------------- | ----- | ----------------------------- |
| `GET`  | `/api/v1/departments`                    | admin | `listDepartments`             |
| `GET`  | `/api/v1/departments/{id}`               | admin | `listDepartments`             |
| `POST` | `/api/v1/departments`                    | admin | `createDepartment`            |
| `PUT`  | `/api/v1/departments/{id}`               | admin | `renameDepartment`            |
| `DELETE` | `/api/v1/departments/{id}`             | admin | `deleteDepartment`            |
| `POST` | `/api/v1/departments/{id}/position`      | admin | `moveDepartment`              |
| `PUT`  | `/api/v1/departments/order`              | admin | `reorderDepartments`          |
| `POST` | `/api/v1/departments/{id}/access/sync`   | admin | `getDepartmentAccess`         |
| `POST` | `/api/v1/departments/{id}/access`        | admin | `grantDepartmentAccess`       |
| `PUT`  | `/api/v1/departments/{id}/access`        | admin | `updateDepartmentAccess`      |
| `POST` | `/api/v1/departments/{id}/access/revoke` | admin | `revokeDepartmentAccess`      |
| `GET`  | `/api/v1/departments/{id}/access-role`   | admin | `getAssignedAccessRole`       |

Two shapes here are easy to get wrong and are deliberate:

- **`/access/sync` is a `POST` and not a `GET`.** Reading a department's access
  *reconciles* assigned readers into Google's live ACLs — it writes. The UI has
  no side-effect-free read either, so the API offers none. A `GET` that silently
  changed an ACL would be the most misleading thing this surface could do.
- **`PUT /order` requires `movedId`.** The action writes its audit row only for
  the dragged row; an omitted `movedId` would renumber the list with zero audit
  rows — a write the UI cannot produce.

`googleCalendarId` is never returned.

### 5.4 Event types

| Method  | Path                                          | Guard | Action                        |
| ------- | --------------------------------------------- | ----- | ----------------------------- |
| `GET`   | `/api/v1/event-types`                         | admin | `listEventTypes`              |
| `POST`  | `/api/v1/event-types`                         | admin | `createEventType`             |
| `PUT`   | `/api/v1/event-types/{id}`                    | admin | `renameEventType`             |
| `DELETE` | `/api/v1/event-types/{id}`                   | admin | `deleteEventType`             |
| `GET`   | `/api/v1/event-type-groups`                   | admin | `listEventTypeGroups`         |
| `POST`  | `/api/v1/event-type-groups`                   | admin | `createEventTypeGroup`        |
| `PUT`   | `/api/v1/event-type-groups/{id}`              | admin | `renameEventTypeGroup`        |
| `PATCH` | `/api/v1/event-type-groups/{id}`              | admin | `setEventTypeGroupCollapsible` |
| `POST`  | `/api/v1/event-type-groups/{id}/position`     | admin | `moveEventTypeGroup`          |
| `PUT`   | `/api/v1/event-type-groups/order`             | admin | `reorderEventTypeGroups`      |
| `DELETE` | `/api/v1/event-type-groups/{id}`             | admin | `deleteEventTypeGroup`        |
| `POST`  | `/api/v1/event-type-migrations`               | admin | `runMigrationChunk`           |
| `POST`  | `/api/v1/event-type-migrations/finalize`      | admin | `finalizeEventTypeMigration`  |

There is **no `GET /event-types/{id}`** — the settings list is one read and there
is no detail screen to deep-link to. A rename answers `{ok:true, migration: …}`:
the same hint the dialog uses to offer a prefilled migration. The surface never
rewrites events behind a request that only asked to change a name.

A create answers `{ok:true}` with **no id**, because that is all the action
returns and the UI re-reads the list for its own refresh. Find the row by name.

### 5.5 KAH groups

| Method   | Path                      | Guard | Action           |
| -------- | ------------------------- | ----- | ---------------- |
| `GET`    | `/api/v1/kah-groups`      | kah   | `listKahGroups`  |
| `GET`    | `/api/v1/kah-groups/{id}` | kah   | `getKahGroup`    |
| `POST`   | `/api/v1/kah-groups`      | admin | `createKahGroup` |
| `PUT`    | `/api/v1/kah-groups/{id}` | admin | `updateKahGroup` |
| `DELETE` | `/api/v1/kah-groups/{id}` | admin | `deleteKahGroup` |

The read guard is `kah` because `/kah-status` is gated to KAH members and admins,
and every member sees every group.

---

## 6. Driving it

### 6.1 Sign in

NextAuth v4 credentials, three steps, no token to mint:

```mermaid
sequenceDiagram
    participant C as Client
    participant A as NextAuth

    C->>A: GET /api/auth/csrf
    A-->>C: {csrfToken} + Set-Cookie next-auth.csrf-token
    C->>A: POST /api/auth/callback/credentials<br/>csrfToken, mode, phone, secret
    A-->>C: 302 + Set-Cookie next-auth.session-token
    C->>A: GET /api/v1/users<br/>Cookie: session-token; x-cloudy2-api: 1
```

`mode` is `"staff"` or `"admin"`. Staff sends `input` as `[phone][keyword]`;
admin sends `phone` + the shared PIN, or a blank `phone` + the break-glass root
secret, which needs no roster row and so survives a wiped database.

### 6.2 curl

```bash
BASE=http://localhost:3000
JAR=/tmp/cloudy2-cookies

curl -s -c "$JAR" "$BASE/api/auth/csrf" | jq -r .csrfToken > /tmp/csrf

curl -s -b "$JAR" -c "$JAR" -X POST "$BASE/api/auth/callback/credentials" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "csrfToken=$(cat /tmp/csrf)" \
  --data-urlencode "callbackUrl=$BASE/dashboard" \
  --data-urlencode "mode=admin" \
  --data-urlencode "phone=$API_ADMIN_PHONE" \
  --data-urlencode "secret=$API_ADMIN_PIN" \
  -o /dev/null

curl -s -b "$JAR" -X POST "$BASE/api/v1/event-type-groups" \
  -H 'Content-Type: application/json' \
  -H 'x-cloudy2-api: 1' \
  -d '{"name":"Load test group"}'
```

### 6.3 PowerShell

```powershell
$Base  = "http://localhost:3000"
$Login = Invoke-WebRequest -SessionVariable S "$Base/api/auth/csrf"
$Token = ($Login.Content | ConvertFrom-Json).csrfToken

Invoke-WebRequest -WebSession $S -Method Post "$Base/api/auth/callback/credentials" -Body @{
  csrfToken   = $Token
  callbackUrl = "$Base/dashboard"
  mode        = "admin"
  phone       = $env:API_ADMIN_PHONE
  secret      = $env:API_ADMIN_PIN
} | Out-Null

Invoke-RestMethod -WebSession $S -Method Post "$Base/api/v1/event-types" -Headers @{
  "x-cloudy2-api" = "1"
} -Body (@{
  name             = "Load test type"
  shortname        = "LOAD"
  timeOptions      = @("range", "full")
  allowedLocations = @("in", "out")
  showRemarks      = $true
  showInvitees     = $false
  showLocation     = $true
} | ConvertTo-Json)
```

---

## 7. How the promise is kept

### 7.1 The parity test

[`src/lib/api/capabilities.test.ts`](../src/lib/api/capabilities.test.ts) walks
the filesystem with the TypeScript compiler API and asserts the two directions of
the promise as facts about files, not about intentions:

```mermaid
flowchart TD
    subgraph EXPORTS["Every exported binding of a use-server module"]
        S["the export"]
        S --> E["referenced by the registry<br/>→ exposed ✔"]
        S --> D["DEFERRED_ACTION<br/>→ reason ends with a full stop ✔"]
        S --> X["EXCLUDED_ACTION<br/>→ reason given ✔"]
        S --> N["NOT_AN_ACTION<br/>→ a type, a constant ✔"]
        S --> U["unaccounted<br/>→ TEST FAILS ✘"]
    end
    subgraph ROUTES["Every handle call under src/app/api/v1"]
        R["route file"] --> K["its capability id is in the registry ✔"]
        R --> V["its exported verb matches the registry ✔"]
        R2["an orphan route file<br/>→ TEST FAILS ✘"]
    end
```

It also pins the registry's own shape (unique ids, unique method+path,
`<resource>.<verb>`, `/api/v1/` prefix, path params only ever `{id}` or
`{eventId}`), checks that every `uiRoute` names a `page.tsx` that exists, and
asserts the gate's truth table.

The staleness check uses **every exported binding**, not just callables:
`listEventTypes` is `export const … = cache(() => …)`, and asking "does this name
still exist" is the right question there — asking "is it callable" produced a
false alarm the first time it was tried.

Callable-*shaped* exports are not the whole story, though. A `"use server"` module
may well export `const doThing = audited(async () => …)`: that is a call
expression, not a function literal, and it is exactly as callable from a client as
a declared action is. A second walk therefore collects every exported `const`
whose value could be a function at runtime — a call, a property access, an alias —
and requires it to carry a decision too. Nothing is written that way today, which
is the point: the alternative is a parity check that quietly stops seeing a whole
syntactic shape and still reports green.

The three decision lists live in
[`src/lib/api/action-decisions.ts`](../src/lib/api/action-decisions.ts), split
from the registry so that `capabilities.ts` stays the list of what the surface
offers. Both files are data only — no imports, no functions — which is what lets
one compiler-API walk read the registry, the decisions and the action modules
alike.

### 7.2 The HTTP suite

`pnpm test:api` runs [`tests/api/`](../tests/api/) against `API_BASE_URL`
(default `http://localhost:3000`). It is **not** in `pnpm test` and not in CI:
`vitest.config.mts` collects unit tests under `src` only, so CI stays hermetic.
A suite that needs a signed-in admin against a seeded database is a tool, not a
gate, and making it a gate teaches the team to ignore a red build.

- `contract.test.ts` — the behaviours every endpoint shares: the gate, the guard,
  the CSRF header, the verb, the boundary, the envelope, `no-store`.
- `eventTypes.test.ts` — a full round-trip on the one resource that is pure
  Postgres, so a failed run orphans nothing in Google.

It skips itself with a distinct message for "no app", "surface gated off" and
"no credentials", because a skipped test that explains nothing is how a suite
stops being trusted.

---

## 8. Known gaps

Each of these is a place where **the API is not wider than the UI**, which is the
direction that matters. They are recorded so nobody "fixes" one by inventing an
endpoint.

| Gap                          | Why it stays that way                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| No `DELETE /users/{id}`      | The user row menu has no delete. A roster row is disabled, not removed.                      |
| No event-type reorder        | The UI drags **groups**; a type's order inside a group is not a thing an admin can set.       |
| No admin-secret endpoints    | `ADMIN_PIN` / `ADMIN_INITIAL_PASSWORD` are env-managed and reconciled from env on every login. |
| Webhooks cannot be suppressed | Every successful write dispatches, from the action. A test that silences them is testing a system the UI does not have. |
| No `GET /departments/{id}/access` | The only read of access writes (Google ACL reconciliation). Use `POST …/access/sync`.    |

Three related facts:

- **`GET /api/v1/events` is not grant-scoped, and `guard: session` does not mean
  "their events".** It means signed in. `listCalendars()` takes no user and
  `readCalendarRange` authorizes nothing — it reads the calendar ids it is handed —
  because the dashboard's own filter already offers every calendar to every
  signed-in user and `user_calendar_access` deliberately does not gate it (see
  [roster-sharing.md](roster-sharing.md) §1.5: "Membership/grants never gate the
  dashboard filters"). The endpoint is therefore **parity, not an escalation**: it
  cannot show a caller a calendar the interface does not already offer them.
  Cross-department visibility is a product decision, and changing it changes the
  dashboard in the same commit — not this surface on its own.
- `createDepartment` provisions the Google calendar **before** the database
  transaction, so a failed create can orphan a real calendar. This is pre-existing
  UI behaviour, reported and deliberately not fixed here; it is recorded as a
  `note` on `departments.create` in the registry so a test author meets it there.
- `cachedConfig` has a 60-second TTL for users, departments and event types, so
  read-after-write is not immediate. The dev preview is a single instance, which
  is what makes that observable at all.

---

## 9. Adding an endpoint

1. **Start at the UI.** Name the screen and the control. If there is none, stop —
   that is the promise, not an obstacle.
2. Add a `Capability` to
   [`src/lib/api/capabilities.ts`](../src/lib/api/capabilities.ts): id, method,
   path, guard, `uiRoute`, and `action` as `module#export`.
3. Add the spec to
   [`src/lib/api/inputs.ts`](../src/lib/api/inputs.ts) if it takes a body or a
   query. Mirror what the form **actually submits** — including `""` where a
   cleared select submits `""` — and default nothing the action owns.
4. Add the handler to the module in
   [`src/lib/api/handlers/`](../src/lib/api/handlers/) and register it in
   [`handlers/index.ts`](../src/lib/api/handlers/index.ts). Call the action. Do
   not re-check a rule the action already checks.
5. Add the route file: `export const dynamic = "force-dynamic"`, `runtime =
   "nodejs"`, one exported function per verb, each a one-line `handle(...)` call.
6. Run `pnpm test`. The parity test fails if the action reference is stale, the
   route is orphaned, or the `uiRoute` page does not exist.

Adding an **action** instead of an endpoint is the mirror image, and it is the
case the surface does not control: the test fails until the new export appears in
`CAPABILITIES` or in
[`action-decisions.ts`](../src/lib/api/action-decisions.ts) as deferred, excluded,
or not-an-action. That is the whole mechanism — the decision is not optional, and
nothing about it relies on remembering to make it.

`notFound()` **throws** — keep it outside any `try`, or the catch turns a 404
into a 500.
