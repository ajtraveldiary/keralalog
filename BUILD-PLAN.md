# Kerala Log — Build Plan

Dec 7, 2026

How to build the site described in [Kerala Log — Project Plan](Kerala%20Log%20%E2%80%94%20Project%20Plan.md), step by step, on the scaffold that exists now. The project plan says **what** to build; this file says **in what order, with which files, bindings and skills**, and how to tell a step is done. Where the two disagree, the project plan wins: fix this file.

## Where things stand

- **Site rule (user, Dec 7, 2026):** `/` is the dashboard, and help text and disclaimers live on `/about` and `/legal`, reached only through very small text links. The dashboard layout is built ahead of step 7 with empty figures; step 7 wires it to real queries.
- **BoardUI free tier only (user, Dec 7, 2026):** Kerala Log uses BoardUI's free, MIT-licensed components and will not buy Pro. Steps 5–10 are planned around the [free-tier audit](#boardui-free-tier-audit) and the [sourcing rule](#sourcing-rule-for-ui-elements); copied third-party files are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Step 0 is done** (Dec 7, 2026): app shell with header, footer, placeholder legal, admin and 404 pages; self-hosted fonts; system-following dark mode; `DB` D1 binding (no tables, no remote database yet); zod; Vitest running inside the Workers runtime.
- **Step 1 is done** (Dec 7, 2026): Access JWT auth on `/admin` (fails closed until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set; `dev@localhost` in local dev), migrations 0001–0003 with seed data, entry form with evidence rules enforced on the server, review workflow, ministers page, audit log on every write. 69 tests pass. Accessibility and security reviews run at the end of the step.
- **Step 2 is done** (Dec 7, 2026), except the one run against the real Wayback Machine, which waits for the archive.org keys: posters (pick, drop or paste, converted to WebP in the browser, checked again and deduplicated by hash in the Worker), R2 bucket `kerala-log-files` (`FILES`) for posters and document PDFs, `wayback-archive` queue and 30-minute cron with retries, YouTube oEmbed, AMP and mobile link normalisation, the Verified rule. A local stand-in for SPN2 is used in `npm run dev` until the keys are set. 119 tests pass.
- **Step 3 is built** (Dec 7, 2026), except the done-when run with a real Kerala news link, which waits for the `GEMINI_API_KEY` secret: `/admin/read` (link, pasted-text fallback, optional video or poster) and `/admin/reviews/:id` (pre-filled entry form, failed checks, poster/video mismatch flags, duplicate candidates with "Add as evidence" and "Save as update" behind a confirmation dialog, discard). Article fetching with SSRF guards, Gemini structured output with retry and escalation, the plan's validation checks, duplicate search (normalised link, then bge-m3 embeddings through the `AI` binding, word overlap as a fallback, then a Gemini judgment of the top 3), `review_corrections` and `embeddings` tables (migration 0005). Names Gemini finds are checked against the article, then dropped before storage until step 4 encrypts them. A local stand-in for Gemini is used in `npm run dev` without the key. 158 tests pass. Changes from this plan: the fallback is Gemini 4 Carbon, because Argon is retired on 15 Dec 2026; no temperature is sent, because Gemini 3+ models are tuned for the default, and `thinkingLevel: "low"` is used instead.
- **Step 4 is done** (Dec 7, 2026), except setting the two secrets in production: `people_private` (migration 0006) with names AES-GCM encrypted (`NAME_ENC_KEY`) and HMAC name keys (`NAME_HMAC_KEY`) of the folded English spelling; the visibility table as functions and again as CHECK constraints and triggers (protected ⇒ private, protection one-way, a protected name key never public anywhere); names from "Read a link" stored encrypted with the review and moved to the entry on save; shared name keys in the same district offered as duplicates; People panel on the entry page; `removal_requests` (admins log email requests; the form comes in step 8); `publicPeople` for step 5's pages. Local stand-in keys in `npm run dev`. The security review found one problem (merging a review into an entry could drop a person's protection), now fixed and tested. 198 tests pass.
- Ministers are entered by hand in `/admin/ministers` from official notifications; none are seeded.
- BoardUI installed (all free tier): buttons, direction, scroll-fade, input, textarea, select, combobox, checkbox, radio, date-picker, number-field, badges, table, tabs, segmented-control, toast, file-upload, and avatar, dropdown and notification (pulled in by the others).
- No linter.
- **Step 5 is done** (Dec 7, 2026): `/entries/<id>-<headline words>` (old or shortened slugs redirect; drafts, pending and unarchived entries are 404), `/categories|departments|districts/:slug` (one route module), `/search` (FTS5 table `incidents_fts`, migration 0007, Kerala/Keralam alike, filters in the URL), latest entries on the dashboard, header nav, `Cache-Control: public, max-age=60` on public pages, CSS cross-document view transitions. BoardUI `breadcrumb` and `pagination` installed and adapted to React Router links. Changes from this plan: filters sit in a wrapping grid that works on phones, so `drawer`, `tag-group`, `search-field` and `divider` were not needed (the installed `input` with `type="search"` is the search box); no edge purge, the one-minute TTL instead. Not done: the optional Malayalam font comparison and the full design:accessibility-review (only a light/dark and phone-width check in the preview). 213 tests pass.
- Next: step 6.

