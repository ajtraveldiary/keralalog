// Test-only bindings added in vitest.config.ts (migrations read by readD1Migrations).
declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: { name: string; queries: string[] }[];
  }
}
