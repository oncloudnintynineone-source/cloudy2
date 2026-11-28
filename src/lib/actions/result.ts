/**
 * The app's one result shape for a server action: a success arm (optionally
 * carrying entity data) or a user-facing error whose optional `field` names the
 * form input to highlight.
 *
 * Exported action-specific names stay as aliases (e.g.
 * `QuickLinkActionResult`) so the ~36 client files importing them never change.
 * Kept free of I/O and framework code so it unit-tests without a database.
 */

/** A success arm, optionally extended with entity data. */
export type ActionOk<T extends object = Record<never, never>> = { ok: true } & T;

/**
 * The machine-readable category of a failure.
 *
 * `error` is prose for a human and is deliberately **not** contractual — the
 * UI never branches on it, and neither does the HTTP layer. `code` is the
 * stable half: `src/lib/api/status.ts` maps it to a status code, so a test can
 * assert "this is a not-found" without pinning a sentence.
 *
 * Only three categories need annotating at a call site, because an unannotated
 * `{ ok: false }` already means the right thing for the rest:
 *
 * - `NOT_FOUND` — the addressed row does not exist (404, not 422).
 * - `CONFLICT` — the row exists but the write is refused: a unique collision,
 *   or the list changed under the caller (409).
 * - `DEPENDENCY` — Google / SMTP / another service failed (502).
 *
 * `FORBIDDEN` and `INTERNAL` exist for completeness; guards and the route
 * boundary emit them, not action bodies.
 */
export type ActionCode =
  | "VALIDATION"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "DEPENDENCY"
  | "INTERNAL";

/** A failure arm. `F` is the closed set of field names the caller can map. */
export type ActionErr<F extends string = never> = {
  ok: false;
  error: string;
  field?: F;
  /** Failure category; absent means `VALIDATION`. See {@link ActionCode}. */
  code?: ActionCode;
};

export type ActionResult<
  T extends object = Record<never, never>,
  F extends string = never,
> = ActionOk<T> | ActionErr<F>;