## Skills and tools, and when to use them

| Skill or tool | Where it lives | Use it for |
| --- | --- | --- |
| **react-router** | `.agents/skills/react-router/` | Every route, loader, action, middleware, `meta`, resource route or form. The app is **framework mode**, so read `references/framework-mode.md`, then the version-matched docs in `node_modules/react-router/docs/` (check each doc's `[MODES: framework]` marker). |
| **modern-web-guidance** | `.claude/skills/` and `.agents/skills/` (same content) | Before writing any HTML, CSS or client-side JS. Run `npx.cmd -y modern-web-guidance@latest search "<2–5 word query>" --skill-version 2026_11_26-0b45137d`, then `retrieve` the ids. Each step below lists the searches to run. Target is **Baseline 2024**: features Baseline 2024 or earlier need no fallback. Not for SQL, Workers, queues or tooling. |
| **BoardUI rules** (free tier only) | `AGENTS.md` (and `.cursor/rules/boardui.mdc`) | All UI: components first, semantic colour tokens, composite type utilities, `cx()`, Remix icons as component refs, react-aria form controls, logical properties. Free components only: install with `npx boardui@latest add <name>` after checking the [audit](#boardui-free-tier-audit) (or the component's boardui.com page) that it isn't Pro; anything BoardUI has only in Pro follows the [sourcing rule](#sourcing-rule-for-ui-elements). The BoardUI MCP is not connected in this environment; use the CLI or boardui.com docs. |
| **dataviz** | global skill | Before any chart, stat tile or KPI row (steps 6, 7, 10). Map its palette onto BoardUI's `chart-1` … `chart-5` tokens, not its placeholder hex values. |
| **frontend-design** | global skill | Setting the site's look in step 0 and the public pages in step 5, within BoardUI's tokens. |
| **design:accessibility-review** | global skill | End of steps 1, 5, 7 and 8 (forms, public pages, dashboard, language switching). |
| **security-review** | global skill | End of steps 1 (Access auth), 2 (uploads), 3 (Gemini input handling) and 4 (name encryption). |
| **code-review** | global skill | Before each step is committed. |
| **predeploy-check** | global skill | Before the first deploy and before launch. |
| Cloudflare docs | `search_cloudflare_documentation` MCP tool | D1 migrations, R2, Queues, Cron, Access JWT, Turnstile, Workers AI. |

`claude-api` does not apply: the project uses Gemini.

**Design references** (ideas only; no code is copied from them):

- [Tremor Blocks](https://blocks.tremor.so/) for dashboard layouts: how KPI rows, chart cards, filter bars and tables are arranged.
- [Our World in Data](https://ourworldindata.org/) for chart presentation: a plain title that states the finding, a source line under every chart, restrained colour.

## Conventions for every step

- **Server-only code** lives in `app/lib/server/**/*.server.ts` (React Router's `.server` modules never ship to the browser). Database queries, Gemini, Wayback, crypto and secrets are only imported from there.
- **Private data boundary:** anything that reads `people_private` lives in `app/lib/server/private/` and is imported only by `/admin` routes. Public loaders use a single `public-queries.server.ts` module that filters to `workflow_status = 'verified'` and excludes retracted entries from counts; its `publicPeople` is the one public read of `people_private`, and its SQL returns a name's ciphertext only when the name may be shown. `privacy-boundary.test.ts` checks both on the source.
- **Bindings** are read with `import { env } from "cloudflare:workers"`. After editing `wrangler.jsonc`, run `npm run cf-typegen`.
- **Secrets** only via `wrangler secret put` (and a git-ignored `.dev.vars` locally). Model IDs, Access team domain and Turnstile site key are plain `vars`.
- **Database changes** only through D1 migrations in `migrations/` (`wrangler d1 migrations create`, applied `--local` in dev). Seed data is a migration too, so every environment has the same reference lists.
- **Validation:** one schema per input (form data, Gemini output, queue messages), checked in the Worker. Forms return `data({ errors, values }, { status: 400 })` from the action (react-router `how-to/form-validation.md`).
- **Every change to an entry writes an `audit_log` row** (who, what, before, after) from step 1 onwards.
- **End of each step:** `npm run typecheck`, check the pages in the preview browser, run the review skills listed for that step, update "Current status" in `CLAUDE.md`, then the user commits.
- **Figures:** `font-variant-numeric: tabular-nums` (Tailwind `tabular-nums`) on every figure and table of numbers.

## Sourcing rule for UI elements

BoardUI is used on its free tier only. For each UI element, use the **first** option that works:

1. **A free BoardUI component:** `npx boardui@latest add <name>`. Check the [audit](#boardui-free-tier-audit) first; for a component not listed there, its boardui.com page says "is part of BoardUI Pro" when it is Pro.
2. **Plain semantic HTML styled with BoardUI tokens**, for anything static: cards, breadcrumbs, timelines, stat tiles on public pages, empty states. Prefer this on public reading pages to keep them light (no client JS for things that don't need it).
3. **React Aria Components used directly**, styled with BoardUI semantic tokens, composite type utilities, `cx()` and logical properties, for interactive elements BoardUI has only in Pro. Put these next to the BoardUI components with the same conventions: `app/components/base/<name>/<name>.tsx`, kebab-case file names, named exports, imported through `@/`.
4. **One MIT-licensed component copied from shadcn/ui or Tremor**, restyled to BoardUI tokens and `cx()`, with a header comment naming its source (URL), licence and copy date. Same folder conventions as option 3.

**Never:** install a second design system or component package (`@tremor/react`, `shadcn init`, MUI, Mantine and the like), use effect libraries (Magic UI, Aceternity), or use BoardUI Pro code (don't copy it from boardui.com either).

Every file copied under option 4 is recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), which also carries BoardUI's own MIT notice. Libraries chosen in the decisions table (Recharts, ECharts, NumberFlow) are ordinary npm dependencies added in the step that first uses them, not component kits.

## BoardUI free-tier audit

Checked Dec 7, 2026 against each component's page on [boardui.com/components](https://www.boardui.com/components) (Pro pages say "is part of BoardUI Pro" and carry "(Pro)" in their title) and the MIT-licensed source at [github.com/BoardUI/boardui](https://github.com/BoardUI/boardui) (`components/base/`, `components/application/`). The CLI was not run. The introduction page's general summary lists "data tables, command menus, charts, dashboards" under Pro, but the Data Table and Command Palette pages carry no Pro mark and their source is in the MIT repo; the per-component pages are what this table follows. Recheck a component's page before installing it, since the split can change.

| Element | Step(s) | Free in BoardUI? | Source |
| --- | --- | --- | --- |
| Card (entry card, panel) | 5, 6, 7, 10 | No Card component (only composite blocks) | Plain `<article>` / `<section>` + tokens (`rounded-3xl`, `border-border-button-default`), as the dashboard panels already are |
| Breadcrumbs | 5, 10 | Yes: `breadcrumb` | `npx boardui@latest add breadcrumb` |
| Pagination | 5, 7, 10 | Yes: `pagination` | `npx boardui@latest add pagination`; public pages need real `?page=` links that work without JS, so check it renders links (wrap with React Router `Link` if not) |
| Empty state | 5, 7, 10 | No | Plain markup + tokens (like the dashboard's existing `NoData`) |
| Timeline (updates, case stages) | 5, 6 | No | Plain `<ol>` + tokens |
| Stat tile / KPI | 7 | Yes: `stat-cards` block (`components/application/dashboard/stat-cards.tsx`, MIT) | Plain `<dl>` + tokens on the public dashboard (already built that way, server-rendered, no client JS); `stat-cards` is a layout reference |
| Dialog | 5, 8, 9 | Yes: `modal` (dialogs and alert dialogs) | `npx boardui@latest add modal` |
| Drawer / sheet (mobile filters) | 5, 7 | Yes: `drawer` (uses `motion`, already installed) | `npx boardui@latest add drawer` |
| Popover | 7 | Yes: `popover` | `npx boardui@latest add popover` |
| Tooltip | 7, 10 | Yes: `tooltip` | `npx boardui@latest add tooltip` (chart tooltips come from the chart wrapper) |
| Menu | 7, 9 | Yes: `dropdown` (installed), `context-menu` | Installed |
| Disclosure / accordion | 5, 6 | Yes: `accordion` (uses `motion`) | `accordion` where it opens in place in the app; native `<details>` on public reading pages (option 2) |
| Skeleton | 7 | Yes: `skeleton` | `npx boardui@latest add skeleton` (placeholder while lazy charts load) |
| Progress / meter | 9, 10 | Yes: `progress`, `meter` | `progress` for bulk import; `meter` for scheme target vs delivered |
| Separator | 5–10 | Yes: `divider` | `npx boardui@latest add divider`, or a `border-separator-border` hairline |
| Link | 5–10 | Yes: `link-button` (action styled as a link) | Plain React Router `<Link>` + tokens for text links; `link-button` for link-styled actions |
| Table (sortable) | 6, 7, 10 | Yes: `table` (installed; sortable columns, sticky header); `data-table` block also free | Installed `table` |
| Search field | 5 | Yes: `search-field` | `npx boardui@latest add search-field` |
| Filter chips | 5, 7 | Yes: `tag-group`, `chip` (installed as badges) | `npx boardui@latest add tag-group` |
| Select / segmented control (language picker) | 8 | Yes, both installed | Installed |
| **Bar chart** (counts by category, department, minister) | 7 | No: `earnings-chart-card` and `combo-chart-card` are Pro | Recharts wrapper (decisions table) |
| **Line chart** (monthly trend, debt over time, indicators) | 6, 7, 10 | No: `line-chart-card` is Pro. The free `revenue-chart-card` (Recharts, area over a dashed line) is one fixed card, not a general chart | Recharts wrapper; `revenue-chart-card` is a reference for theming Recharts with BoardUI tokens |
| **Area chart** | 6, 10 | No: `area-chart-card` is Pro | Recharts wrapper |
| **Ranked bar** (districts, repeat offenders, corruption stages) | 6, 7, 10 | No: `bar-list-card` and `stage-bars-card` are Pro | Recharts wrapper (horizontal bars), or a plain-markup bar list where the figure is static (option 2) |
| **Stacked bar** (outcome by department, response rate) | 7 | No: no free stacked chart | Recharts wrapper |
| Funnel | 7 | No: `funnel-chart-card` is Pro | Not used: replaced by a ranked horizontal bar (decisions table) |
| District map | 7 | No map component | ECharts, lazy-loaded (decisions table) |

## Decisions to make before or during step 1

| Decision | Recommendation | Why |
| --- | --- | --- |
| Validation library | Add `zod` (v4) | One schema gives form validation, Gemini `responseJsonSchema` (via `z.toJSONSchema`) and queue-message checks. |
| Tests | Vitest with `@cloudflare/vitest-plugin` (done in step 0; the older `vitest-pool-workers` package is deprecated) | The rules that protect people (evidence rules, name visibility, retraction counting, URL normalisation) should be tested, not just type-checked. |
| Query layer | Plain D1 prepared statements in typed modules | Few tables, hand-written aggregates for the dashboard; no ORM needed. |
| Embeddings for duplicates | Workers AI `@cf/baai/bge-m3` (multilingual, handles Malayalam), vectors stored as blobs in D1, cosine computed in the Worker | The candidate set (same district and category, ±7 days) is small, so Vectorize is not needed yet. |
| Ministers data | Build the table from the official cabinet notification (May 2026) and later reshuffles, each row with its source link | The plan forbids guessing ministers; this table drives "minister in charge". |
| YouTube description | oEmbed gives title, channel and thumbnail only; store the description only if pasted by the person adding it | Keeps the "no API key" choice in the plan. |

Added Dec 7, 2026 for the free-tier decision (steps 5–10):

| Decision | Recommendation | Why |
| --- | --- | --- |
| Charts (steps 6, 7, 10) | **Recharts**, through a small `ChartContainer` + tooltip wrapper (`app/components/base/chart/chart.tsx`) modelled on shadcn/ui's MIT `chart.tsx` (recorded in THIRD_PARTY_NOTICES.md if code is copied), with series colours mapped to `chart-1` … `chart-5` (and `-active`). Read the dataviz skill before writing any chart. Chart components are lazy-loaded (`React.lazy` + `<Suspense>` with a `skeleton`), client only. Headline numbers are rendered on the server as real text, so search engines and no-JS visitors see them; each chart's figures also exist as text or a table. | BoardUI's charts are Pro; its one free chart card (`revenue-chart-card`) already uses Recharts with BoardUI tokens, so Recharts fits the theme without a second design system. |
| Corruption stage view (steps 6, 7) | A **ranked horizontal bar chart** of cases by stage (allegation → inquiry → FIR → chargesheet → verdict) instead of a funnel chart | The funnel card is Pro, and cases don't flow through stages like a sales funnel; bars show "how many stall at allegation" plainly. |
| District map (step 7) | **ECharts**, lazy-loaded on the district view only (import `echarts/core` and the map chart only), once a properly licensed boundary file is chosen; the ranking comes first and ships without it | Keeps the existing step 7 rule; no free BoardUI map exists, and the map's weight stays off every other page. |
| KPI numbers (step 7) | **NumberFlow** (`@number-flow/react`, MIT) to animate number changes when filters change, turned off under `prefers-reduced-motion`; the server-rendered value is the real text. `tabular-nums` on all figures and tables | Changes are easier to follow when digits roll rather than jump; tabular figures stop columns shifting. |
| Page transitions (step 5) | **CSS view transitions only**, no animation library: `@view-transition { navigation: auto; }` for cross-document navigations. React Router's client-side navigations are same-document, so the same `view-transition-name` styles run there through `<Link viewTransition>` (the browser's View Transitions API, no library). Both are progressive enhancements; nothing depends on them | Smooth page changes without shipping motion code to readers. |

## Build steps

The order follows the plan's build order. Step 0 is setup the plan assumes but does not list.

### Step 0 — Foundation and app shell (done)

**Goal:** a real (empty) Kerala Log site replaces the starter, with the layout every later step plugs into.

- Remove `app/welcome/` and the starter `home.tsx`; remove `VALUE_FROM_CLOUDFLARE` from `wrangler.jsonc`.
- `app/root.tsx`: `lang="en"` on `<html>`, `DirectionProvider` (install the `direction` foundation) with locale `en-IN`; header with **Kerala Log** and the tagline *where the system failed*; footer with the one-line disclaimer; BoardUI error boundary page. Title pattern `… · Kerala Log`.
- Self-host fonts (Inter plus a Malayalam face such as Noto Sans Malayalam) from `public/fonts/` instead of Google Fonts, with size-adjusted fallbacks.
- Route skeleton in `app/routes.ts`: public layout (`/`), admin layout (`/admin`), `/legal`, plus a 404 catch-all. Empty pages for now.
- Create the D1 database (`kerala-log`) and add the `DB` binding.
- Add `zod` and Vitest if the decisions above are accepted; add `npm test` to `CLAUDE.md`.
- Update README status (it still says "No code yet").

**Skills:** react-router (`start/framework/routing.md`, `explanation/special-files.md`, `how-to/error-boundary.md`, `how-to/meta.md`); frontend-design; modern-web-guidance searches: `"visually stable font fallbacks"`, `"self host web fonts"`, `"improve text layout legibility"`, `"navbar"`, `"dark mode"`, `"browser ui theming"`.

**Done when:** home, admin and legal shells render in light and dark mode, no request goes to Google, typecheck passes.

### Step 1 — Inclusion policy, database and entry form with evidence rules

**Goal:** an admin can create and edit entries that obey the evidence rules; nothing is public yet.

**Auth first.** Put `/admin/*` behind a Cloudflare Access application. In the Worker, root-of-admin middleware verifies the `Cf-Access-Jwt-Assertion` JWT against the team's certs (team domain and AUD tag as `vars`) and puts the user's email in a `userContext`. One role (admin) for now; volunteer roles come in step 9.

**Migrations:**

1. `0001_reference` — `districts` (the 14, plus Statewide as a flag on entries), `department_groups`, `departments` (the 50, grouped as in the plan), `agencies` (with parent department), `ministers` (name, department, start, end, source link; can hold earlier governments), `categories` (name EN/ML, colour token, icon name, order, `extra_fields` JSON definition), `inclusion_rules` (the seven, with keys matching Gemini's enum), entry types as a CHECK list.
2. `0002_entries` — `incidents` (entry type, inclusion rule, cause date, incident date, reported date, place, institution text, summaries EN/ML, headline, background note, harm columns, `type_fields` and `category_fields` JSON, outcome, accuracy, workflow status `draft | needs_article | pending_review | verified`, `political_allegation`, `state_responsible`), `incident_categories` (with `is_primary`, one primary enforced), `incident_departments`, `incident_districts`, `incident_agencies` (with role in failure), `evidence` (type `article | document | youtube | poster`, URL, normalised URL unique, outlet, title, Wayback fields added in step 2), `updates`, `audit_log`.
3. `0003_seed` — departments, groups, districts, the categories table from the plan (including Public Safety and Transparency & Accountability, with their extra fields), inclusion rules, agencies known so far, ministers once researched.

**Server modules** (`app/lib/server/`):

- `evidence-rules.server.ts` — an entry can leave `draft`/`needs_article` only with at least one `article` or `document`; `youtube` and `poster` are rejected without one. Called by every action that saves evidence or changes status (the API enforces what the form shows).
- `minister.server.ts` — fills minister in charge from department + incident date; never from user or model input.
- `entries.server.ts` — create, update, status changes, audit logging.

**Routes:** `/admin` (list with status filters via `<Form method="get">`), `/admin/entries/new`, `/admin/entries/:id` (edit), `/admin/entries/:id/evidence` (fetcher-based add/remove). The form renders entry-type fields and each selected category's extra fields from their JSON definitions, so new categories need no code.

**UI components to install:** input, textarea, select, combobox / multi-select (categories, departments, districts), checkbox, radio group, date picker, badge, tabs or segmented control (entry type), toast.

**Skills:** react-router (`start/framework/actions.md`, `how-to/form-validation.md`, `start/framework/pending-ui.md`, `how-to/fetchers.md`, `explanation/form-vs-fetcher.md`, `how-to/middleware.md`); modern-web-guidance: `"validate input after interaction"`, `"required field feedback"`, `"accessible error announcement"`, `"ime safe enter submit"` (Malayalam input methods), `"form fields fit contents"`, `"select menu interaction"`, `"persistent toast notifications"`; Cloudflare docs: D1 migrations, Access JWT validation; then design:accessibility-review and security-review.

**Tests:** evidence rules, minister lookup by date range, one-primary-category rule.

**Done when:** an entry with only a YouTube link cannot be submitted for review (form and direct POST both refuse it); minister fills automatically; every save writes `audit_log`; Access blocks `/admin` without login.

### Step 2 — Poster upload and Wayback archiving queue (done)

**As built:** one R2 bucket, `kerala-log-files` (`FILES`), holds posters (`posters/<sha256>.webp`, or `.jpg` from browsers that can't write WebP) and document PDFs (`documents/<sha256>.pdf`), instead of a posters-only bucket. Public copies are served only while their entry is Verified; admins see them at `/admin/files/…`. The takedown link beside each public poster comes with the public pages (steps 5 and 8).

**Goal:** posters upload safely; every source link gets archived; the Verified badge has real data behind it.

**Bindings:** R2 bucket `kerala-log-files` (`FILES`); Queue `wayback-archive` (producer and consumer, `max_batch_size: 1`, `max_concurrency: 1`, retries with delay); Cron Trigger (every 30 minutes). `workers/app.ts` gains `queue()` and `scheduled()` handlers next to `fetch()`. Secrets: `WAYBACK_ACCESS_KEY`, `WAYBACK_SECRET_KEY`.

**Posters:**

- Client: file pick, drag-and-drop and paste (Ctrl+V, long-press paste) into one drop zone; re-encode to WebP on a canvas (this drops EXIF/metadata), hash with `crypto.subtle.digest("SHA-256")`, upload with the article link.
- Worker: re-hash, reject duplicates, store at `posters/<hash>.webp`, record outlet, original link and hash in `evidence`. Serve through a resource route `/posters/:hash` with long cache headers.
- Each poster shows outlet name, original link and a takedown link (the link target is built in step 8).

**Wayback:**

- `normalise-url.server.ts` (strip tracking params, AMP and mobile variants); unique index on the normalised URL. Reused by step 3's duplicate check.
- On saving any article, document or YouTube link, enqueue it. The consumer calls SPN2 `POST /save` with `Authorization: LOW <access>:<secret>`, stores the job ID, respects ~6 captures/minute, retries failures.
- Cron polls `/save/status/<job_id>` for pending jobs and fills the snapshot URL and archive status.
- Official-document PDFs are also stored in R2 (the plan says "archived and stored").
- YouTube: oEmbed for title, channel and thumbnail.

**Verified rule:** an entry shows the Verified badge only when approved **and** at least one article or document has a snapshot.

**Skills:** react-router (`how-to/file-uploads.md`, `how-to/resource-routes.md`, `how-to/headers.md`); modern-web-guidance: `"drag and drop"`, `"rich media picker"`, `"paste image from clipboard"`, `"image format conversion"`, `"progress"`; Cloudflare docs: R2, Queues (retries, concurrency), Cron Triggers; security-review (uploads).

**Tests:** URL normalisation cases, poster dedupe by hash, Verified rule.

**Done when:** pasting the same poster twice is refused; a new article link reaches `archived` status through the queue and cron in local dev (with a mocked SPN2) and against the real API once.

### Step 3 — Gemini summary, metadata, duplicates and mismatch checks

**Goal:** paste a link, get a pre-filled entry and duplicate suggestions to review.

- Vars: `GEMINI_MODEL=gemini-3.8-flash`, `GEMINI_FALLBACK_MODEL=gemini-4-carbon` (Argon is retired on 15 Dec 2026). Secret: `GEMINI_API_KEY`.
- `fetch-article.server.ts`: fetch the page, extract text and Open Graph data with `HTMLRewriter`; if the site blocks the fetch, the form accepts pasted article text.
- `gemini.server.ts`: one `generateContent` call with `responseMimeType: "application/json"` and the JSON schema from the plan (generated from the zod schema), no temperature (Gemini 3+ default) and `thinkingLevel: "low"`. Poster images go in as inline image parts.
- `validate-extraction.server.ts`: the plan's checks — real dates, districts/departments/categories from the fixed lists, numeric harm figures, every name appears in the article text, `summary_ml` is in Malayalam script, `state_responsible` false ⇒ rejected unless a state department also failed. Retry once, then escalate to the fallback model.
- Duplicates: (1) normalised URL match, (2) candidates in same district and category within ±7 days ranked by embedding similarity on summary + fingerprint (plus `name_key` match from step 4), (3) Gemini judges the top 3: same / follow-up / different. Non-incident types match by identity (project name, promise, order number, report and paragraph). "Kerala" and "Keralam" are treated as the same.
- Review screen: Gemini's fields pre-filled and editable, duplicate candidates with "Add as evidence to existing entry" and "Save as update", poster/video mismatch flags. A person confirms every merge.
- `review_corrections` table: every field a reviewer changes from Gemini's value is logged (the quality log).
- Tables: `embeddings` (incident ID, model, vector blob).

**Skills:** react-router (`how-to/fetchers.md`, `start/framework/pending-ui.md`, `how-to/suspense.md` for long calls); modern-web-guidance: `"accessible generated content"`, `"dialog"` (merge confirmation), `"progress"` / `"spinner"`; Cloudflare docs: Workers AI embeddings; security-review (untrusted article text in prompts, SSRF on fetched URLs).

**Tests:** validation rejects a non-Malayalam `summary_ml`, a name not in the article, an unknown district; escalation path with a mocked API.

**Done when:** a real Kerala news link produces a valid, reviewable draft in under ~15 s; a repeat of a known story is offered as a merge.

### Step 4 — Private name storage and visibility rules (done)

**As built:** the encryption primitives are `app/lib/server/name-cipher.server.ts` (not under `private/`, because the public query decrypts showable names with them; they read no tables); `private/people.server.ts` holds every admin read and write. Gemini also returns `name_english`, the key's source. The name key folds common romanised spellings (ee/i, oo/u, th/t, doubled letters…), drops titles and puts initials last, so "rajeev k", "Rajiv K." and "K. Rajeev" match. A protected person's name key goes into `protected_name_keys` once their entry is saved, and that name is then private everywhere, so deleting and re-adding a person can't reveal it. Names may not appear in headlines or summaries (Gemini's answer fails the check; the entry page warns about hand-written text), so a database dump holds no plaintext name. Accused people and beneficiaries are always "alleged" for now; step 6's case stages can lift that. The "Request removal" link itself goes on step 5's entry pages, pointing at `/legal#removal` until step 8's form.

**Goal:** names are stored encrypted, shown only when allowed, and protected names can never be shown.

- Migration: `people_private` (incident ID, role, age, gender, `name_encrypted`, `name_key`, `named_in_source`, `is_minor`, `sexual_offence`, `name_visibility`) with a CHECK constraint that `is_minor` or `sexual_offence` forces `name_visibility = 'private'`.
- `app/lib/server/private/names.server.ts`: AES-GCM encrypt/decrypt with WebCrypto (`NAME_ENC_KEY` secret); `name_key` = HMAC-SHA256 of the normalised English spelling (`NAME_HMAC_KEY`, a separate secret).
- `name-visibility.server.ts`: the plan's visibility table as one function; admin can switch public → private, never protected → public.
- Public display: name as printed with "as reported by [outlet]", "alleged" wording for accused and beneficiaries, role/age/place otherwise.
- Names stay out of logs, error messages, exports and `audit_log` diffs (store "name changed", not the name).
- "Request removal" link on each entry, writing to `removal_requests` (form and Turnstile come in step 8).

**Skills:** Cloudflare docs (Workers WebCrypto); security-review.

**Tests:** minor and sexual-offence names never become public through any path; HMAC key normalisation ("rajeev k" / "rajiv k"); no public loader imports `private/` (a simple test that greps the route modules).

**Done when:** the tests above pass and a database dump shows no plaintext names.

### Step 5 — Public category pages, entry pages and search

**Goal:** verified entries are readable by the public.

- Routes: `/entries/:slug`, `/categories/:slug` (every entry tagged), `/departments/:slug`, `/districts/:slug`, `/search`, and a latest-entries list on the dashboard (`/`), not a separate home page.
- Entry page: headline, summary, entry type, dates, Background note, department and "Minister in charge of the department", evidence with articles first and videos/posters marked supporting, Wayback links, Verified badge, government response, allegation labels, disputed/corrected/retracted notes, updates timeline, Request removal link.
- Search: D1 FTS5 table over headlines and summaries (EN and ML), query normalised for Kerala/Keralam; filters via `<Form method="get">` so URLs are shareable.
- Caching: `Cache-Control` on public loaders; purge or short TTL when an entry is approved.
- `lang="ml"` on every Malayalam fragment.

**UI components** (free tier, from the [audit](#boardui-free-tier-audit)): `breadcrumb`, `pagination` (real `?page=` links), `search-field`, `tag-group` (filter chips), `divider` and `drawer` (mobile filters) via `npx boardui@latest add`; badges, tabs and table already installed. Card, empty state and timeline (updates) are plain semantic markup (`<article>`, `<ol>`) with tokens; evidence and update lists that open in place use native `<details>`. Page transitions: CSS view transitions only (decisions table).

**Optional decision (frontend-design pass):** compare the current Malayalam font (Noto Sans Malayalam) with Anek Malayalam and Manjari (both OFL, self-hosted the same way) on real headlines and summaries; switch only if one reads clearly better.

**Skills:** react-router (`start/framework/data-loading.md`, `how-to/search-params.md`, `how-to/meta.md`, `how-to/headers.md`, `how-to/status.md`); frontend-design; modern-web-guidance: `"card"`, `"breadcrumbs"`, `"responsive data table"`, `"navigation drawer"`, `"optimize image priority"`, `"lazy load images"`, `"single line overflow"`, `"cross document view transitions"`; design:accessibility-review.

**Done when:** an approved entry appears on its category, department and district pages and in search; drafts and pending entries return 404 publicly.

### Step 6 — Corruption stages, favouritism, wasteful spending, state finances

**Goal:** the special categories carry their own fields, stages and views.

- Corruption: case stage on `updates` (allegation → inquiry → FIR → chargesheet → verdict); entry shows its current stage; "accused"/"alleged" wording until a court decides.
- Favouritism & Nepotism with the Backdoor appointments sub-type: its fields from the plan as category field definitions; follow-ups (cancellation, court challenge, regularisation, rank-list complaints) as updates.
- Wasteful Spending: item, ₹, sanction order number and date, approved by, office.
- State Finances: `indicators` table (name, value, unit, date, document link, publisher); hand-entered admin form; where publishers disagree, both readings shown. "Fiscal stress" tag on normal incidents.
- Public section pages for each.

**UI components:** debt-over-time and two-publisher figures use the Recharts wrapper (decisions table; this step adds `recharts` and `app/components/base/chart/chart.tsx`); indicator and spending tables use the free BoardUI `table` (installed); case stages are a plain `<ol>` timeline; the corruption stage view is a ranked horizontal bar.

**Skills:** react-router; dataviz (debt figures over time); modern-web-guidance: `"responsive data table"`, `"tabs"`.

**Done when:** a corruption entry moves through stages via updates; a debt figure shows two publishers' values side by side.

### Step 7 — Dashboard

The dashboard is already the home page (`/`), built ahead of time with empty figures in `app/routes/public/home.tsx` and `app/lib/server/dashboard.server.ts`. This step replaces the empty data with real queries and adds the charts and filters.

**Goal:** every number is a query over verified, non-retracted incidents, and links to the entries behind it.

- `dashboard.server.ts`: harm totals; counts by primary category, department, district, minister, entry type; monthly trend; response rate; outcome by department; corruption ₹ by department and cases by stage (ranked horizontal bar, not a funnel); favouritism by type and link; wasteful spending by item and office; promise and project trackers; repeat offenders. Disputed entries counted and marked.
- Filters (category, department, district, date range, entry type, minister, agency, statewide) in the URL; each figure links to `/search?…` with the same filters.
- District view: ranking first; a Kerala district map only once a properly licensed boundary file is chosen.
- Cache aggregates (Cache API, short TTL) since they change only on approval.

**UI components:** charts through the Recharts wrapper from step 6, lazy-loaded, with headline numbers server-rendered as text; the district map with ECharts only once a boundary file is licensed; NumberFlow on KPI numbers (off under reduced motion), `tabular-nums` everywhere (all in the decisions table). Stat tiles stay plain markup + tokens, as already built. Filters: free `drawer` on mobile, `tag-group`, the installed select, combobox and date picker; `skeleton` while charts load; `tooltip` / `popover` for figure details; tabs installed.

**Skills:** dataviz (required before any chart); react-router (`how-to/search-params.md`, `how-to/optimize-revalidation.md`); modern-web-guidance: `"size aware styling"` (container queries), `"defer rendering heavy content"`, `"responsive data table"`, `"position aware tooltips"`, `"reduced motion"`; design:accessibility-review.

**Tests:** a retracted entry is excluded from every total; a multi-category entry counts once by primary category.

**Done when:** totals match a hand count on seed data and every number clicks through to matching entries.

### Step 8 — Language modes, WhatsApp previews, disclaimer and legal page

- Language: Auto (default), English, Malayalam, stored in a cookie (`createCookie`) read in the root loader; `lang` on `<html>` and on mixed fragments; strings in `app/i18n/en.json` and `ml.json`; category names from the database; `DirectionProvider` locale `en-IN` / `ml-IN`.
- Open Graph and Twitter tags via `meta` with absolute URLs: entry headline, summary, poster image (credited) or a pre-made per-category image in `public/og/`.
- `/legal` page (disclaimer, copyright and fair dealing, corrections and takedown with response time, privacy policy under the DPDP Act, visitor data); footer small text links to About, What gets recorded, Disclaimer and Legal and privacy (no disclaimer text printed on pages); contact / correction / name-removal form writing to `removal_requests` with Turnstile (`TURNSTILE_SECRET_KEY` secret, site key as var).
- Cloudflare Web Analytics only; no cookies besides the language preference.
- The language picker uses the free `select` or `segmented-control` already installed.

**Skills:** react-router (`how-to/meta.md`, `explanation/sessions-and-cookies.md`); modern-web-guidance: `"select menu interaction"` (language picker), `"privacy"`, `"secure external subresources"`, `"accessible error announcement"`; design:accessibility-review. Legal text goes to a lawyer before launch.

**Done when:** a shared entry link shows the right title, summary and image in a WhatsApp preview; Malayalam mode renders cleanly; the contact form is protected by Turnstile.

### Step 9 — Volunteer roles, share-to-app PWA, bulk import, then backfill

- Roles table (email → `admin | approver | contributor`), checked in admin middleware; contributors edit drafts, approvers publish, admin manages categories, merges and names. All already audited.
- PWA for `/admin` only: web app manifest with a `share_target` (POST, multipart, accepts URLs and images) landing in the add form; minimal service worker.
- Bulk import: paste many links → `ingest` queue → Gemini (Batch API at half price for the backfill, polled by cron) → review list.
- Run the May–Dec 2026 backfill through it.

**Skills:** react-router (`how-to/resource-routes.md` for the manifest); modern-web-guidance: `"install web app"`, `"share target"`; Cloudflare docs: Queues.

**Done when:** a link shared from a phone opens a pre-filled draft; 50 links imported at once land in the review list.

### Step 10 — Institution, scheme and court-case pages; indicators; extra filters

- Tables and pages: `institutions`, `schemes` (target, delivered, waiting), `court_cases` (orders, compliance), each listing every linked entry; "court orders not complied with" view.
- Official indicators (vacancies, road deaths, rabies deaths, power shortfall, applicants waiting) charted over time with sources, kept separate from incident counts.
- Affected-group and season filters across search and dashboard.
- Indicator charts use the Recharts wrapper from step 6; sortable tables use the free BoardUI `table`; scheme target vs delivered uses the free `meter`.

**Skills:** dataviz; react-router; modern-web-guidance: `"responsive data table"`, `"sortable table"`.

## Before launch

Work through the plan's **Before launch** checklist, then:

- Run predeploy-check, security-review and design:accessibility-review on the whole site.
- Confirm all secrets exist as Worker secrets and none are in `wrangler.jsonc`, `.dev.vars.example` or git history.
- Confirm the Cloudflare and Gemini accounts and the domain registration don't identify the team.
- Deploy only when the user asks (`npm run deploy`).
