import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * The HTTP suite for `/api/v1`, kept apart from `pnpm test` on purpose.
 *
 * `vitest.config.mts` collects unit tests under `src` only, so CI stays hermetic
 * — no database, no running app, no Google credentials. These tests are the other
 * half: they need a live dev preview, and they are run on demand with
 * `pnpm test:api` against `API_BASE_URL`.
 *
 * They are not in CI because a suite that needs a signed-in admin against a
 * seeded database is not a gate — it is a tool. Making it one would teach the
 * team to ignore a red build.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/api/**/*.test.ts"],
    // One login per file, and the writes here are not independent of each other,
    // so files run in sequence rather than racing the same dev preview.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
