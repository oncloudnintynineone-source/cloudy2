/**
 * Sets the target app, and must therefore be **the first import** of the entry
 * module.
 *
 * The HTTP harness in `tests/api/helpers.ts` reads `API_BASE_URL` once, into a
 * module-level constant, and the seeder reaches it through that same harness —
 * deliberately, so the tool drives exactly the client the parity suite drives.
 * ES module imports are evaluated before the importing module's body runs, so
 * the default cannot be assigned in `seed.ts` itself; it has to be a side effect
 * of something imported ahead of it.
 *
 * Configure it the way `pnpm test:api` is configured — from the shell:
 *
 * ```
 * $env:API_BASE_URL = "http://localhost:3000"
 * pnpm demo:seed -- --scale small
 * ```
 */

process.env.API_BASE_URL ??= "https://cloudy2-git-dev-clearer-skies.vercel.app";
process.env.API_BASE_URL = process.env.API_BASE_URL.replace(/\/$/, "");
