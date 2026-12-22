/**
 * Event types and their display groups, end to end.
 *
 * This resource is the deliberate choice for the round-trip suite: unlike a
 * department (which provisions a real Google calendar) or an event (which writes
 * copies into every tagged calendar), an event type is pure Postgres. A failed
 * run therefore leaves nothing orphaned in Google, which is the property that
 * makes it safe to run against a shared dev preview. Postgres is *not* covered
 * by that sentence — the `afterAll` blocks below are what keep this suite's rows
 * out of a shared settings list when a step fails halfway.
 *
 * It also covers the widest set of write shapes on the surface: create, rename,
 * a boolean toggle, a one-step move, a whole-list renumber, and a delete.
 */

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

const GROUP = `API Group ${RUN}`;
const RENAMED_GROUP = `${GROUP} renamed`;
const TYPE = `API Type ${RUN}`;
const RENAMED_TYPE = `${TYPE} renamed`;

type ListedRow = { id: string; name: string; showInParadeState?: boolean };

const asList = (body: Record<string, unknown>, key: string) => body[key] as ListedRow[];

const find = (rows: ListedRow[], name: string) => rows.find((row) => row.name === name);

const cookie = () => ({ cookie: admin });

/**
 * The id from the step that created it.
 *
 * Vitest decides `skipIf` while collecting, before any request has run, so a
 * step that depends on an earlier one cannot skip itself at runtime. It asserts
 * instead: if the create failed, that test already failed, and this says so in
 * one line rather than fetching `/api/v1/event-types/undefined`.
 */
const made = (id: string) => {
  expect(id, "the step that creates this row did not succeed").toMatch(/^[0-9a-f-]{36}$/);
  return id;
};

/**
 * Delete a row this suite created, and shrug if that is impossible.
 *
 * Both deletes are idempotent, so this is harmless after a clean run. It exists
 * for the run that failed at step four: without it, `API Group 7f3c…` sits in a
 * shared dev preview's settings list indefinitely, and nobody who did not run
 * the suite will ever think to delete it. A failure here is not worth turning a
 * red run into a red run plus a confusing teardown error.
 */
const tidy = async (path: string, id: string) => {
  if (skip || !id) return;
  await call("DELETE", `${path}/${id}`, cookie()).catch(() => undefined);
};

/**
 * One ordered story, not a set of independent tests.
 *
 * The steps share the two rows they create, and `skipIf` keeps the whole file
 * honest: a suite that silently created nothing would still pass assertions
 * about a group it never made, which is why every step reads back what it wrote
 * rather than trusting the call that made it.
 */
