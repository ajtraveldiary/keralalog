import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/**
 * Tests run inside the Workers runtime (Miniflare) with the bindings from
 * wrangler.jsonc, so code under test sees the same `env` as production.
 * Each test gets isolated storage (D1 included); test/apply-migrations.ts
 * applies migrations/ (schema and seed data) before the tests run.
 */
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Workers AI only runs remotely; tests pass fakes instead of calling it.
      remoteBindings: false,
      miniflare: {
        bindings: { TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")) },
      },
    })),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    include: ["app/**/*.test.ts", "workers/**/*.test.ts"],
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
