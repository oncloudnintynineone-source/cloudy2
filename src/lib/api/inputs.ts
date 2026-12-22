/**
 * The `/api/v1` request boundary: one allowlist per endpoint, checked before any
 * domain code runs.
 *
 * Why an allowlist and not a denylist: the actions take whole form objects, and
 * a body key the action happens to read would silently become a supported
 * field. So an unknown key is a **400 naming the key** — the caller learns the
 * field does not exist instead of watching it be ignored. Required-ness mirrors
 * what the UI form actually submits, which is what keeps a `PUT` from flipping
 * a `!== false` default or quietly ungrouping an event type.
 *
 * This layer is *syntactic*: shape, type, enum membership, an id's format. It
 * never re-implements a business rule — uniqueness, permissions, chronology and
 * Google's opinions all stay in the action, so the API cannot pass or fail a
 * rule the UI does not also apply.
 */

import { isUuid } from "@/lib/uuid";
import { isValidEmail } from "@/lib/roster/shares";

/** A rule's verdict on one value. */
export type Parse<T> = { ok: true; value: T } | { ok: false; message: string };

/** A single value rule. */
export interface Rule<T> {
  /** Short name for the message a failure produces. */
  readonly typeName: string;
  parse(value: unknown): Parse<T>;
}

/**
 * One accepted body field.
 *
 * `required` is typed as the literal `true` so `satisfies` keeps it and
 * {@link InputOf} can tell required from optional without a second declaration.
 */
export interface FieldSpec<T = unknown> {
  readonly rule: Rule<T>;
  readonly required?: true;
  /**
   * Value to substitute when the key is absent. Reserved for a value derived
   * from the request itself; where the action owns the default, leave the key
   * absent so that default still applies.
   */
  readonly absent?: T;
}

/**
 * A spec as the runtime sees it: keys to field rules.
 *
 * A *declared* spec types each field's value, because {@link InputOf} reads the
 * literal back out. A *map* of specs cannot name one value type, and `unknown`
 * is the right erasure: `Rule<T>` only ever returns `T`, so `Rule<string>` is
 * assignable to `Rule<unknown>` and every spec still satisfies this — while a
 * handler that wants a typed body casts once, at the edge it already stands at.
 */
export type InputSpec = Record<string, FieldSpec>;

/** The value type a field spec contributes. */
type FieldValue<F> = F extends FieldSpec<infer T> ? T : never;

/** Keys a spec requires. */
type RequiredKeys<S> = { [K in keyof S]: S[K] extends { required: true } ? K : never }[keyof S];

/** The typed shape a spec produces: required keys present, the rest optional. */
export type InputOf<S> = {
  [K in keyof S as K extends RequiredKeys<S> ? K : never]: FieldValue<S[K]>;
} & {
  [K in keyof S as K extends RequiredKeys<S> ? never : K]?: FieldValue<S[K]>;
};

function pass<T>(value: T): Parse<T> {
  return { ok: true, value };
}

function reject(message: string): Parse<never> {
  return { ok: false, message };
}

function rule<T>(typeName: string, parse: (value: unknown) => Parse<T>): Rule<T> {
  return { typeName, parse };
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export interface StringOptions {
  readonly maxLength?: number;
  readonly nonEmpty?: boolean;
  /** Trim before checking length; the value handed on is trimmed. */
  readonly trim?: boolean;
}

export function str(options: StringOptions = {}): Rule<string> {
  return rule("string", (value) => {
    if (typeof value !== "string") {
      return reject("must be a string");
    }
    const out = options.trim ? value.trim() : value;
    if (options.nonEmpty && out === "") {
      return reject("must not be empty");
    }
    if (options.maxLength !== undefined && out.length > options.maxLength) {
      return reject(`must be ${options.maxLength} characters or fewer`);
    }
    return pass(out);
  });
}

export const bool: Rule<boolean> = rule("boolean", (value) =>
  typeof value === "boolean" ? pass(value) : reject("must be true or false"),
);

export interface IntOptions {
  readonly min?: number;
  readonly max?: number;
}

export function int(options: IntOptions = {}): Rule<number> {
  return rule("integer", (value) => {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      return reject("must be a whole number");
    }
    if (options.min !== undefined && value < options.min) {
      return reject(`must be at least ${options.min}`);
    }
    if (options.max !== undefined && value > options.max) {
      return reject(`must be at most ${options.max}`);
    }
    return pass(value);
  });
}

