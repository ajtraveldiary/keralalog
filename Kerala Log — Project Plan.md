# Kerala Log — Project Plan

Dec 7, 2026

## Purpose and scope

A public website that collects news reports of governance failures by the current Kerala government (UDF, in office since May 2026), organised by category and department. Every entry is backed by an archived news source or official document, and a dashboard tracks where the system fails most.

- **Name (working):** **Kerala Log**, with the tagline *where the system failed*. The tagline appears with the name everywhere (header, browser title, WhatsApp previews), because the name alone doesn’t say what the site is. keralalog.com, keralalog.in and keralalog.org were all available on 7 Dec 2026; register with domain privacy on.
- **Covers:** the current UDF government (2026 onwards) only.
- **What it is:** a sourced, category-wise repository of news, not an opinion site. Entries record what was reported, by whom, and what the government said or did in response.
- **What it is not:** a poster generator. Posters come from news outlets and are uploaded as they are.
- **Status:** planning. An empty Sheets tracker (Kerala Governance Failures Tracker, 2026–) was created earlier and can be deleted or reused.
- **Run by:** an anonymous team for now; a named organisation can be added later.
- **Start date:** entries from the day the UDF government took office (May 2026); news since then is backfilled at launch.
- **Sources:** any news outlet counts, including party-owned papers and channels, treated like any other source.
- **Government replies:** no reply form. The government response field is filled only from news reports and official documents.

## Inclusion policy

An entry is included only if it meets at least one written rule; ministers’ gaffes, political rows and isolated crimes with no public-service failure are left out. Gemini checks each submission against the rules and names the one that applies; a person confirms.

1. **Service failed or denied:** a public service people are entitled to failed, was denied or was unreasonably delayed.
2. **Public money lost or misused:** loss, waste, fraud or corruption involving public funds or public bodies.
3. **Legal duty not met:** the government or its agencies failed a duty under law, a court order or an official standard.
4. **Promise not delivered:** a stated government commitment (manifesto, budget, official announcement) missed its deadline or was dropped.
5. **Harm from a decision or neglect:** people were harmed by a government decision, or by a known risk the government didn’t act on.
6. **Unfair favour:** an appointment, contract, land, funds, posting or exemption given to someone linked to the ruling front, a minister or a senior official, outside a fair or normal process.
7. **Wasteful spending:** public money spent on luxury or non-essential items for ministers, the CM or officials (helicopter hire, new cars, residence renovation, hospitality bills, publicity events).

Every rule applies only where the Kerala state government is responsible (see Responsibility: department and minister). Gemini also returns `state_responsible`; entries where it is false are rejected unless a state department also failed.

### Tenure rule

- Each entry records the **cause date** (when the decision or neglect began) and the **incident date** (when the harm happened or was reported).
- An entry counts for the current government if the incident happened on or after it took office (May 2026), or if it continued a failure the current government had the power to fix and didn’t.
- When the cause began under an earlier government, the entry says so in a “Background” note, so readers can judge responsibility fairly.

## Categories and departments

Entries are classified two ways: by **Category** (വിഭാഗം), which is flexible, and by **Department**, which is the fixed list of 50 government departments.

### Categories

- Stored in an admin-editable table: name (English and Malayalam), colour, icon, display order. Add, rename or merge without code changes.
- An entry can carry several categories (a bribe at a hospital = Corruption + Health). One is marked **primary**; dashboard totals count each incident once, by its primary category.
- Each category can define extra form fields, stored as JSON per entry, so a new category needs no database migration.

| Category | Extra fields |
| --- | --- |
| Corruption (അഴിമതി) | Case stage, ₹ involved, investigating agency, accused officials |
| Favouritism & Nepotism (സ്വജനപക്ഷപാതം) | Beneficiary and their link to the ruling front or a minister (relative, party office-bearer, associate), favour type (job appointment, see Backdoor appointments below; contract, land, funds, transfer or posting, case withdrawn, rule exemption), ₹ value, rule or process bypassed, who granted it |
| Wasteful Spending (ധൂർത്ത്) | Item (helicopter hire, new vehicles, residence renovation, travel, hospitality, events and ads), ₹ spent, sanction order number and date, approved by, beneficiary office (minister, CM, officials) |
| Debt & State Finances (കടം) | Fiscal figure, document source, publisher of the figure |
| Health | Institution, treatment type |
| Education | — |
| Jobs | — |
| Welfare | — |
| Food & Rations | — |
| Local Self Government (state department failures only) | — |
| Roads & Transport | — |
| Power & Water | — |
| Law & Order | — |
| Environment & Disasters | — |
| Agriculture & Fisheries | — |
| Housing | — |
| Others | — |

Added after the news research: **Public Safety** (stray dogs and rabies, wildlife attacks, unsafe buildings, road safety; extra fields: hazard type, compensation pending) and **Transparency & Accountability** (gag orders, information withheld, RTI refused, data hidden or contradicted). **Jobs** also covers PSC (extra fields: rank list number, expiry date, vacancies reported).

### Backdoor appointments (പിൻവാതിൽ നിയമനം / ബന്ധുനിയമനം)

