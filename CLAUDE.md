# Kerala Log

A public, sourced record of governance failures under the current Kerala government (UDF, in office since May 2026). Entries are grouped by category and government department, each backed by an archived news report or official document, with a dashboard on top.

- What the site is, its inclusion rules and features: [README.md](README.md)
- The full design (data model, Gemini output, evidence rules, legal checklist): [Kerala Log — Project Plan.md](Kerala%20Log%20%E2%80%94%20Project%20Plan.md)

- How to build it, step by step (files, bindings, skills to use, done-when checks): [BUILD-PLAN.md](BUILD-PLAN.md)

Read the plan's relevant section before building a feature; it is the source of truth for scope and naming. Follow the build plan's step for the order, conventions and which skills to load.

## UI rules

@AGENTS.md

Site rules from the user:

- The home page (`/`) is the dashboard: a first-time visitor sees the figures first, with no intro text above them.
- Keep BoardUI's theme colour tokens as BoardUI defines them, for now, even where an accessibility review finds a contrast below AA (dark-mode secondary text, tertiary text, primary button, input fill). Don't change `styles/theme.css` for contrast unless the user asks; within that, pick the token with more contrast when it carries information (secondary over tertiary).
- Help text, explanations and disclaimers never sit on the page as paragraphs. They live on their own pages (`/about`, `/legal`) and are reached through very small text links (`text-caption-1`, tertiary text colour), mainly in the footer.

Paths in those rules are relative to `app/`: components live in `app/components/`, and `@/` maps to `app/` (see `boardui.json` and `tsconfig.cloudflare.json`). `.cursor/rules/boardui.mdc` holds the same rules for Cursor; keep the two in step if either changes.

## Stack