/**
 * The id format every addressed row uses. Rejecting a malformed one at the
 * boundary turns a typo into a 400 instead of a database round-trip — and keeps
 * a path segment from reaching a query as something that is not an id.
 */
export const uuid: Rule<string> = rule("uuid", (value) =>
  typeof value === "string" && isUuid(value) ? pass(value) : reject("must be a valid id"),
);

/**
 * A closed set. Declared over a `readonly` tuple so an `as const` argument
 * keeps its literal members and the rule's output type is the union, not
 * `string`.
 */
export function oneOf<T extends readonly string[]>(values: T): Rule<T[number]> {
  const allowed = new Set<string>(values);
  return rule(values.join(" | "), (value) =>
    typeof value === "string" && allowed.has(value)
      ? pass(value as T[number])
      : reject(`must be one of: ${values.join(", ")}`),
  );
}

export function array<T>(item: Rule<T>, options: { readonly minItems?: number } = {}): Rule<T[]> {
  return rule(`${item.typeName}[]`, (value) => {
    if (!Array.isArray(value)) {
      return reject("must be an array");
    }
    const out: T[] = [];
    for (let index = 0; index < value.length; index += 1) {
      const parsed = item.parse(value[index]);
      if (!parsed.ok) {
        return reject(`item ${index} ${parsed.message}`);
      }
      out.push(parsed.value);
    }
    if (options.minItems !== undefined && out.length < options.minItems) {
      return reject(`must have at least ${options.minItems} entries`);
    }
    return pass(out);
  });
}

/** `null` is a first-class value: it means "clear it", which is not the same as omitting the key. */
export function nullable<T>(inner: Rule<T>): Rule<T | null> {
  return rule(`${inner.typeName} | null`, (value) =>
    value === null ? pass(null) : inner.parse(value),
  );
}

/**
 * Like {@link nullable}, but also accepts `""` and reports it as `null`.
 *
 * The forms clear a select by submitting an empty string and the action turns it
 * back into `null` (`input.parentId || null`). Refusing that spelling would make
 * the API stricter than the UI for no benefit, and accepting it adds no
 * capability — it is the same value, differently spelled.
 */
export function blankToNull<T>(inner: Rule<T>): Rule<T | null> {
  return rule(`${inner.typeName} | null | ""`, (value) =>
    value === "" ? pass(null) : nullable(inner).parse(value),
  );
}

/** A nested object with its own allowlist. An unknown inner key is refused like an unknown outer one. */
export function object<S extends InputSpec>(spec: S): Rule<InputOf<S>> {
  const fields: InputSpec = spec;
  return rule("object", (value) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return reject("must be an object");
    }
    const source = value as Record<string, unknown>;
    for (const key of Object.keys(source)) {
      if (!fields[key]) {
        return reject(`does not accept "${key}"`);
      }
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(fields)) {
      const field = fields[key];
      if (!(key in source)) {
        if (field.required) {
          return reject(`requires "${key}"`);
        }
        if (field.absent !== undefined) {
          out[key] = field.absent;
        }
        continue;
      }
      const parsed = field.rule.parse(source[key]);
      if (!parsed.ok) {
        return reject(`"${key}" ${parsed.message}`);
      }
      out[key] = parsed.value;
    }
    return pass(out as InputOf<S>);
  });
}

/** `YYYY-MM-DD`, the app's civil-date format. */
export const dateOnly: Rule<string> = rule("date", (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return reject("must be a date in YYYY-MM-DD");
  }
  if (!realDate(value)) {
    return reject("is not a real date");
  }
  return pass(value);
});

/**
 * The app's naive datetime (`YYYY-MM-DD HH:mm:ss`, the fixed UTC+8 wall clock).
 *
 * A bare date and an ISO `T` separator are both accepted and normalized to the
 * space-separated form the actions expect: both are things a test author
 * naturally writes, and neither changes the instant being described.
 */
