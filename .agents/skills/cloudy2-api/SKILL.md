---
name: cloudy2-api
description: Drives this app over HTTP through /api/v1, the UI/API parity surface. Use when testing a user or admin capability end to end, signing in as staff/admin/break-glass, calling the API from curl or PowerShell, running pnpm test:api, writing a test under tests/api, adding or changing an endpoint under src/app/api/v1, or when the base URL, admin credentials, or staff login keyword are unknown.
---

# 1. Cloudy2 API — `/api/v1`

## Table of contents

- [1.1 When to reach for this surface](#11-when-to-reach-for-this-surface)
- [1.2 What this skill deliberately does not carry](#12-what-this-skill-deliberately-does-not-carry)
- [2. Before the first call](#2-before-the-first-call)
- [3. Getting credentials and picking a target](#3-getting-credentials-and-picking-a-target)
- [4. Signing in](#4-signing-in)
- [5. Reading a response](#5-reading-a-response)
- [6. Running the HTTP suite](#6-running-the-http-suite)
- [7. Writing a new HTTP test](#7-writing-a-new-http-test)
  - [Driving at scale](#driving-at-scale)
- [8. Adding or changing an endpoint](#8-adding-or-changing-an-endpoint)
- [9. Known gaps — do not "fix" these](#9-known-gaps--do-not-fix-these)
- [10. Where the truth lives](#10-where-the-truth-lives)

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
to keep true, which is exactly the drift the surface exists to prevent. §10 says where to
read the real one.

## 2. Before the first call

- **The gate.** `ENABLE_TEST_API=1` in `.env.local` (or on the dev preview). Without
  it every `/api/v1/**` route answers **404** — the same answer production gives,
  deliberately indistinguishable from a path that never existed. A 404 on a route you
  are sure is registered means the gate, not the route.
- **Prove the gate, don't assume it.** One unauthenticated
  `GET /api/v1/event-type-groups` answers **401 when the gate is on** (you are simply
  not signed in) and **404 when it is off**. On a deployed preview that is the only way
  to confirm a deploy-time `ENABLE_TEST_API=1` actually landed, rather than that you set
  it in the right place and redeployed.
- **Production cannot be switched on.** The gate is that variable **and** the absence
  of `K_SERVICE`, which Cloud Run sets. Never `NODE_ENV`: Vercel builds the dev preview
  as a *production* build, so `NODE_ENV` is `"production"` there too.
- **Serve it.** `pnpm dev`, unless you are pointed at a deployed preview.
- **There are no API tokens.** A caller signs in through NextAuth exactly as a browser
  does and sends the session cookie. The API has no privilege path the UI lacks.

## 3. Getting credentials and picking a target

When the shell is empty, the answer is not "guess", and it is not "skip". Work down
three tiers and stop at the first one that covers what you need.

| What you need | Where it actually lives | Do this |
| --- | --- | --- |
| `API_BASE_URL`, `API_ADMIN_PHONE`, `API_ADMIN_PIN`, `API_ROOT_SECRET` | Already in the shell | **Use it** — then say out loud which target you are about to hit. |
| `ADMIN_PIN`, `ADMIN_INITIAL_PASSWORD` | `.env.local`. These are what `API_ADMIN_PIN` and `API_ROOT_SECRET` must **equal**. | **Ask permission before reading them**, naming the variables. Never echo the values. |
| The admin's **phone**, the **staff keyword**, any non-localhost target | **No env file holds them.** A roster row, the `settings` row, and a decision that belongs to the user. | **Ask.** |

Four rules govern the asking:

- **Ask once, in one batched question.** A drip of one-question-per-turn over six turns
  is worse for the user than one question with four blanks.
- **Never ask the user to paste a secret into the chat.** If a file holds it, ask to
  read the file instead. Same posture as `src/lib/auth.ts:172-173`, which records the
  derived phone and never the raw input, because the raw input could be a secret.
- **Confirm the target before the first write.** `API_BASE_URL` defaults to
  `http://localhost:3000`, so it is never literally missing — but *which* app you are
  about to write to is a decision with consequences. The Vercel preview shares the dev
  Neon database and the dev Google account: writes there are visible to everyone, each
  department provisions a real Google calendar, and most of it cannot be undone (§9).
- **A skip is not a pass.** See §6.

The trap worth naming: the shell vars and the env vars are **different names for the
same two secrets**. `API_ADMIN_PIN` is `ADMIN_PIN`; `API_ROOT_SECRET` is
`ADMIN_INITIAL_PASSWORD`. Nothing in the repo says so, and the mismatch reads like two
unrelated credential systems.

## 4. Signing in

NextAuth v4 credentials, three steps, nothing to mint:

1. `GET /api/auth/csrf` → `csrfToken` + the csrf cookie.
2. `POST /api/auth/callback/credentials` (form-encoded, `redirect: manual`) with
   `csrfToken`, `callbackUrl`, `json: "true"`, `mode`, and whichever fields that `mode`
   reads → `next-auth.session-token`.
3. Send that cookie on every `/api/v1` call.

`mode` picks which fields `authorize` reads, and the two shapes are **not**
interchangeable (`src/lib/auth.ts:36-39` declares all four):

| `mode` | Fields | Meaning |
| --- | --- | --- |
| `staff` | **`input`** = `[phone][keyword]` | A roster user, `role='user'` only. Parsed by `parseUserLogin`. |
| `admin` | **`phone`** + **`secret`** | A named admin: their phone and the shared PIN. |
| `admin` | blank **`phone`** + **`secret`** | Break-glass root. No roster row, so it survives a wiped database. |

Staff sends **`input`**, not `secret`. Send `secret` with no `input` and `authorize`
logs `unknown_input` (`src/lib/auth.ts:52-55`) and answers 401 — which reads exactly
like a wrong keyword and will send you checking the keyword. Dev credentials are in
`.env.local`, per §3.

Every **write** also needs `x-cloudy2-api: 1`. A missing header earns **401, not 403** —
the caller has not yet proven who it is.

Full copy-paste recipes: `docs/api-parity.md` §6.2 (curl) and §6.3 (PowerShell).

## 5. Reading a response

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
| `METHOD_NOT_ALLOWED` | 405 | Real path, wrong verb — but read the note below before asserting `Allow` |
| `CONFLICT` | 409 | The write collides with existing state |
| `DEPENDENCY` | 502 | Google or SMTP refused, **on the paths that name it** |
| `VALIDATION` | 422 | A well-formed request the app itself refused |
| `INTERNAL` | 500 | A bug |

Two rows need a sentence, and one of them hides a trap. Getting these wrong writes a
test that proves nothing, or a client that retries the unretryable:

- **400 `MALFORMED`** means the *boundary* refused the request. No action ran and
  **nothing was audited**. A test asserting 400 is testing its own request, not the app.
- **422 `VALIDATION`** means the action ran and refused, for the reason the form would
  give. A test asserting 422 is testing the product.
- **A Google failure on an event write is a 422, not a 502.** `DEPENDENCY` is only
  emitted where an action names it explicitly — the roster/calendar actions in
  `src/lib/roster/actions.ts` and the event-type migration
  (`src/lib/api/handlers/eventTypes.ts:249`). The event write path catches Google and
  returns a result with **no code** (`src/lib/events/actions.ts:485-486`), which falls
  back to `VALIDATION`. So a dead service account arrives as
  `422 VALIDATION "Google Calendar access denied — check the service account
  credentials"`, indistinguishable by status from "your body is wrong". A caller that
  wants to retry the dependency must match Google's sentences specifically — and only
  those, never a real validation failure.

**The 405 is not always the app's 405.** The envelope and the `Allow` header come from
`run()` (`src/lib/api/run.ts:79-88`, `:202`), which is reached only when the route file
**exports the verb you sent**. Send a verb no route file exports and Next answers first:
`405`, empty body, **no `Allow` header** — verified with
`curl -i -X PATCH /api/v1/event-types`. So: assert the status, not the header, unless
you have read the route file and know it exports the verb you are refusing.

Guards a capability can declare: `session`, `admin`, `kah` (KAH members and admins, the
`/kah-status` rule). The four refusals raised before any action are `missing-header` 401,
`no-session` 401, `not-admin` 403, `not-kah` 403.

## 6. Running the HTTP suite

```bash
pnpm test:api
```

Runs `tests/api/**` under `vitest.api.config.ts` — files **sequential** (they share one
dev preview and their writes are not independent), 30 s test and hook timeouts. It is
**not** part of `pnpm test` and **not** in CI: a suite needing a signed-in admin against
a seeded database is a tool, not a gate, and making it a gate teaches the team to ignore
a red build.

Credentials come from the **shell**, never from `.env.local` — see §3 for what to do
when the shell is empty.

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

**A skip is not a pass.** Twenty-two tests reporting as skipped is not a green run, and
the summary line looks close enough to one to be waved through. If you are the one
driving, resolve it or ask for what is missing (§3) — never report it as a result.

- `contract.test.ts` — the behaviours every endpoint shares: gate, guard, CSRF header,
  verb, boundary, envelope, `no-store`.
- `eventTypes.test.ts` — a full round-trip on the one resource that is pure Postgres.

## 7. Writing a new HTTP test

Use `tests/api/helpers.ts`. Never hand-roll `fetch` or the login dance — a test that
mints its own JWT is testing its own secret instead of the app's guard.

| Helper | For |
| --- | --- |
| `login()` | A named admin session. |
| `loginStaff(phone, keyword)` | A roster user's own session, cached per phone. |
| `call(method, path, opts)` / `expectOk(...)` | One request; the second asserts `ok`. |
| `appIsUp()` / `explainSkip(reason)` | The three-way skip decision in §6. |
| `RUN` / `uniquePhone()` | Names and phones that cannot collide on a rerun. |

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
- **`cachedConfig` is cached per serverless instance, not globally.** Users, calendars,
  event types and groups ride a 60-second TTL, and invalidating it clears **only the
  instance that served the write** (`src/lib/configCache.ts:56-65`); other instances
  converge when their TTL expires. On a deployed preview that makes read-after-write
  staleness *nondeterministic per request*, and the events cache behaves the same way.
  So **wait the window out — never re-issue the create.** A department create that
  appears to have failed has already provisioned a real Google calendar, and re-issuing
  mints a second one.
- **`GET /api/v1/events` reads a window of 1 to 31 days**
  (`src/lib/api/eventTarget.ts:34,104`); wider is a 422, which is very easy to misread as
  "that calendar is empty". The limit itself lives in the registry's `note` column for
  `events.list` — read it there rather than trusting this line in a year.

### Driving at scale

For anything larger than a round-trip — a dataset, a soak, a migration rehearsal — the
worked example is `scripts/demo-data/` (`pnpm demo:seed`), which encodes the three
things that only show up past the first hundred writes:

- **The organizer of an event is always the acting session user.** There is no
  on-behalf, so creating events *as* other users means signing in as them —
  `loginStaff(phone, keyword)`, one session per person, reused.
- **Keep an inventory as you go.** Most of this surface cannot be undone (§9), so the
  record of what you wrote is also the only thing that lets a rerun skip it.
- **Retry Google's sentences, nothing else.** Roughly one Google write in six 403s at
  two concurrent streams and clears on a single retry; a real validation failure must
  still fail on the first attempt, loudly, or the run quietly writes garbage.

To change rows a previous run wrote, `pnpm demo:relabel` is the worked example of
renaming **in place** — nothing here can delete, so an update is the only correction
available. Three things about these endpoints are worth knowing before you write one:

- **There is no partial update.** `PUT` is the settings form's save: a field you omit is
  a field you clear. Read the row first and echo it back — for an event copy that is not
  optional, because a self-registered participant lives in the same `inviteeUserIds` list
  the wizard edits, so replaying your original payload unregisters them.
- **A rename is not one write.** Event types are referenced *by name* in every copy's
  notes block, so a rename needs the migration run afterwards (`POST /event-type-migrations`,
  chunked by cursor, then `finalize`) — and it must not start until the 60 s
  `cachedConfig` window has expired, or a chunk served by a warm instance resolves the
  **old** name and writes it back.
- **Journal by row id, not by name.** An id survives the rename, so `--resume` skips work
  it has done; keyed by name it would try to rename the renamed. The journal is also the
  only record of what each row used to be called.

## 8. Adding or changing an endpoint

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

## 9. Known gaps — do not "fix" these

Each is a place where the API is **not wider** than the UI, which is the direction that
matters. They are recorded so nobody invents an endpoint for one.

| Gap | Why it stays |
| --- | --- |
| No `DELETE /users/{id}` | The user row menu has no delete. A roster row is disabled, not removed. |
| No event-type reorder | The UI drags **groups**; a type's order inside a group is not a thing an admin can set. |
| No admin-secret endpoints | `ADMIN_PIN` / `ADMIN_INITIAL_PASSWORD` are env-managed and reconciled from env on every login. |
| Webhooks cannot be suppressed | Every successful write dispatches, from the action. |
| No `GET /departments/{id}/access` | The only read of access writes Google ACL reconciliation. Use `POST …/access/sync`. |
| `Allow` is not always sent on a 405 | The app's envelope only fires for a verb its route file exports; anything else is Next's bare 405. Fix the assertion, not the client expectation. |

Two facts a test author meets:

- **`guard: session` on `GET /api/v1/events` means *signed in*, not *their events*.**
  `listCalendars()` takes no user and `readCalendarRange` authorizes nothing, because the
  dashboard's own filter already offers every calendar to every signed-in user and
  `user_calendar_access` deliberately does not gate it. That is parity, not an escalation.
- **`createDepartment` provisions the Google calendar before the database transaction**,
  so a failed create can orphan a real calendar. Pre-existing UI behaviour, reported and
  deliberately not fixed; recorded as a `note` on `departments.create` in the registry.

## 10. Where the truth lives

- `src/lib/api/capabilities.ts` — the whole surface as data. Read it directly for the
  authoritative list of 44 capabilities; it is data-only precisely so you can.
- `docs/api-parity.md` §5 — the same list as tables, per resource.
- `src/lib/api/action-decisions.ts` — what is deliberately *not* exposed, and why.
- `tests/api/` — worked examples of everything above.
- `scripts/demo-data/` — the surface driven at scale, with the manifest that makes it
  resumable.

When these disagree, the registry wins and the prose is the bug — fix the prose.