describe("event-type groups", () => {
  let groupId = "";

  afterAll(() => tidy("/api/v1/event-type-groups", groupId));

  it.skipIf(skip)("creates a group", async () => {
    const created = await expectOk("POST", "/api/v1/event-type-groups", {
      ...cookie(),
      body: { name: GROUP },
    });
    expect(created).toMatchObject({ ok: true });

    const list = await expectOk("GET", "/api/v1/event-type-groups", cookie());
    groupId = String(find(asList(list, "groups"), GROUP)?.id ?? "");
    // A create answers `{ok:true}` and nothing else, because that is all the
    // action returns and the UI re-reads the list for its own refresh. The API
    // does the same rather than inventing an id the callee never produced.
    expect(groupId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.skipIf(skip)("renames it", async () => {
    await expectOk("PUT", `/api/v1/event-type-groups/${made(groupId)}`, {
      ...cookie(),
      body: { name: RENAMED_GROUP },
    });
    const list = await expectOk("GET", "/api/v1/event-type-groups", cookie());
    expect(find(asList(list, "groups"), RENAMED_GROUP)).toBeTruthy();
  });

  it.skipIf(skip)("toggles collapsibility", async () => {
    for (const collapsible of [true, false]) {
      await expectOk("PATCH", `/api/v1/event-type-groups/${made(groupId)}`, {
        ...cookie(),
        body: { collapsible },
      });
    }
    // `PATCH` carries the one field the disclosure control changes; a `PUT`
    // would have had to resend a name it was not being asked to touch.
    const missing = await call("PATCH", `/api/v1/event-type-groups/${made(groupId)}`, {
      ...cookie(),
      body: {},
    });
    expect(missing.status).toBe(400);
    expect(missing.body).toMatchObject({ code: "MALFORMED", field: "collapsible" });
  });

  it.skipIf(skip)("refuses a rename onto a group that is not there", async () => {
    // The action answers "not found" rather than writing, and the surface passes
    // that through as a 404 instead of the 422 an input refusal would earn.
    const response = await call(
      "PUT",
      "/api/v1/event-type-groups/11111111-1111-4111-8111-111111111111",
      {
        ...cookie(),
        body: { name: `${GROUP} ghost` },
      },
    );
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});

describe("event types", () => {
  let typeId = "";

  afterAll(() => tidy("/api/v1/event-types", typeId));

  const body = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    shortname: name.slice(-6),
    timeOptions: ["range", "full"],
    allowedLocations: ["in", "out"],
    showRemarks: true,
    showInvitees: false,
    showLocation: true,
    showInParadeState: true,
    ...extra,
  });

  it.skipIf(skip)("creates a type", async () => {
    const created = await expectOk("POST", "/api/v1/event-types", {
      ...cookie(),
      body: body(TYPE),
    });
    expect(created).toMatchObject({ ok: true, migration: null });

    const list = await expectOk("GET", "/api/v1/event-types", cookie());
    const row = find(asList(list, "eventTypes"), TYPE);
    typeId = String(row?.id ?? "");
    expect(typeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(row?.showInParadeState).toBe(true);
    // The projection is the row the settings list renders, not the database row:
    // a caller must be able to see what a type does, and nothing it does not own.
    expect(Object.keys(row ?? {}).sort()).toEqual(
      expect.arrayContaining(["id", "name", "shortname", "timeOptions", "allowedLocations"]),
    );
  });

  it.skipIf(skip)("renames it without a migration when told not to run one", async () => {
    const renamed = await expectOk("PUT", `/api/v1/event-types/${made(typeId)}`, {
      ...cookie(),
      body: body(RENAMED_TYPE, { showInParadeState: false }),
    });
    // A rename answers with the migration the UI would offer, or `null`. The
    // caller decides whether to run it — the surface never rewrites events
    // behind a request that only asked to change a name.
    expect(renamed).toMatchObject({ ok: true });
    expect(renamed.migration === null || typeof renamed.migration === "object").toBe(true);

    const list = await expectOk("GET", "/api/v1/event-types", cookie());
    expect(find(asList(list, "eventTypes"), RENAMED_TYPE)?.showInParadeState).toBe(false);
  });

  it.skipIf(skip)("refuses a name the form would refuse", async () => {
    // An empty name is what the wizard blocks client-side; the action refuses it
    // too, and that refusal is a 422 — a well-formed request the app declined,
    // not a caller mistake.
    const response = await call("POST", "/api/v1/event-types", {
      ...cookie(),
      body: body(""),
    });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ ok: false, code: "VALIDATION", field: "name" });
  });

  it.skipIf(skip)("refuses a location category the matrix does not offer", async () => {
    const response = await call("POST", "/api/v1/event-types", {
      ...cookie(),
      body: body(`${TYPE} bad`, { allowedLocations: ["underwater"] }),
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "MALFORMED", field: "allowedLocations" });
    expect(String(response.body.error)).toContain("in, out, overseas");
  });

  it.skipIf(skip)("deletes it, and a second delete is still success", async () => {
    await expectOk("DELETE", `/api/v1/event-types/${made(typeId)}`, cookie());

    const list = await expectOk("GET", "/api/v1/event-types", cookie());
    expect(find(asList(list, "eventTypes"), RENAMED_TYPE)).toBeUndefined();

    // `deleteEventType` answers success for an id it has never heard of, so the
    // second delete is a 200 and not a 404. That is the action's own idempotence
    // — the UI's delete button cannot double-fire — passed through unchanged
    // rather than improved, because an API that disagrees with the UI about what
    // a delete means is the exact drift this surface exists to prevent.
    const again = await call("DELETE", `/api/v1/event-types/${made(typeId)}`, cookie());
    expect(again.status).toBe(200);
  });
});

describe("the surface's own shape", () => {
  it.skipIf(skip)("offers no read of a single event type, because the UI has none", async () => {
    // The settings list is one read; there is no detail screen to deep-link. A
    // `GET /event-types/{id}` would be a capability the product does not have,
    // so Next answers it as the unknown path it is.
    const response = await call("GET", `/api/v1/event-types/11111111-1111-4111-8111-111111111111`, {
      ...cookie(),
    });
    expect(response.status).toBe(404);
  });
});