export const naiveDateTime: Rule<string> = rule("datetime", (value) => {
  if (typeof value !== "string") {
    return reject("must be a datetime in YYYY-MM-DD HH:mm:ss");
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  if (!match) {
    return reject("must be a datetime in YYYY-MM-DD HH:mm:ss");
  }
  const [, date, hour, minute, second] = match;
  if (!realDate(date)) {
    return reject("is not a real date");
  }
  if (hour === undefined) {
    return pass(`${date} 00:00:00`);
  }
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second ?? "0") > 59) {
    return reject("is not a real time");
  }
  return pass(`${date} ${hour}:${minute}:${second ?? "00"}`);
});

/** A Google account address. Checked here so a typo cannot reach an ACL call. */
export const email: Rule<string> = rule("email", (value) =>
  typeof value === "string" && isValidEmail(value)
    ? pass(value)
    : reject("must be a valid email address"),
);

/**
 * A value this layer deliberately does not look inside, because the callee
 * already validates it (a recurrence rule, a migration cursor). The *key* is
 * still allowlisted — only its contents pass through untouched.
 */
export const opaque: Rule<unknown> = rule("value", (value) => pass(value));

/**
 * An opaque value that must still be a **string**.
 *
 * This is `opaque` for the one place a value arrives through a URL instead of a
 * JSON body, where a rule accepting arbitrary JSON could not be honoured: a path
 * or query segment is always a string. Splitting the two means a path parameter
 * cannot smuggle a non-string into a handler, and `opaque` stays available for
 * the body fields whose callee really does take any JSON.
 */
export const opaqueString: Rule<string> = rule("string", (value) =>
  typeof value === "string" && value.length > 0
    ? pass(value)
    : reject("must be a non-empty string"),
);

function realDate(value: string): boolean {
  const [year, month, day] = value.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth;
}

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

const TIME_OPTIONS = ["range", "full", "half"] as const;
const AMPM = ["AM", "PM", ""] as const;
const LOCATION_CATEGORIES = ["in", "out", "overseas"] as const;
const USER_ROLES = ["admin", "user"] as const;
const USER_STATUSES = ["active", "inactive"] as const;
const MOVE_DIRECTIONS = ["up", "down"] as const;
const MUTATION_SCOPES = ["single", "following", "series"] as const;
const ACCESS_ROLES = ["reader", "writer", "owner"] as const;

/**
 * The enums the boundary accepts, exported so the parity test can assert each
 * still equals the domain union it was copied from. A new `TimeOption` that
 * forgets to appear here fails CI rather than 400-ing at runtime.
 */
export const ENUMS = {
  timeOptions: TIME_OPTIONS,
  ampm: AMPM,
  locationCategories: LOCATION_CATEGORIES,
  userRoles: USER_ROLES,
  userStatuses: USER_STATUSES,
  moveDirections: MOVE_DIRECTIONS,
  mutationScopes: MUTATION_SCOPES,
  accessRoles: ACCESS_ROLES,
} as const;

// ---------------------------------------------------------------------------
// Endpoint specs
// ---------------------------------------------------------------------------