- React Router v8 in framework mode, SSR on, running on Cloudflare Workers (`workers/app.ts`, `wrangler.jsonc`) through `@cloudflare/vite-plugin`.
- React 19, Tailwind CSS v4, BoardUI components, `react-aria-components`, `@remixicon/react`, `zod` for validation, `jose` for the Access JWT, `@internationalized/date` (keep one version; the date picker breaks with two) and `motion` (BoardUI toasts).
- Fonts are self-hosted through `@fontsource-variable/inter` and `@fontsource-variable/noto-sans-malayalam` (imported in `app/root.tsx`). Don't load fonts or other assets from third-party hosts.
- Dark mode follows the system setting: an inline script in `app/root.tsx` toggles BoardUI's `.dark` class.
- Worker bindings are read with `import { env } from "cloudflare:workers"`. Types for them come from `wrangler types` into `worker-configuration.d.ts` (generated, git-ignored).
- Bindings: `DB` (D1 database `kerala-log`, migrations in `migrations/`; no `database_id` yet, so it is local-only until the first deploy provisions it); `FILES` (R2 bucket `kerala-log-files`: posters at `posters/<sha256>.webp|jpg`, official-document PDFs at `documents/<sha256>.pdf`); `ARCHIVE_QUEUE` (queue `wayback-archive`, consumed one message at a time by `queue()` in `workers/app.ts`). Cron Trigger every 30 minutes runs `scheduled()` (polls Wayback jobs, re-sends waiting links). `AI` (Workers AI, `remote: true`: `npm run dev` calls the real, billed service; bge-m3 embeddings for duplicate search, word overlap if it fails; tests run with `remoteBindings: false` and a fake embedder).
- Vars: `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and `ACCESS_AUD` (the Access application's audience tag). Both are empty now: production refuses every `/admin` request until they are set. In `npm run dev` with them empty you are signed in as `dev@localhost`. `WAYBACK_API_BASE` (`https://web.archive.org`). `GEMINI_MODEL` (`gemini-3.8-flash`) and `GEMINI_FALLBACK_MODEL` (`gemini-4-carbon`).
- Secrets: `WAYBACK_ACCESS_KEY` and `WAYBACK_SECRET_KEY` (archive.org S3-style keys) via `wrangler secret put`, or a git-ignored `.dev.vars` locally. Not set yet: `npm run dev` then uses a stand-in (`devSpn2` in `lib/server/spn2.server.ts`) that archives instantly with made-up snapshot links; production without keys leaves links queued until the keys exist.
- `/admin` auth: the admin layout's `requireAdmin` middleware (`lib/server/admin-context.server.ts`) verifies the `Cf-Access-Jwt-Assertion` JWT with `jose` (`ctx.access` isn't available because the Vite plugin adds Static Assets) and refuses non-GET requests whose `Origin` isn't the site's. Every admin loader and action reads the user with `getAdminUser(context)`; every write goes in `audit_log`.
- Secrets `NAME_ENC_KEY` (AES-GCM) and `NAME_HMAC_KEY` (name keys), each 32 random bytes in base64, different from each other; not set yet: `npm run dev` then uses public stand-in keys (`nameCipherFromEnv` in `lib/server/name-cipher.server.ts`), and production stores people without names. Losing `NAME_ENC_KEY` makes stored names unreadable.
- Secret `GEMINI_API_KEY`, not set yet: `npm run dev` then uses a stand-in (`devGemini` in `lib/server/gemini-dev.server.ts`, model `local-stand-in`) that copies the page title and opening words; production without the key turns off "Read a link".
- Outside services: Wayback Machine SPN2 (`lib/server/spn2.server.ts`, `lib/server/archive.server.ts`), YouTube oEmbed (`lib/server/youtube.server.ts`; thumbnails stored as links only, never shown from YouTube's host), Gemini `generateContent` with structured JSON output (`lib/server/gemini.server.ts`; no temperature, `thinkingLevel: "low"`), and news sites read by `lib/server/fetch-article.server.ts` (refuses IP addresses, internal names, odd ports; rechecks every redirect).
- Planned, not yet wired up: Turnstile.
- Browser target: Baseline 2024.

## Commands

| Task | Command |
| --- | --- |
| Dev server (port 5173) | `npm run dev` |
| Apply D1 migrations to the local database | `npx wrangler d1 migrations apply kerala-log --local` |
| Type check (also regenerates Worker and route types) | `npm run typecheck` |
| Production build | `npm run build` |
| Regenerate Worker types after editing `wrangler.jsonc` | `npm run cf-typegen` |
| Tests (Vitest inside the Workers runtime via `@cloudflare/vitest-plugin`) | `npm test` |
| Run the 30-minute cron once in dev (Wayback polling) | `curl http://localhost:5173/cdn-cgi/local/scheduled` |
| Deploy | `npm run deploy` (only when the user asks) |

Tests live next to the code as `*.test.ts` under `app/` or `workers/`; they see the real bindings with storage isolated per test file (tests in one file share it, so don't assert on table-wide counts), and `test/apply-migrations.ts` applies `migrations/` first. Don't import `cloudflare:test` or anything that loads React's CJS build (including `@remixicon/react`) in tests: it breaks the Workers runtime. There is no linter yet. Run `npm run typecheck` and `npm test` after code changes.

## Layout

```
app/
  root.tsx          HTML shell, fonts, colour-scheme script, DirectionProvider, last-resort error page
  routes.ts         route table: /posters/:file and /documents/:file, public layout (/ dashboard, /about,
                    /legal, 404) and admin layout (/admin list, read, reviews/:id, entries/new,
                    entries/:id, entries/:id/evidence, entries/:id/people, files/:kind/:file,
                    ministers, 404)
  routes/public/    reader-facing pages inside the site header and footer
  routes/files/     public copies of stored posters and PDFs, served only while their entry is Verified
  routes/admin/     admin pages, behind requireAdmin
  components/base/  BoardUI components (buttons, input, textarea, select, combobox, checkbox, radio,
                    date-picker, number-field, badges, table, tabs, segmented-control, toast,
                    file-upload (extended with onSelect and paste), …)
  components/foundations/  BoardUI DirectionProvider and other foundations
  components/admin/ entry form, form fields (labels, errors, ErrorSummary), evidence panel (archive status,
                    retry), people panel (names, visibility, protection), poster field (drop, pick or paste;
                    converts to WebP), status chip
  components/site/  SiteHeader (wordmark, tagline, optional nav) and SiteFooter (small help/legal links)
  lib/site.ts       site name, tagline, pageTitle() and pageMeta() for route `meta`
  lib/format.ts     Indian number and rupee formats (lakh, crore)
  lib/fields.ts     extra-field definitions (zod) for entry types and categories
  lib/entry-vocabulary.ts  entry types, statuses, outcomes, evidence types and other fixed lists
  lib/poster-convert.ts    browser side of poster uploads: canvas re-encode to WebP (JPEG fallback), SHA-256
  lib/server/       server-only modules (*.server.ts): access, entries, evidence rules, ministers,
                    reference data, form parsing, normalise-url, poster-image (Worker-side image checks),
                    evidence-files (R2), archive + spn2 (Wayback), youtube (oEmbed), public-queries
                    (the Verified rule; the only module public pages read entries through),
                    fetch-article, gemini (+ gemini-dev stand-in), extraction-schema (zod schema and
                    prompt), validate-extraction (the plan's checks, name removal), embeddings,
                    duplicates, extractions (read a link, review, save, merge, discard),
                    name-cipher (AES-GCM names, HMAC name keys), name-visibility (who may be named);
                    private/ holds people.server.ts, the only admin code that reads people_private
                    (never imported by public routes: privacy-boundary.test.ts);
                    dashboard.server.ts returns empty figures until step 7
migrations/         D1 schema: 0001 reference tables, 0002 entries and audit_log, 0003 seed data,
                    0004 evidence archive status and stored files, 0005 extractions,
                    review_corrections and embeddings, 0006 people_private (encrypted names, privacy
                    CHECKs and triggers), protected_name_keys, removal_requests
test/               Vitest setup (applies migrations)
  styles/           BoardUI theme.css, typography.css, globals.css
  utils/            cx(), directional-icon, use-dismiss-on-outside-press
workers/app.ts      Worker entry
vitest.config.ts    Vitest with the Workers runtime
.agents/skills/     agent skills (modern-web-guidance, react-router)
.claude/skills/     modern-web-guidance for Claude Code
```

## Skills

- Use the `modern-web-guidance` skill before writing HTML, CSS or client-side JS.
- `.agents/skills/react-router/` has reference notes for React Router modes; framework mode is the one in use.

## Content and data rules that affect code

These come from the plan and must hold in any code that stores or shows entries:

- Nothing is public until a person approves it.
- Every source link is queued for Wayback archiving; the Verified badge shows only once a source is archived.
- News articles and official documents are primary evidence; YouTube and posters are supporting only.
- Allegations are labelled as allegations until a court or official finding.
- Never show names of minors or sexual-offence victims. Stored names are encrypted. The database enforces this too (CHECKs and triggers in migration 0006); don't weaken them.
- Names never go in plain text into any table, log, error message or `audit_log` (audit rows say "stored, encrypted"), nor into headlines or summaries.
- Secrets (Gemini key, Wayback keys, name-encryption key) live only as Worker secrets, never in code, `wrangler.jsonc` `vars`, or committed `.dev.vars`.

## Current status

- Build plan steps 0, 1, 2, 3 and 4 done (3 still needs its run with the real Gemini key). The user accepted the build plan's decisions table (zod, Vitest, Workers AI embeddings, ministers from official sources).
- Step 1: Access auth for `/admin`, D1 schema and seed (14 districts, 50 departments, 10 agencies, 19 categories, 7 inclusion rules), entry form with evidence rules (a YouTube link alone is refused by the form and by a direct POST), review workflow (draft → pending review → approved), ministers page, audit log.
- Ministers aren't seeded: add them in `/admin/ministers` from the official notification, with its link.
- Still to confirm: the Malayalam names not taken from the plan (working translations), and the exact date the government took office (`GOVERNMENT_TOOK_OFFICE` in `lib/entry-vocabulary.ts` uses 1 May 2026).
- Step 2: posters (pick, drop or paste; converted to WebP in the browser; the Worker refuses metadata, other formats and duplicates by hash), R2 storage, Wayback archiving through the queue and cron with retries and an admin "Try archiving again", official-document PDFs stored in R2, YouTube oEmbed, AMP/mobile/YouTube link normalisation, and the Verified rule (approved and at least one article or document archived).
- Waiting on the user: archive.org keys (`WAYBACK_ACCESS_KEY`, `WAYBACK_SECRET_KEY`) for the one test against the real Wayback Machine, once everything is up and running.
- Step 3: "Read a link" (`/admin/read`) reads the page (or pasted text), asks Gemini, checks the answer (retry, then the fallback model) and finds duplicates; the review screen (`/admin/reviews/:id`) saves a new draft entry, adds the link to an existing entry as evidence or as an update (after a confirmation dialog), or discards it. Reviewer changes are logged in `review_corrections`. Names Gemini finds are checked against the article, removed from the stored answer and kept encrypted in `people_private`. Article text isn't stored.
- Waiting on the user: `GEMINI_API_KEY` for step 3's done-when test (a real Kerala news link gives a draft in about 15 s).
- Step 4: names stored encrypted in `people_private` with HMAC name keys; the visibility rules in code and in the database; names from "Read a link" kept encrypted with the review and moved to the entry on save; shared names in the same district offered as duplicates; People panel on `/admin/entries/:id`; `removal_requests` for requests that arrive by email; `publicPeople` ready for step 5.
- Waiting on the user: `NAME_ENC_KEY` and `NAME_HMAC_KEY` as Worker secrets before the first deploy.
- The home page is the dashboard layout with empty figures until step 7.
- Next up is build plan step 5 (public entry pages: put the "Request removal" link to `/legal#removal` on each entry, and show people through `publicPeople`).

## Keeping this file current

Update this file in the same change whenever any of these happen:

- A command, script, dependency or Cloudflare binding is added, removed or renamed.
- The folder layout changes, or a new BoardUI component, route group or shared utility becomes something future work should know about.
- A build-order step is finished or started (update "Current status").
- The user states a project-wide rule or preference.

Keep it short: describe what is true now, link to the plan instead of copying it, and remove anything that has gone stale.
