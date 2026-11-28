/**
 * The one question the `/api/v1` surface asks before doing anything else: does
 * this deployment serve it at all?
 *
 * Its own module, deliberately, so `src/lib/api/capabilities.test.ts` can assert
 * the truth table without importing `src/lib/api/run.ts` — which pulls in the
 * handler map and therefore every domain module behind it. A unit test that
 * loaded the DB proxy would no longer be a unit test, and this file is the only
 * part of the surface's front door that has logic worth testing on its own.
 */

/**
 * The two variables the gate reads, and nothing else.
 *
 * The index signature is what lets `process.env` be the default while a test
 * passes a plain object; the two named keys are what a caller can actually set.
 */
export interface GateEnv {
  readonly [key: string]: string | undefined;
  readonly ENABLE_TEST_API?: string;
  readonly K_SERVICE?: string;
}

/**
 * Whether this deployment serves the test API.
 *
 * `ENABLE_TEST_API === "1"` is the switch the operator sets, and the `K_SERVICE`
 * check is the backstop that cannot be forgotten: `K_SERVICE` is set by Cloud
 * Run, which is production, so a stray `ENABLE_TEST_API=1` copied into the
 * production environment still yields a surface that 404s.
 *
 * `NODE_ENV` is deliberately not consulted. Vercel builds the dev preview with a
 * *production* build, so `NODE_ENV === "production"` there too, and a gate built
 * on it would shut the surface out of the one environment it exists for.
 */
export function isTestApiEnabled(env: GateEnv = process.env): boolean {
  return env.ENABLE_TEST_API === "1" && !env.K_SERVICE;
}