A sub-type of Favouritism & Nepotism for jobs given to ruling-front (currently UDF) leaders, party workers, or relatives of ministers and leaders, outside the normal recruitment route.

- **Covers:** posts in departments, state companies and boards, universities, co-operative institutions under state control, and ministers’ personal staff.
- **Route bypassed:** PSC, Employment Exchange, or an open selection; includes contract, temporary, daily-wage, deputation and re-employment appointments.
- **Fields:** post and organisation, appointee and their link (relative of whom, party position), appointment route, salary or honorarium where reported, whether a PSC rank list existed for that post, order number and date, who approved it.
- **Follow-ups:** cancellation, court challenge, regularisation, or PSC rank-list holders’ complaints are added as linked updates on the same entry.
- **Wording:** “alleged backdoor appointment” until an official finding or court order confirms it.

### Departments (50 Secretariat departments, grouped)

Every entry names at least one department, so “which department fails most” works whatever categories exist. Source: [Wikipedia list of Kerala government departments](https://en.wikipedia.org/wiki/List_of_departments_and_agencies_of_the_Government_of_Kerala); check against kerala.gov.in for any renaming since May 2026.

| Group | Departments |
| --- | --- |
| Education | General Education; Higher Education |
| Jobs and employment | Labour and Skills; Personnel and Administrative Reforms (with Kerala PSC as a separate body); Electronics and IT; NORKA |
| Health | Health and Family Welfare; AYUSH |
| Agriculture and allied | Agriculture Development and Farmers Welfare; Animal Husbandry; Dairy Development; Fisheries and Ports |
| Food and consumers | Food and Civil Supplies; Consumer Affairs |
| Welfare and social justice | Social Justice; Women and Child Development; Senior Citizens Welfare; SC/ST Development; Backward Communities Development; Minority Welfare; Sainik Welfare |
| Local governance and housing | Local Self Government; Housing |
| Infrastructure and utilities | Public Works; Power; Water Resources; Transport; Coastal Shipping and Inland Navigation |
| Economy, industry and tourism | Industries and Commerce; Tourism; Co-operation; Science and Technology |
| Finance and revenue | Finance; Taxes; Revenue; Planning and Economic Affairs; Programme Implementation, Evaluation and Monitoring; Public Procurement Advisory |
| Law, order and justice | Home; Vigilance; Law |
| Environment and disasters | Environment; Forests and Wildlife; Disaster Management |
| Culture, sports and information | Cultural Affairs; Sports and Youth Affairs; Information and Public Relations |
| Core administration | General Administration; Parliamentary Affairs |
| Democracy | Election |

## Entry types, responsibility and location

Every entry has an **entry type**, the **state department and minister in charge**, and one or more locations, so systemic problems, policies and promises fit as well as single incidents.

### Entry types

Each type has its own form fields and its own way of finding duplicates.

| Entry type | Example | Extra fields |
| --- | --- | --- |
| Incident | Patient dies after treatment delay | Incident date, place, harm figures |
| Ongoing issue | Ration shops without rice for months; vacant doctor posts | Start date, open/resolved, people affected (estimate) |
| Policy decision | Scheme cut, fee hike, harmful order | Order or announcement date, order number, who is affected |
| Broken promise | Manifesto guarantee not delivered | Promise text, source, deadline, current status |
| Delayed project | Bridge or hospital block years late | Sanctioned date, original deadline, cost overrun, current status |
| Official finding | CAG report, High Court remarks, Human Rights Commission or Lokayukta order | Issuing body, document number, date, finding |

### Responsibility: department and minister

- **State government only:** the tracker covers failures where the Kerala state government is responsible: its departments, directorates, and state-owned companies and boards. Failures of panchayats, municipalities or the central government are left out, unless a state department also failed (for example, state funds not released or a state approval left pending).
- **Department:** one or more of the 50 departments; required on every entry.
- **Agency:** the state body involved (KSEB, KSRTC, Kerala Water Authority, Supplyco, KIIFB, state universities, and others), linked to its parent department.
- **Minister in charge:** filled automatically by the Worker from a **ministers** table that maps each department to its minister (including the Chief Minister for portfolios the CM holds) by date range, using the incident date. Gemini never guesses the minister.
- **Wording:** shown as “Minister in charge of the department”, meaning portfolio responsibility, not personal wrongdoing. A personal allegation against a minister is recorded only when the source reports it, with “alleged” wording.
- **Earlier causes:** the ministers table can also hold earlier governments’ portfolios, so a Background note can name who held the department when the cause began.

### Location

- One or more districts, or **Statewide**.
- Place and institution as free text.

## Entries and evidence

Every entry must have at least one news article link or official document. Videos and posters are supporting evidence only, because they can be deleted or edited.

### What an entry holds

- Entry type, inclusion rule met, department, minister in charge, agency
- Categories (one primary), department(s), district(s) or Statewide, place, institution
- Cause date and incident date
- Short story-style summary (generated, then reviewed), plus a Background note where the cause predates this government
- Evidence: one or more links, documents and posters, each with its own Wayback snapshot
- Harm measures (see below)
- Government response or action taken, if reported
- People involved (see People and names)
- Outcome status and accuracy status (see below)
- Workflow status: draft, needs article, pending review, verified

### Evidence rules

| Evidence type | Rule |
| --- | --- |
| News article | Primary proof. Archived to the Wayback Machine. |
| Official document | Primary proof, often stronger than news: court orders, CAG reports, government orders, Human Rights Commission or Lokayukta orders, RTI replies. The PDF is archived and stored. |
| YouTube video | Allowed only with an article or official document. The form shows a required “Add supporting news article” field; the Worker API enforces the same rule. |
| Outlet poster | Allowed only with an article or official document. Uploaded as made by the outlet, never generated. |

- With no written article yet, an entry is saved as a draft marked **Needs article**. Drafts never go public and never count on the dashboard.
- An entry shows a **Verified** badge only after its article or official document is archived.
- On the public page the article is listed first; videos and posters appear as supporting material. If a video is later deleted, the entry still stands on the archived article.

### Poster uploads

- Add by file pick, drag-and-drop, or clipboard paste (Ctrl+V, or long-press paste on phones).
- The browser compresses each image to WebP and strips its metadata before upload; it is stored in R2 with a hash so the same image cannot be added twice.
- Gemini reads the poster text (headline, outlet, date) to pre-fill the form and flags a poster that doesn’t match the article.
- Each poster shows the outlet’s name and a link to the original, plus a takedown/contact link.

### Wayback Machine archiving

- Every link (article, official document and YouTube) goes into a queue that calls the Save Page Now 2 (SPN2) API, authenticated with S3-style keys from an archive.org account.
- New captures can take about 12 hours to appear, so the job ID is stored and a cron job fills in the snapshot link later.
- Authenticated captures are limited to roughly 6 per minute, so the queue sends them one at a time and retries failures.
- For YouTube, only the page is archived, not the video; the title and description are also saved in the database.

Sources: [SPN2 API docs](https://docs.google.com/document/d/1Nsv52MvSjbLb2PCpHlat0gkzw0EvtSgpKHu4mk0MnrA/mobilebasic), [savepagenow rate limits](https://palewi.re/docs/savepagenow/index.html).

### Harm measures

All optional; Gemini fills what the source states and leaves the rest blank.

- Deaths, injuries, people affected
- ₹ lost or misused, ₹ pending or owed
- Months delayed
- Area or crops lost (hectares), animals lost
- Other harm (free text)
- Posts sanctioned vs filled (staff shortages)
- Service suspended or reduced (what, and since when)
- Outage duration (hours or days) and wards or panchayats affected
- Beneficiaries affected, compensation pending
- Affected group: patients, students, pensioners, tribal, SC/ST, elderly, children, women, farmers, fishers, workers

### Outcome and accuracy status

| Field | Values |
| --- | --- |
| Outcome | Open; action taken; resolved |
| Accuracy | Reported; disputed by government; corrected; retracted |

- An entry whose story is later shown to be false stays on the site with a retraction note but is removed from every dashboard count.
- A government denial is recorded with its source as “disputed by government”; it does not remove the entry.

## Gemini processing

Gemini does one structured step per submission: it reads the article (plus any poster or video description) and returns a short story-style summary, the entry’s metadata, and the details used to find duplicates. A person approves every entry before it goes public.

### Output (structured JSON output, so it is always valid)

```json
{
  "summary_en": "≤60 words, story style",
  "summary_ml": "same, in Malayalam",
  "headline_en": "",
  "language": "ml | en",
  "entry_type": "incident | ongoing_issue | policy_decision | broken_promise | delayed_project | official_finding",
  "inclusion_rule": "service_failed | money_lost | legal_duty | promise | harm_from_decision | unfair_favour | wasteful_spending",
  "state_responsible": true,
  "agencies": [{ "name": "", "role_in_failure": "" }],
  "cause": "",
  "institution_type": "hospital | school | office | other",
  "scheme": "",
  "court_case": { "court": "", "case_no": "", "order_complied": null },
  "affected_groups": ["patients"],
  "service": { "posts_sanctioned": null, "posts_filled": null, "suspended": "", "outage_hours": null, "areas_affected": [] },
  "political_allegation_only": false,
  "season": "monsoon | summer | school_reopening | festival | none",
  "cause_date": "2025-06-01",
  "incident_date": "2026-11-18",
  "reported_date": "2026-11-19",
  "districts": ["Kollam"],
  "statewide": false,
  "place": "Karunagappally",
  "institution": "Taluk Hospital, Karunagappally",
  "categories": ["Health"],
  "primary_category": "Health",
  "departments": ["Health & Family Welfare"],
  "incident_type": "treatment delay",
  "harm": { "deaths": 1, "injuries": 0, "people_affected": 1,
            "rupees_lost": null, "rupees_pending": null, "months_delayed": null,
            "area_hectares": null, "animals": null, "other": "" },
  "people": [{ "role": "patient", "age": 62, "gender": "M",
              "named_in_source": true, "is_minor": false,
              "sexual_offence": false, "name_as_printed": "" }],
  "officials_named": ["DMO Kollam"],
  "govt_response": "Inquiry ordered",
  "govt_disputes": false,
  "type_fields": {},
  "category_fields": {},
  "fingerprint": "kollam|karunagappally|taluk-hospital|treatment-delay|2026-11-18|1-death"
}
```

### Summary rules (prompt)

- 2–3 sentences, at most about 60 words.
- Open with the person affected and what happened to them, then the failure, then the outcome.
- Facts from the article only: no added emotions, quotes or blame the article doesn’t contain.
- Every summary is written in both English and Malayalam, whatever the article's language.
- Never guess or fill in a name the article doesn’t print.

### Duplicate detection

1. **Same link:** normalise each URL (strip tracking parameters, AMP and mobile variants) and reject it if already stored.
2. **Candidate search:** query incidents in the same district and category within ±7 days; rank by embedding similarity on summary and fingerprint, plus an exact match on a person’s name key (see People and names).
3. **Gemini judgment:** show Gemini the new article and the top 3 candidates; it answers *same incident*, *follow-up* or *different*, with a one-line reason.

- **Same incident:** the form offers “Add as evidence to existing entry”, so the dashboard counts it once.
- **Follow-up** (inquiry report, compensation, arrest, case stage change): saved as a linked update and shown on the original entry’s timeline.
- A person confirms every merge; Gemini only suggests.

* **Non-incident types:** duplicates are matched by identity rather than date and place: the same project name, the same promise, the same order number, or the same report and paragraph. A new report on a known ongoing issue is added as an update, not a new entry.

### Other checks

- A YouTube video or poster that doesn’t match its article (date, place, incident) is flagged for review.
- The Gemini key is a Worker secret, never in front-end code.

### Model choice and cost

Use **Gemini 3.8 Flash** (`gemini-3.8-flash`) for every step. It is the newest Flash model and costs the same as the older 3.6 Flash. Results that fail validation twice escalate to **Gemini 4 Argon**. No model is 100% reliable on its own; reliability comes from the checks around it.

| Model | Role | Price per 1M tokens (input / output) |
| --- | --- | --- |
| Gemini 3.8 Flash | Default: summaries (EN + ML), metadata, poster reading, duplicate judgment | $0.75 / $3.75 until 31 Dec 2026, then $1.50 / $7.50; Batch API at half price |
| Gemini 4 Argon | Fallback only, for results that fail checks twice | $4.00 / $20.00 (from 1 Dec 2026) |

Prices from the [Gemini API pricing page](https://aistudio.google.com/docs/pricing) (stored copy, Oct 2026).

**How reliability is reached:**

1. **Structured output with a JSON schema**, so the response always has the right fields and types.
2. **Worker validation** after every call: dates are real dates, districts and departments come from the fixed lists, harm figures are numbers, names appear in the article text, the Malayalam summary is in Malayalam script.
3. **Retry once** on 3.8 Flash; if it fails again, **escalate** to Gemini 4 Argon.
4. **Low temperature** (0–0.2) so the same article gives the same result.
5. **Human approval** before anything is published; you or an approver can correct any field.
6. **Quality log:** every correction made during review is logged, so a falling accuracy rate shows when to switch models.

**Cost estimate:** about 3,000 input and 800 output tokens per article, or roughly $0.01 per article (about ₹1) on 3.8 Flash at 2027 prices. The May 2026 backfill runs through the **Batch API at half price**: about $5 per 1,000 articles. The model ID is a Worker setting, so a newer model can be swapped in without code changes. Set a billing budget alert in Google Cloud as a safety cap.

## People and names

A name printed by the news outlet is shown publicly, credited to that outlet, except for minors and sexual-offence victims. Every name is also stored encrypted, so duplicate matching works whether or not it is public.

### Visibility rule per person

| Situation | What the public site shows |
| --- | --- |
| Adult victim or affected person, named in the source | The name as printed (first name only if that’s all the outlet used), with “as reported by \[outlet\]” |
| Adult accused, or beneficiary of a favour or backdoor appointment, named in the source | The name as printed, with “alleged” wording and “as reported by \[outlet\]”, until an official finding or court order |
| Not named in the source | Role, age and place only |
| Minor, even if the outlet printed the name | Role, age and place only. The Juvenile Justice Act and POCSO bar disclosing a child’s identity. |
| Sexual-offence victim, even if the outlet printed the name | Role, age and place only. BNS Section 72 (formerly IPC 228A) makes disclosing their identity an offence. |

- Gemini returns `named_in_source`, `is_minor`, `sexual_offence` and `name_as_printed` for each person; the Worker sets `name_visibility` automatically.
- On the admin screen you can switch a name from public to private, but a protected name can never be made public.
- Each entry has a **Request removal** link so families can ask for a name to be hidden.

### Storage for matching

- Names live in their own table, `people_private` (incident\_id, role, name\_encrypted, name\_key), which no public API route queries.
- Each name is encrypted with AES-GCM in the Worker; the key is a Worker secret, separate from the Gemini key.
- `name_key` = Gemini’s standard English spelling, lowercased, with initials and spaces normalised (“rajeev k” and “rajiv k” both become “rajeev k”), saved as a keyed hash (HMAC) so a leaked database doesn’t reveal names.
- In dedup, an exact `name_key` match in the same district is a strong signal; for near-misses, the Worker decrypts candidate names only to pass them into Gemini’s same/different check.
- Names stay out of logs, error messages, CSV exports and shared backups. Optionally delete private names a few months after an incident is closed.

## Corruption and state debt

Corruption is tracked by case stage, because an allegation is not a proven fact. Debt is tracked as official figures over time, plus the incidents that show its effect on people.

### Corruption (അഴിമതി)

Case stages, updated as linked follow-ups on the same entry:

1. Allegation reported
2. Complaint or Vigilance inquiry
3. FIR registered
4. Chargesheet filed
5. Convicted, acquitted or closed

- Extra fields: ₹ involved, investigating agency (Vigilance, police, Lokayukta, CBI/ED), public servants named.
- Only name officials the outlet named, with “accused” or “alleged” wording until a court decides.
- A corruption entry also carries the category of the area where it happened (for example Corruption + Infrastructure for a PWD case).

### Debt and State Finances (കടം)

1. **Official figures over time**, entered by hand from primary documents (budget papers, CAG reports, RBI’s State Finances study): outstanding debt, debt as a share of GSDP, interest paid, off-budget borrowing (KIIFB, pension company). Each figure carries its source link and who published it. Gemini does not generate these numbers.
2. **Effects on people**, entered as normal incidents tagged “fiscal stress”: late salaries or pensions, welfare pension arrears, unpaid contractors, stalled projects.

Figures are disputed between the new government’s white paper and the previous government. Store each figure with its publisher and show both readings where they differ.

## Dashboard

The dashboard is the home page: a first-time visitor sees it before anything else. Explanations, inclusion rules and disclaimers are not shown above or beside it; they sit on separate pages reached through very small text links.

Every dashboard number is a database query over verified incidents, and links to the entries behind it. Gemini only extracts figures from individual articles; it never produces totals.

- **Harm totals:** deaths, injuries, people affected, ₹ lost or misused, ₹ pending, months delayed
- **By category and department:** incident counts, and which departments keep repeating
- **By district:** a map or ranking
- **Trend:** monthly line of incidents
- **Response rate:** share of incidents with a reported government action, versus none
- **Corruption:** ₹ involved by department; how many cases stall at allegation versus reach a chargesheet
- **State finances:** debt figures over time with their sources, beside the count of fiscal-stress incidents
- **Filters:** category, department, district, date range

Totals count each incident once, by primary category; category pages show every entry tagged with that category.

Additional views and rules:

- **Promise tracker:** broken and pending promises with deadlines and status.
- **Project tracker:** delayed projects with months late and cost overrun.
- **Outcome:** open versus action taken versus resolved, by department.
- **More filters:** entry type, minister in charge, agency, statewide versus district.
- **By minister:** incidents, harm totals and outcome status for each minister’s departments.
- **Favouritism:** favours by type and by beneficiary link (relative, party office-bearer, associate), with ₹ value where reported.
- **Wasteful spending:** ₹ spent by item and by office (CM, each minister), with each figure linked to its sanction order or news source.
- **Official indicators:** charts of dated official statistics (vacancies, road deaths, rabies deaths, power shortfall) with sources, kept apart from incident counts.
- **Repeat offenders:** institutions and schemes with the most entries.
- **Affected groups and seasons:** filters by who was harmed and by season, to show yearly repeats.
- **Court orders:** cases where the government has not complied.
- Retracted entries are never counted; disputed entries are counted and marked.

## Tested against real news (May–Dec 2026)

Thirteen kinds of failure reported since the UDF took office were checked against the plan; most fit, but they exposed eight gaps, now fixed below.

| Failure seen in the news | Example | What the plan needed |
| --- | --- | --- |
| Doctor vacancies | [783 medical officer posts vacant](https://medicaldialogues.in/news/health/doctors/783-medical-officer-posts-vacant-24-hour-specialist-services-plan-draws-doctors-opposition-178625); [Kozhikode MCH cardiology with 8 of 14 doctors](https://medicaldialogues.in/news/health/doctors/kozhikode-medical-college-cardiology-department-faces-doctor-shortage-amid-high-patient-load-181359); [one gynaecologist for 200+ deliveries a month at Kasaragod GH](https://www.onmanorama.com/news/kerala/2026/09/02/kasargod-general-hospital-doctor-shortage.html) | Sanctioned vs filled posts, services cut, an institution page |
| Announced, not done | [3,000 doctor posts announced; RTI shows no formal proposal](https://medicaldialogues.in/news/health/doctors/kerala-announces-3000-doctor-posts-but-no-formal-proposal-on-record-rti-184350) | Announcements tracked like promises, with RTI as evidence |
| Teacher jobs and PSC | [18 rank lists extended but posts cut after staff review](https://keralakaumudi.com/en/kerala/general/18-teacher-rank-lists-six-month-extension-1798855) | PSC rank list number, expiry, vacancies reported |
| Power cuts | [Unannounced night “load restriction” in April](https://keralakaumudi.com/en/news/news-amp.php?id=1738517); [900 MW shortfall in September](https://keralakaumudi.com/en/kerala/general/kseb-power-cuts-kerala-madhya-pradesh-power-shortage-1804824) | Crises lasting months, outage duration, official denials, a crisis spanning two governments |
| Pension and salary arrears | [NORKA returnee pension stalled 4 months, ₹160 crore arrears](https://www.keralakaumudi.com/en/kerala/general/kerala-pravasi-welfare-pension-stalled-four-months-160-crore-arrears-1829513); [KSRTC pension revision rejected despite a High Court directive](https://keralakaumudi.com/kerala/general/ksrtc-pension-revision-kerala-government-1821710) | ₹ pending, months, beneficiaries; court orders not followed |
| Rations | [Food Commission finds 65 tonnes short at the tribal panchayat ration shop](https://theprint.in/india/ration-irregularities-in-keralas-lone-tribal-panchayat-food-commission-carries-out-inspection/2908742/) | Affected group (tribal); official findings that name officials |
| Medicine shortages | [KMSCL tender delays](https://www.onmanorama.com/news/kerala/2026/09/22/kmscl-supply-crisis-delays-hospitals-medicine-scarcity-kerala.html); [DHS audio telling superintendents not to talk to media](https://keralakaumudi.com/en/kerala/general/medicinal-shortage-in-health-department-1808884) | Government claim vs evidence; suppressing information as a failure |
| Drinking water | [23 capital wards dry for days after a pipeline broke during road work](https://www.onmanorama.com/news/kerala/2026/11/22/thiruvananthapuram-drinking-water-shortage.html) | Several agencies at fault, cause, duration, wards affected |
| Roads | [High Court road-safety checklist; 2,319 road deaths by July 2026](https://theprint.in/judiciary/kerala-hc-issues-road-safety-check-list-for-govt-fix-potholes-monitor-buses-track-black-spots/3054138/) | Road owner (state PWD vs NHAI vs local body) decides responsibility |
| Stray dogs and rabies | [24 deaths this year, six after vaccination](https://keralakaumudi.com/en/kerala/general/24-people-died-in-kerala-due-to-stray-dog-%E2%80%8B%E2%80%8Bbites-961679) | Official statistics over time; several departments responsible |
| School buildings | [About 2,000 schools on temporary fitness certificates](https://keralakaumudi.com/en/kerala/general/kerala-2000-schools-lack-fitness-certificates-8000-teachers-salary-risk-1777976); [roof collapse on reopening day](https://keralakaumudi.com/en/kerala/general/breaking-thiruvananthapuram-govt-school-roof-collapse-disaster-averted-1756839) | Seasonal patterns (school reopening, monsoon, summer) |
| Wildlife attacks | [Compensation to rise to ₹21 lakh, pension for dependents promised](https://www.onmanorama.com/news/kerala/2026/09/19/wildlife-attacks-kerala-govt-mulls-pension-scheme-compensation-hike-to-21-lakh.html) | Compensation pending; promise follow-up |
| Housing | [9.2 lakh LIFE applicants waiting; verification short of staff](https://keralakaumudi.com/en/kerala/general/life-mission-draft-list-will-be-delayed-not-enough-officials-to-verify-applications-697201) | Scheme tracking: target, delivered, waiting |

### Gaps fixed

1. **Institutions, schemes and court cases as pages.** Each hospital, school, scheme (LIFE, welfare pension, Supplyco) and court case gets its own page listing every entry about it, so repeated failures at the same place are visible.
2. **Crises as episodes.** A crisis that runs for weeks or months (the power crisis, a medicine shortage) is one entry with a dated timeline of updates, not dozens of separate entries.
3. **Official statistics.** Figures from Assembly answers, RTI replies, CAG and departments (doctor vacancies, dog-bite deaths, road deaths, power shortfall in MW, applicants waiting) are stored as dated indicators with their source and charted over time. They are kept separate from incident counts so nothing is counted twice.
4. **New harm and service fields.** Posts sanctioned vs filled; service suspended or reduced; outage duration (hours or days); wards or panchayats affected; beneficiaries affected; compensation pending.
5. **Affected group.** Patients, students, pensioners, tribal communities, SC/ST, elderly, children, women, farmers, fishers, workers; the dashboard can filter by it.
6. **Responsibility edge cases.** Several agencies per entry with a stated cause; road ownership decides scope (state PWD and state companies count, NHAI and local-body roads don’t unless a state department also failed); court orders not complied with are flagged.
7. **Claims vs evidence.** A government denial or euphemism (“load restriction” instead of load shedding) is recorded beside the evidence. An entry resting only on a politician’s allegation, from any party, is tagged “political allegation” until a report or document backs it.
8. **Seasonal tags and spelling.** Tags for monsoon, summer, school reopening and festival seasons, so yearly repeats show. Search and duplicate checks treat “Kerala” and “Keralam” as the same, since news now uses both.

## Language, sharing and legal page

The site opens in a mixed mode that is mostly English with Malayalam where it has the most impact, shares cleanly on WhatsApp, and links to a legal page from a very small footer link.

### Language modes

| Mode | What visitors see |
| --- | --- |
| Auto (default) | English interface, with Malayalam for category names, section headings and key labels (അഴിമതി, ധൂർത്ത്, സ്വജനപക്ഷപാതം). Body text stays English, so layouts don’t need Malayalam everywhere. |
| English | Everything in English |
| Malayalam | Interface and summaries in Malayalam |

- Gemini writes every summary in both English and Malayalam.
- Malayalam labels are stored in the categories table and a small translation file, so wording can change without code changes.

### WhatsApp share preview

- Each entry page has Open Graph tags: title (“\<entry headline> · Kerala Log”), the short summary, and an image. The home page preview reads “Kerala Log — where the system failed”.
- The image is the entry’s outlet poster when there is one (credited on the page), otherwise a plain site image with the category name.

### Disclaimer and legal page

The disclaimer is not printed on the page: every page's footer carries very small text links (About, What gets recorded, Disclaimer, Legal and privacy) to the pages that hold it. Get a lawyer to review it before launch; this is not legal advice.

- **Disclaimer:** the site only aggregates publicly reported news and official documents; every entry links to its original source; content and posters belong to their outlets; the site is not affiliated with any government body; inclusion is not a finding of guilt, and allegations stay allegations until a court or official finding.
- **Copyright:** posters and quotes are used, with credit and links, for reporting current events, which Indian copyright law allows as fair dealing; outlets can request removal through the contact address.
- **Corrections and takedown:** one contact email (an anonymous mailbox) for corrections, name removal and takedown requests, with a stated response time.
- **Privacy policy:** what is stored (names as printed in news, encrypted; no visitor accounts), what is never shown (minors, sexual-offence victims), and how to ask for a name to be hidden. India’s Digital Personal Data Protection Act applies to stored names, with no exemption for journalism, and its rules are being phased in over 18 months from November 2025.
- **Visitor data:** no tracking cookies; only Cloudflare’s privacy-friendly analytics.

Sources: [IT Rules 2021 grievance officer requirement](https://www.khaitanco.com/sites/default/files/2021-03/Intermediaries%20and%20Digital%20Media%20Rules%202021_.pdf), [DPDP Rules 2025 notified](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf), [no journalism exemption in the DPDP Act](https://m.thewire.in/article/government/rules-under-digital-data-privacy-act-notified-staggered-implementation-over-18-months).

## Tech stack and data model

The site runs entirely on Cloudflare, with Gemini for extraction and the Wayback Machine for archiving.

### Stack

| Part | Use |
| --- | --- |
| Cloudflare Workers | Website and API |
| D1 | Database |
| R2 | Uploaded posters |
| Queues + Cron Trigger | Wayback archiving, retries, filling in snapshot links |
| Cloudflare Access | Logins for you and volunteers (public pages are read-only) |
| Turnstile | Captcha on the contact form (and on public tips later) |
| Gemini (Worker secret) | Summary, metadata, poster reading, duplicate checks |
| Gemini or Workers AI embeddings | Similarity search for duplicates |
| Wayback Machine SPN2 API | Archiving every link |
| YouTube oEmbed | Video title and thumbnail without an API key |

### Tables

| Table | Holds |
| --- | --- |
| incidents | One entry: type, dates, place, institution, harm figures, status, primary category |
| incident\_categories | Links incidents to one or more categories |
| incident\_departments | Links incidents to one or more departments |
| evidence | Each link or poster: type, URL, outlet, R2 key, image hash, Wayback job ID and snapshot link, archive status |
| updates | Linked follow-ups (inquiry, arrest, case stage change, compensation) |
| categories | Name (EN/ML), colour, icon, order, extra-field definitions |
| departments | The 50 departments and their groups |
| people\_private | Encrypted names, HMAC name keys, visibility |
| indicators | Any dated official statistic (debt, doctor vacancies, dog-bite deaths, road deaths, power shortfall, applicants waiting) with document source and publisher |
| removal\_requests | Corrections, takedown and name-removal requests (plus an audit\_log table of every change and who made it) |

Also: an **agencies** table (name, parent department), an **incident\_districts** table for multi-district entries, and a `type_fields` JSON column on incidents for entry-type fields (promise text, order number, project deadline, report number).

A **ministers** table (minister, departments, start date, end date) fills the minister in charge for each entry from its department and incident date.

Also: **institutions** (hospitals, schools, offices, with district and type), **schemes** (name, department, announced target, delivered, waiting), and **court\_cases** (court, case number, orders, compliance), each with its own public page listing every linked entry. A long-running crisis is one entry whose **updates** form its timeline.

### Adding a link

1. Paste a link (or upload a poster with its article link).
2. The Worker fetches the page metadata; for YouTube it uses oEmbed.
3. Gemini returns the structured JSON and duplicate candidates are checked.
4. You review: approve, edit, or merge into an existing entry.
5. Every link is queued for Wayback archiving.

Other ways to add:

- **Share from phone:** the admin site installs as a PWA with a share target, so a news link or poster can be shared from any app straight into the add form.
- **Bulk import for backfill:** paste many links at once; each goes through the Gemini queue and waits in the review list. Needed for the May 2026 backfill, since there is no automatic news scanning.

### Contributors and roles

- **Admin (you):** everything, including approving entries, merges, name visibility and categories.
- **Trusted volunteers:** log in through Cloudflare Access. Two roles: *contributor* (adds and edits drafts) and *approver* (publishes). Every change is logged with who made it.
- **Public tips:** not now. Accepting submissions from the public can make the site an intermediary under India’s IT Rules 2021, which require a named Grievance Officer; that conflicts with running anonymously. Add public tips only once a named organisation runs the site.
- **Later:** a Telegram or WhatsApp bot for volunteers to send links (not in the first version).

## Build order

Build the data and evidence rules first; the dashboard comes last, once there are verified entries to count.

1. Written inclusion policy; database with categories, departments, agencies, ministers and entry types; entry form with evidence rules
2. Poster upload and Wayback archiving queue
3. Gemini summary, metadata, duplicate detection and mismatch checks
4. Private name storage and visibility rules
5. Public category pages, entry pages and search
6. Corruption case stages; Favouritism & Nepotism (with backdoor appointments) and Wasteful Spending fields; State Finances section
7. Dashboard
8. Language modes, WhatsApp share previews, and the disclaimer and legal page
9. Volunteer roles, share-to-app PWA, and bulk import; then the May 2026 backfill
10. Institution, scheme and court-case pages; official indicators and their charts; affected-group and season filters

## Before launch

The site’s credibility and legal safety depend on recording only what was reported, with sources, and on respecting identity laws.

- [ ] **Accuracy and defamation:** record only reported facts, always link and archive the source, include the government’s response, and offer a corrections form.
- [ ] **Allegations:** use “alleged” or “accused” wording until a court decides.
- [ ] **Poster copyright:** posters are the outlets’ copyrighted graphics; credit and link each one, and honour takedown requests.
- [ ] **Protected identities:** never show names of minors or sexual-offence victims, even if an outlet printed them.
- [ ] **Disputed figures:** show who published each fiscal figure, and both readings where they differ.
- [ ] **Conduct rules:** if the site is linked to a government employee, check Rule 60(a) of the Kerala Government Servants’ Conduct Rules, 1960, which bars government servants from publicly discussing or criticising government policy or action ([report](https://www.inkl.com/news/teachers-told-to-avoid-govt-criticism)).
- [ ] **Secrets:** Gemini key, Wayback keys and the name-encryption key stored only as Worker secrets.
- [ ] **Legal review:** have a lawyer check the disclaimer, privacy policy and copyright wording.
- [ ] **Data protection:** a privacy notice and a way to request name removal, under the DPDP Act.
- [ ] **Public tips:** keep them off while the site is anonymous; IT Rules 2021 require a named Grievance Officer for intermediaries.
- [ ] **Anonymous setup:** domain with privacy protection, a separate anonymous email, and no personal accounts linked to Cloudflare or Gemini billing that could identify the team.

## Appendix: where governance failures hurt most

Health and disaster management cause the most irreversible harm; state finances affect every other area; higher education causes slow, long-term damage. Summary of the background research from 7 Dec 2026.

| Area | Why it matters | Reported problems |
| --- | --- | --- |
| State finances | Upstream of every service | White paper puts public debt at about ₹5.07 lakh crore; salaries, pensions and welfare payments delayed. UDF blames mismanagement; LDF blames Central cuts to grants and borrowing. |
| Health | Failures cost lives | CAG audit found patient load outgrew capacity and some tertiary hospitals lacked required services; medical college teachers warned in Jan 2026 of possible collapse. |
| Higher education and jobs | Slow damage: graduates leave, population ages | Unemployment concentrated among graduates; student migration doubled in five years after Covid (Kerala Migration Survey). School education remains strong. |
| Disaster management and land use | Weak enforcement costs lives | About half of Kerala’s land is landslide-prone (GSI); 2024 Wayanad disaster killed 400+; the site was already marked high-risk on existing maps. |

### Sources

- [The Statesman: White Paper on Kerala’s debt](https://www.thestatesman.com/opinion/keralas-development-paradox-1503525885.html)
- [Outlook: fiscal course correction](https://www.outlookindia.com/national/a-fiscal-course-correction-or-a-shift-away-from-the-kerala-model)
- [CAG Report No. 6 of 2024: Kerala public health](https://cag.gov.in/uploads/download_audit_report/2024/03.-Executive_Summary-0678f47acefb764.53727105.pdf)
- [IANS via Lokmat: medical teachers’ protest](https://www.lokmattimes.com/health/keralas-model-healthcare-under-strain-as-medical-teachers-step-up-protest/amp)
- [ThePrint: Kerala’s education crisis](https://theprint.in/opinion/kerala-konnect/kerala-has-an-education-crisis-student-migration-has-doubled-since-2020/2535142)
- [India Water Portal: Wayanad landslide](https://indiawaterportal.org/governance-and-policy/governance/wayanad-landslide-tragedy-balancing-nature-and-development)
- [Scientific Reports: Wayanad 2024 study](https://doaj.org/article/c998369c81fd426eb51d22126df9b9c5)
