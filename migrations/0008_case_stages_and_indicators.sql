-- Build plan step 6: corruption case stages, favouritism confirmation,
-- the "fiscal stress" tag, and official figures (indicators) such as state
-- debt, each with its publisher and an archived source document.

/* ------------------------------------------------------------ case stages */

-- A follow-up can move a corruption case to a stage (project plan, "Corruption"):
--   allegation → inquiry → fir → chargesheet → convicted | acquitted | closed
-- The entry's current stage is its latest update with a stage, else the stage
-- recorded on the entry (category_fields.corruption.case_stage). Values match
-- CASE_STAGES in app/lib/entry-vocabulary.ts.
ALTER TABLE updates ADD COLUMN case_stage TEXT CHECK (case_stage IS NULL OR case_stage IN (
  'allegation', 'inquiry', 'fir', 'chargesheet', 'convicted', 'acquitted', 'closed'));

-- The stage when the entry was first reported. "Convicted, acquitted or closed"
-- becomes three values, so the site can tell a court's decision apart; the
-- old 'closed' stays valid and now means closed without a verdict.
UPDATE categories SET extra_fields = '[
  {"key":"case_stage","label":"Case stage when first reported","type":"select","hint":"Later stages are added as updates on the entry.","options":[
    {"value":"allegation","label":"Allegation reported"},
    {"value":"inquiry","label":"Complaint or Vigilance inquiry"},
    {"value":"fir","label":"FIR registered"},
    {"value":"chargesheet","label":"Chargesheet filed"},
    {"value":"convicted","label":"Convicted"},
    {"value":"acquitted","label":"Acquitted"},
    {"value":"closed","label":"Closed without a verdict"}]},
  {"key":"rupees_involved","label":"Amount involved","type":"rupees"},
  {"key":"investigating_agency","label":"Investigating agency","type":"select","options":[
    {"value":"vigilance","label":"Vigilance"},
    {"value":"police","label":"Police"},
    {"value":"lokayukta","label":"Lokayukta"},
    {"value":"cbi","label":"CBI"},
    {"value":"ed","label":"ED"},
    {"value":"other","label":"Other"}]},
  {"key":"officials_named","label":"Public servants named","type":"textarea","hint":"Only as the outlet named them, by post where possible. Accused or alleged until a court decides."}
]' WHERE slug = 'corruption';

-- A favour stays "alleged" until an official finding or a court order confirms it.
UPDATE categories SET extra_fields = json_insert(extra_fields, '$[#]', json('{
  "key":"confirmed_by","label":"Confirmed by","type":"select",
  "hint":"Leave empty while it is an allegation. Add the finding or order as a source.",
  "options":[
    {"value":"official_finding","label":"An official finding"},
    {"value":"court_order","label":"A court order"}]}'))
WHERE slug = 'favouritism-nepotism';

/* ---------------------------------------------------------- fiscal stress */

-- Effects of the state's finances on people (late salaries or pensions,
-- welfare arrears, unpaid contractors, stalled projects), shown beside the
-- debt figures. Any entry can carry it, whatever its categories.
ALTER TABLE incidents ADD COLUMN fiscal_stress INTEGER NOT NULL DEFAULT 0 CHECK (fiscal_stress IN (0, 1));
CREATE INDEX incidents_fiscal_stress ON incidents (fiscal_stress) WHERE fiscal_stress = 1;

/* ------------------------------------------------------------- indicators */

-- Dated official statistics, entered by hand from primary documents. Gemini
-- never produces these. Kept apart from incident counts, so nothing is
-- counted twice. Step 10 adds public-service indicators (vacancies, road
-- deaths…); step 6 uses the state-finance ones.
CREATE TABLE indicators (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'),
  name_en     TEXT NOT NULL CHECK (length(trim(name_en)) > 0),
  name_ml     TEXT,
  topic       TEXT NOT NULL CHECK (topic IN ('state_finances', 'public_services')),
  -- rupees_crore: the value is in ₹ crore, as budget papers and CAG reports print it.
  unit        TEXT NOT NULL CHECK (unit IN ('rupees_crore', 'percent', 'count', 'megawatts')),
  description TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- The documents figures are taken from. One document (a budget paper, a CAG
-- report) can carry many figures and is archived once. Archive columns work
-- as on `evidence` (migration 0004); PDFs are also stored in R2.
CREATE TABLE indicator_sources (
  id                 INTEGER PRIMARY KEY,
  url                TEXT NOT NULL CHECK (url LIKE 'http%'),
  normalized_url     TEXT NOT NULL UNIQUE,
  title              TEXT,
  added_by           TEXT NOT NULL,
  added_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  archive_status     TEXT NOT NULL DEFAULT 'queued' CHECK (archive_status IN ('queued', 'pending', 'archived', 'failed')),
  archive_job_id     TEXT,
  archive_url        TEXT CHECK (archive_url IS NULL OR archive_url LIKE 'https://web.archive.org/web/%'),
  archive_attempts   INTEGER NOT NULL DEFAULT 0 CHECK (archive_attempts >= 0),
  archive_error      TEXT,
  archive_updated_at TEXT,
  archived_at        TEXT,
  file_key           TEXT,
  file_hash          TEXT CHECK (file_hash IS NULL OR length(file_hash) = 64)
);

CREATE INDEX indicator_sources_by_archive_status ON indicator_sources (archive_status, archive_updated_at);

-- One reading of a figure: its value on a date, as one publisher gave it.
-- Publishers often disagree (the new government's white paper against the
-- previous government's figures), so each reading keeps its publisher and
-- the site shows every reading side by side. A reading is public once its
-- source document is archived.
CREATE TABLE indicator_values (
  id           INTEGER PRIMARY KEY,
  indicator_id INTEGER NOT NULL REFERENCES indicators(id),
  as_of        TEXT NOT NULL CHECK (date(as_of) IS as_of),
  period_label TEXT,
  value        REAL NOT NULL,
  publisher    TEXT NOT NULL CHECK (length(trim(publisher)) > 0),
  source_id    INTEGER NOT NULL REFERENCES indicator_sources(id),
  note         TEXT,
  added_by     TEXT NOT NULL,
  added_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (indicator_id, as_of, publisher)
);

CREATE INDEX indicator_values_by_indicator ON indicator_values (indicator_id, as_of);
CREATE INDEX indicator_values_by_source ON indicator_values (source_id);

INSERT INTO indicators (slug, name_en, name_ml, topic, unit, description, sort_order, created_by) VALUES
  ('outstanding-debt', 'Outstanding debt', 'ആകെ കടം', 'state_finances', 'rupees_crore',
   'Total outstanding liabilities of the state government at the end of the period.', 1, 'seed'),
  ('debt-to-gsdp', 'Debt as a share of GSDP', 'കടം - ആഭ്യന്തര ഉൽപാദനത്തിന്റെ ശതമാനം', 'state_finances', 'percent',
   'Outstanding liabilities as a percentage of Gross State Domestic Product.', 2, 'seed'),
  ('interest-paid', 'Interest paid', 'പലിശ', 'state_finances', 'rupees_crore',
   'Interest payments on the state''s debt in the year.', 3, 'seed'),
  ('off-budget-borrowing', 'Off-budget borrowing', 'ബജറ്റിന് പുറത്തുള്ള കടം', 'state_finances', 'rupees_crore',
   'Borrowing by state bodies outside the budget, such as KIIFB and the social security pension company.', 4, 'seed');
