# Kerala Log

A public, sourced record of governance failures under the current Kerala government (UDF, in office since May 2026). Entries are grouped by category and government department, each backed by an archived news report or official document, with a dashboard on top.

- What the site is, its inclusion rules and features: [README.md](README.md)
- The full design (data model, Gemini output, evidence rules, legal checklist): [Kerala Log — Project Plan.md](Kerala%20Log%20%E2%80%94%20Project%20Plan.md)

Read the plan's relevant section before building a feature; it is the source of truth for scope and naming.

## UI rules

@AGENTS.md

Paths in those rules are relative to `app/`: components live in `app/components/`, and `@/` maps to `app/` (see `boardui.json` and `tsconfig.cloudflare.json`). `.cursor/rules/boardui.mdc` holds the same rules for Cursor; keep the two in step if either changes.

## Stack

- React Router v8 in framework mode, SSR on, running on Cloudflare Workers (`workers/app.ts`, `wrangler.jsonc`) through `@cloudflare/vite-plugin`.
- React 19, Tailwind CSS v4, BoardUI components, `react-aria-components`, `@remixicon/react`.
- Worker bindings are read with `import { env } from "cloudflare:workers"`. Types for them come from `wrangler types` into `worker-configuration.d.ts` (generated, git-ignored).
- Planned, not yet wired up: D1 (database), R2 (posters), Queues and Cron Triggers (Wayback archiving), Cloudflare Access (admin and volunteer logins), Turnstile, Gemini API, Wayback Machine SPN2 API, YouTube oEmbed.
- Browser target: Baseline 2024.

## Commands

| Task | Command |
| --- | --- |
| Dev server (port 5173) | `npm run dev` |
| Type check (also regenerates Worker and route types) | `npm run typecheck` |
| Production build | `npm run build` |
| Regenerate Worker types after editing `wrangler.jsonc` | `npm run cf-typegen` |
| Deploy | `npm run deploy` (only when the user asks) |

There are no tests or linter yet. Run `npm run typecheck` after code changes.

## Layout

```
app/
  root.tsx          HTML shell, fonts, error boundary
  routes.ts         route table
  routes/           route modules (home.tsx is still the starter page)
  components/base/  BoardUI components (only buttons so far)
  styles/           BoardUI theme.css, typography.css, globals.css
  utils/            cx(), directional-icon, use-dismiss-on-outside-press
  welcome/          React Router starter screen, to be replaced
workers/app.ts      Worker entry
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
- Never show names of minors or sexual-offence victims. Stored names are encrypted.
- Secrets (Gemini key, Wayback keys, name-encryption key) live only as Worker secrets, never in code, `wrangler.jsonc` `vars`, or committed `.dev.vars`.

## Current status

- Scaffold only: React Router + Cloudflare starter with BoardUI foundations installed. No database, bindings or real pages yet.
- Next up is build-order step 1 in the plan: inclusion policy, D1 schema (categories, departments, agencies, ministers, entry types) and the entry form with evidence rules.

## Keeping this file current

Update this file in the same change whenever any of these happen:

- A command, script, dependency or Cloudflare binding is added, removed or renamed.
- The folder layout changes, or a new BoardUI component, route group or shared utility becomes something future work should know about.
- A build-order step is finished or started (update "Current status").
- The user states a project-wide rule or preference.

Keep it short: describe what is true now, link to the plan instead of copying it, and remove anything that has gone stale.
