import { env } from "cloudflare:workers";

// Setup files run outside isolated storage, so migrations apply once and every
// test starts from the migrated, seeded database.
//
// Applied here rather than with `applyD1Migrations` from "cloudflare:test":
// importing that module loads the Worker entry (React Router and React's
// CommonJS build), which the test runtime can't resolve.
const applied = await env.DB.prepare(
  `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'incidents'`,
).first();

if (!applied) {
  for (const migration of env.TEST_MIGRATIONS) {
    await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
  }
}