/** The wizard's whole save payload. */
const EVENT_FORM_FIELDS = {
  title: { rule: str({ maxLength: 500, trim: true }), required: true },
  remarks: { rule: str({ maxLength: 4000 }) },
  timeOption: { rule: oneOf(TIME_OPTIONS), required: true },
  startAmPm: { rule: oneOf(AMPM), required: true },
  endAmPm: { rule: oneOf(AMPM), required: true },
  start: { rule: naiveDateTime, required: true },
  end: { rule: naiveDateTime, required: true },
  eventType: { rule: str({ maxLength: 200, trim: true }), required: true },
  inviteeUserIds: { rule: array(uuid), required: true },
  inviteeDepartments: { rule: array(uuid), required: true },
  /**
   * Required, unlike its optional siblings. The wizard always renders the lock
   * toggle, and `updateEvent` takes `ownerOnlyEdits` **from the input** when the
   * editor may change the lock — so treating it as absent on a PUT would
   * silently clear someone's lock, and a registration event must stay locked.
   */
  ownerOnlyEdits: { rule: bool, required: true },
  outOfCamp: { rule: bool, required: true },
  overseas: { rule: bool, required: true },
  pinned: { rule: bool, required: true },
  pinnedDepartments: { rule: array(uuid), required: true },
  location: { rule: str({ maxLength: 500 }), required: true },
  registrationEnabled: { rule: bool },
  registrationCap: { rule: nullable(int({ min: 1, max: 100000 })) },
  recurrence: { rule: nullable(opaque) },
  /**
   * The wizard's **Notify participants** toggle. It is one piece of state in
   * `EventForm` shared by both save paths, so it belongs to the form and not to
   * the edit: leaving it out of create would refuse, with a 400, the one body the
   * create screen can actually send. Absent means the action's own default.
   */
  notify: { rule: bool },
} satisfies InputSpec;

/**
 * `POST /events`.
 *
 * `creatorId` is the **only** server-owned field on the whole surface and is
 * not accepted here. The organizer is fixed to the acting session user at create
 * and to the stored value on edit (`resolveEventAuthor`), so a body that could
 * name one would be a capability the UI does not have.
 */
export const EVENT_CREATE_SPEC = EVENT_FORM_FIELDS;

/** `PUT /events/{eventId}` — the same payload plus where the copy lives. */
export const EVENT_UPDATE_SPEC = {
  ...EVENT_FORM_FIELDS,
  calendarId: { rule: uuid, required: true },
  date: { rule: dateOnly, required: true },
  /** Required by the action when the copy belongs to a repeating series. */
  scope: { rule: oneOf(MUTATION_SCOPES) },
} satisfies InputSpec;

/** The address of one event copy, shared by the read, the delete and the registration toggle. */
export const EVENT_TARGET_SPEC = {
  calendarId: { rule: uuid, required: true },
  date: { rule: dateOnly, required: true },
  scope: { rule: oneOf(MUTATION_SCOPES) },
} satisfies InputSpec;

/** `GET /events`. The window is bounded so one call cannot fan out across every calendar and month. */
export const EVENT_LIST_SPEC = {
  calendarId: { rule: uuid, required: true },
  from: { rule: dateOnly, required: true },
  to: { rule: dateOnly, required: true },
} satisfies InputSpec;

/** `POST|PUT /users`. `access` and `ownDepartmentRole` are the grant list the edit dialog submits. */
export const USER_CREATE_SPEC = {
  name: { rule: str({ maxLength: 200, trim: true }), required: true },
  shortname: { rule: str({ maxLength: 100, trim: true }), required: true },
  phone: { rule: str({ maxLength: 40, trim: true }), required: true },
  // The cleared form fields arrive as `""`, which the action reads as "no
  // value"; `blankToNull` keeps that spelling legal here too.
  email: { rule: blankToNull(str({ maxLength: 320, trim: true })) },
  birthday: { rule: blankToNull(dateOnly) },
  role: { rule: oneOf(USER_ROLES), required: true },
  status: { rule: oneOf(USER_STATUSES), required: true },
  departmentId: { rule: blankToNull(uuid) },
  access: {
    rule: array(
      object({
        calendarId: { rule: uuid, required: true },
        role: { rule: oneOf(ACCESS_ROLES), required: true },
      }),
    ),
  },
  ownDepartmentRole: { rule: blankToNull(oneOf(ACCESS_ROLES)) },
} satisfies InputSpec;

/** `PATCH /users/{id}` — the one narrow write the roster table offers. */
export const USER_STATUS_SPEC = {
  status: { rule: oneOf(USER_STATUSES), required: true },
} satisfies InputSpec;

/** `POST|PUT /departments`. A parent change re-ranks the subtree inside the action. */
export const DEPARTMENT_CREATE_SPEC = {
  name: { rule: str({ maxLength: 200, trim: true }), required: true },
  color: { rule: str({ maxLength: 40 }) },
  parentId: { rule: blankToNull(uuid) },
} satisfies InputSpec;

