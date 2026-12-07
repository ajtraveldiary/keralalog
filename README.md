# Kerala Log

*where the system failed*

Kerala Log is a public, sourced record of governance failures under the current Kerala government (UDF, in office since May 2026). Entries are organised by category and government department. Each one is backed by an archived news report or official document, and a dashboard shows where the system fails most.

> **Status:** early build. The admin side works locally: sign-in through Cloudflare Access, the entry form with evidence rules, the review workflow, outlet poster uploads, Wayback Machine archiving of every source link, AI summaries from a pasted link, and encrypted storage of the names sources print. The public entry pages come next. The full design is in [Kerala Log — Project Plan](Kerala%20Log%20%E2%80%94%20Project%20Plan.md), and the build order in [BUILD-PLAN.md](BUILD-PLAN.md).

## What it is

- A category-wise collection of news, not an opinion site. Each entry records what was reported, who reported it, and what the government said or did in response.
- Limited to failures where the **Kerala state government** is responsible: its departments, directorates, and state-owned companies and boards.
- Every entry links to at least one news article or official document, archived on the Wayback Machine.

## What it is not

- Not a poster generator. Posters come from news outlets and are uploaded unchanged, with credit.
- Not a place for ministers' gaffes, political rows or isolated crimes with no public-service failure.
- Not a finding of guilt. Allegations are labelled as allegations until a court or official finding.

## Inclusion rules

An entry is included only if it meets at least one of these:

1. **Service failed or denied:** a public service people are entitled to failed, was denied or was unreasonably delayed.
2. **Public money lost or misused:** loss, waste, fraud or corruption involving public funds.
3. **Legal duty not met:** a duty under law, a court order or an official standard was not met.
4. **Promise not delivered:** a manifesto, budget or official commitment missed its deadline or was dropped.
5. **Harm from a decision or neglect:** people were harmed by a government decision, or by a known risk left unaddressed.
6. **Unfair favour:** an appointment, contract, land, funds or exemption given to someone linked to the ruling front outside a fair process.
7. **Wasteful spending:** public money spent on luxury or non-essential items for ministers or officials.

## How an entry is made

1. A link (or an outlet's poster with its article link) is added.
2. Gemini reads the article and returns a short summary in English and Malayalam, plus structured metadata: entry type, categories, departments, districts, dates and harm figures.
3. Possible duplicates are found and shown for review.
4. A person approves, edits or merges the entry. Nothing goes public without human approval.
5. Every link is queued for Wayback Machine archiving. An entry shows a **Verified** badge only once its source is archived.

## Main features

- **Entry types:** incidents, ongoing issues, policy decisions, broken promises, delayed projects and official findings (CAG, High Court, Lokayukta and others).
- **Categories and departments:** flexible, admin-editable categories (Health, Corruption, Wasteful Spending, Favouritism & Nepotism, and more) plus the fixed list of 50 Secretariat departments, with the minister in charge filled in automatically.
- **Evidence rules:** news articles and official documents are primary proof; YouTube videos and posters are only supporting evidence.
- **Corruption case stages:** from allegation to chargesheet to verdict, tracked as linked updates.
- **State finances:** official debt figures over time, each with its source and publisher.
- **Dashboard:** harm totals, counts by category, department, district and minister, monthly trends, response rates, and promise and project trackers. Every number is a database query that links to the entries behind it.
- **Languages:** English, Malayalam, and a default mixed mode.
- **Privacy:** names of minors and sexual-offence victims are never shown. Stored names are encrypted, and anyone can request a name be removed.

## Tech stack

| Part | Use |
| --- | --- |
| Cloudflare Workers | Website and API |
| Cloudflare D1 | Database |
| Cloudflare R2 | Uploaded posters |
| Cloudflare Queues and Cron Triggers | Wayback archiving and retries |
| Cloudflare Access | Logins for admins and volunteers |
| Cloudflare Turnstile | Bot protection on the contact form |
| Gemini API | Summaries, metadata, poster reading, duplicate checks |
| Wayback Machine SPN2 API | Archiving every source link |
| YouTube oEmbed | Video titles and thumbnails |

## Build order

1. Inclusion policy, database and entry form with evidence rules
2. Poster upload and Wayback archiving queue
3. Gemini summaries, metadata and duplicate detection
4. Private name storage and visibility rules
5. Public category pages, entry pages and search
6. Corruption, favouritism, wasteful spending and state finance sections
7. Dashboard
8. Language modes, WhatsApp share previews and legal page
9. Volunteer roles, share-to-app PWA and bulk import, then the May 2026 backfill
10. Institution, scheme and court-case pages, official indicators, and extra filters

## Corrections and takedowns

Once the site is live, a contact address in the footer will handle corrections, name-removal and takedown requests.

## Disclaimer

Kerala Log only collects publicly reported news and official documents. Every entry links to its original source, and content and posters belong to their outlets. The site is not affiliated with any government body. Inclusion is not a finding of guilt.