/** `POST /{resource}/{id}/position` — one step in the list, shared by departments and groups. */
export const MOVE_POSITION_SPEC = {
  direction: { rule: oneOf(MOVE_DIRECTIONS), required: true },
} satisfies InputSpec;

/**
 * A whole-list renumber, shared by departments and event-type groups.
 *
 * `movedId` is required, not optional: the action writes its audit row only for
 * the dragged row, so an omitted one would renumber the list with **zero**
 * audit rows — a write the UI cannot produce, which is what this surface refuses
 * to offer.
 */
export const DEPARTMENT_ORDER_SPEC = {
  orderedIds: { rule: array(uuid), required: true },
  movedId: { rule: uuid, required: true },
} satisfies InputSpec;

/** `PUT /event-type-groups/order` — the same contract on the group list. */
export const EVENT_TYPE_GROUP_ORDER_SPEC = DEPARTMENT_ORDER_SPEC;

export const DEPARTMENT_ACCESS_SPEC = {
  email: { rule: email, required: true },
  role: { rule: oneOf(ACCESS_ROLES), required: true },
} satisfies InputSpec;

export const DEPARTMENT_ACCESS_REVOKE_SPEC = {
  email: { rule: email, required: true },
} satisfies InputSpec;

/** `GET /departments/{id}/access-role` — the user form's own-department row. */
export const DEPARTMENT_ACCESS_ROLE_QUERY_SPEC = {
  email: { rule: email, required: true },
} satisfies InputSpec;

/**
 * `POST|PUT /event-types`.
 *
 * The three `show*` flags are required: the action reads them as `!== false`, so
 * an omitted one would silently switch a wizard step back on. `groupId` is
 * optional but **not** defaulted — omitting it ungroups the type, which is what
 * the form's own clear control does.
 */
export const EVENT_TYPE_CREATE_SPEC = {
  name: { rule: str({ maxLength: 200, trim: true }), required: true },
  shortname: { rule: str({ maxLength: 100, trim: true }), required: true },
  timeOptions: { rule: array(oneOf(TIME_OPTIONS), { minItems: 1 }), required: true },
  allowedLocations: { rule: array(oneOf(LOCATION_CATEGORIES), { minItems: 1 }), required: true },
  showRemarks: { rule: bool, required: true },
  showInvitees: { rule: bool, required: true },
  showLocation: { rule: bool, required: true },
  showInParadeState: { rule: bool, required: true },
  excludeFromClash: { rule: bool },
  color: { rule: str({ maxLength: 40 }) },
  groupId: { rule: blankToNull(uuid) },
} satisfies InputSpec;

export const EVENT_TYPE_GROUP_CREATE_SPEC = {
  name: { rule: str({ maxLength: 120, trim: true }), required: true },
} satisfies InputSpec;

export const EVENT_TYPE_GROUP_COLLAPSIBLE_SPEC = {
  collapsible: { rule: bool, required: true },
} satisfies InputSpec;

/** `POST /event-type-migrations` — one chunk. `cursor` is the previous chunk's cursor, verbatim. */
export const EVENT_TYPE_MIGRATION_RUN_SPEC = {
  fromName: { rule: str({ maxLength: 200, trim: true }), required: true },
  toTypeId: { rule: uuid, required: true },
  fromDate: { rule: dateOnly, required: true },
  toDate: { rule: dateOnly, required: true },
  updateTitles: { rule: bool, required: true },
  cursor: { rule: nullable(opaque) },
} satisfies InputSpec;

/** `POST /event-type-migrations/finalize` — the run's tally, as the modal reports it. */
export const EVENT_TYPE_MIGRATION_FINALIZE_SPEC = {
  fromName: { rule: str({ maxLength: 200, trim: true }), required: true },
  toName: { rule: str({ maxLength: 200, trim: true }), required: true },
  toTypeId: { rule: nullable(uuid) },
  fromDate: { rule: dateOnly, required: true },
  toDate: { rule: dateOnly, required: true },
  updateTitles: { rule: bool, required: true },
  eventsScanned: { rule: int({ min: 0 }), required: true },
  eventsUpdated: { rule: int({ min: 0 }), required: true },
  failed: { rule: int({ min: 0 }), required: true },
  cancelled: { rule: bool, required: true },
} satisfies InputSpec;

export const KAH_GROUP_CREATE_SPEC = {
  name: { rule: str({ maxLength: 80, trim: true }), required: true },
  minPercentage: { rule: int({ min: 1, max: 100 }), required: true },
  memberIds: { rule: array(uuid), required: true },
} satisfies InputSpec;

// ---------------------------------------------------------------------------
// Reading a request against a spec
// ---------------------------------------------------------------------------

export interface InputSuccess {
  ok: true;
  /** Every key is declared and every value has the declared type; see {@link InputSpec}. */
  value: Record<string, unknown>;
}

export interface InputFailure {
  ok: false;
  /** Prose naming the offending key — a caller bug, so it is worth being blunt. */
  error: string;
  field?: string;
}

export type InputResult = InputSuccess | InputFailure;

/**
 * Validate a parsed JSON body against `spec`.
 *
 * Unknown keys are refused by name. A declared key the source omits is filled
 * from `absent` when one is set, and left absent otherwise so the callee's own
 * default still applies.
 */
export function readInput(spec: InputSpec, source: Record<string, unknown>): InputResult {
  for (const key of Object.keys(source)) {
    if (!spec[key]) {
      return {
        ok: false,
        error: `Unknown field "${key}" — this endpoint does not accept it`,
        field: key,
      };
    }
  }

  const value: Record<string, unknown> = {};
  for (const key of Object.keys(spec)) {
    const field = spec[key];
    if (!(key in source)) {
      if (field.required) {
        return { ok: false, error: `Missing required field "${key}"`, field: key };
      }
      if (field.absent !== undefined) {
        value[key] = field.absent;
      }
      continue;
    }
    const parsed = field.rule.parse(source[key]);
    if (!parsed.ok) {
      return { ok: false, error: `Field "${key}" ${parsed.message}`, field: key };
    }
    value[key] = parsed.value;
  }

  return { ok: true, value };
}

/**
 * Validate a query string against `spec`.
 *
 * Every parameter arrives as a string, so a rule that needs a real type (a
 * date) does the conversion. A repeated parameter takes its first value, which
 * is what `URLSearchParams.get` has always done.
 */
export function readQuery(spec: InputSpec, query: URLSearchParams): InputResult {
  for (const key of new Set(Array.from(query.keys()))) {
    if (!spec[key]) {
      return {
        ok: false,
        error: `Unknown query parameter "${key}" — this endpoint does not accept it`,
        field: key,
      };
    }
  }

  const value: Record<string, unknown> = {};
  for (const key of Object.keys(spec)) {
    const field = spec[key];
    if (!query.has(key)) {
      if (field.required) {
        return { ok: false, error: `Missing required query parameter "${key}"`, field: key };
      }
      if (field.absent !== undefined) {
        value[key] = field.absent;
      }
      continue;
    }
    const parsed = field.rule.parse(query.get(key));
    if (!parsed.ok) {
      return { ok: false, error: `Query parameter "${key}" ${parsed.message}`, field: key };
    }
    value[key] = parsed.value;
  }

  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Path parameters
// ---------------------------------------------------------------------------

/**
 * Every addressed row in this surface is either a database UUID or a Google
 * event id, so there are exactly two path-parameter specs.
 *
 * A UUID is checked, which means a nonsense id is a 400 before it reaches a
 * query — and a handler may then trust `context.params` completely. A Google id
 * is only checked for presence: it is opaque, and inventing a shape for it here
 * would be a second definition of a format this app does not own. Both rules are
 * string-valued, which is what lets `run.ts` hand a handler a
 * `Record<string, string>` after checking, rather than after casting.
 */
export const ID_PARAMS = {
  id: { rule: uuid, required: true },
} satisfies InputSpec;

export const EVENT_ID_PARAMS = {
  eventId: { rule: opaqueString, required: true },
} satisfies InputSpec;
