-- Entries ("incidents"), their links to categories, departments, districts and
-- agencies, their evidence, follow-up updates, and the audit log.
--
-- Nothing here is public: only `workflow_status = 'verified'` entries are ever
-- read by public pages (build plan step 5), and retracted ones never count.
-- Rupee amounts are whole rupees.

CREATE TABLE incidents (
  id                      INTEGER PRIMARY KEY,
  entry_type              TEXT NOT NULL CHECK (entry_type IN (
                            'incident', 'ongoing_issue', 'policy_decision',
                            'broken_promise', 'delayed_project', 'official_finding')),
  inclusion_rule          TEXT REFERENCES inclusion_rules(key),

  headline_en             TEXT NOT NULL CHECK (length(trim(headline_en)) > 0),
  summary_en              TEXT,
  summary_ml              TEXT,
  background_note         TEXT,

  -- Tenure rule: when the cause began, when the harm happened, when reported.
  cause_date              TEXT CHECK (cause_date IS NULL OR date(cause_date) IS cause_date),
  incident_date           TEXT CHECK (incident_date IS NULL OR date(incident_date) IS incident_date),
  reported_date           TEXT CHECK (reported_date IS NULL OR date(reported_date) IS reported_date),

  statewide               INTEGER NOT NULL DEFAULT 0 CHECK (statewide IN (0, 1)),
  place                   TEXT,
  institution             TEXT,

  -- Harm measures: all optional, only what the source states.
  deaths                  INTEGER CHECK (deaths >= 0),
  injuries                INTEGER CHECK (injuries >= 0),
  people_affected         INTEGER CHECK (people_affected >= 0),
  rupees_lost             INTEGER CHECK (rupees_lost >= 0),
  rupees_pending          INTEGER CHECK (rupees_pending >= 0),
  months_delayed          REAL    CHECK (months_delayed >= 0),
  area_hectares           REAL    CHECK (area_hectares >= 0),
  animals_lost            INTEGER CHECK (animals_lost >= 0),
  harm_other              TEXT,
  posts_sanctioned        INTEGER CHECK (posts_sanctioned >= 0),
  posts_filled            INTEGER CHECK (posts_filled >= 0),
  service_suspended       TEXT,
  service_suspended_since TEXT CHECK (service_suspended_since IS NULL OR date(service_suspended_since) IS service_suspended_since),
  outage_hours            REAL    CHECK (outage_hours >= 0),
  areas_affected          TEXT,
  beneficiaries_affected  INTEGER CHECK (beneficiaries_affected >= 0),
  compensation_pending    INTEGER CHECK (compensation_pending >= 0),
  affected_groups         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(affected_groups) AND json_type(affected_groups) = 'array'),
  season                  TEXT CHECK (season IN ('monsoon', 'summer', 'school_reopening', 'festival', 'none')),

  govt_response           TEXT,
  outcome                 TEXT NOT NULL DEFAULT 'open' CHECK (outcome IN ('open', 'action_taken', 'resolved')),
  accuracy                TEXT NOT NULL DEFAULT 'reported' CHECK (accuracy IN ('reported', 'disputed', 'corrected', 'retracted')),
  accuracy_note           TEXT,
  workflow_status         TEXT NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft', 'needs_article', 'pending_review', 'verified')),
  political_allegation    INTEGER NOT NULL DEFAULT 0 CHECK (political_allegation IN (0, 1)),
  state_responsible       INTEGER NOT NULL DEFAULT 1 CHECK (state_responsible IN (0, 1)),

  -- Entry-type fields (app/lib/entry-types.ts) and per-category extra fields
  -- (categories.extra_fields), keyed by category slug.
  type_fields             TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(type_fields) AND json_type(type_fields) = 'object'),
  category_fields         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(category_fields) AND json_type(category_fields) = 'object'),

  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by              TEXT NOT NULL,
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by              TEXT NOT NULL,
  approved_at             TEXT,
  approved_by             TEXT
);

CREATE INDEX incidents_by_status ON incidents (workflow_status, updated_at);
CREATE INDEX incidents_by_date ON incidents (incident_date);

-- Several categories per entry; exactly one is primary (dashboard totals count
-- each entry once, by it). The index allows at most one primary; the Worker
-- requires one before an entry leaves draft.
CREATE TABLE incident_categories (
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  is_primary  INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  PRIMARY KEY (incident_id, category_id)
);

CREATE UNIQUE INDEX incident_categories_one_primary ON incident_categories (incident_id) WHERE is_primary = 1;
CREATE INDEX incident_categories_by_category ON incident_categories (category_id);

-- `minister_id` is filled by the Worker from minister_portfolios.
CREATE TABLE incident_departments (
  incident_id   INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id),
  minister_id   INTEGER REFERENCES ministers(id),
  PRIMARY KEY (incident_id, department_id)
);

CREATE INDEX incident_departments_by_department ON incident_departments (department_id);

CREATE TABLE incident_districts (
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  district_id INTEGER NOT NULL REFERENCES districts(id),
  PRIMARY KEY (incident_id, district_id)
);

CREATE INDEX incident_districts_by_district ON incident_districts (district_id);

CREATE TABLE incident_agencies (
  incident_id     INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  agency_id       INTEGER NOT NULL REFERENCES agencies(id),
  role_in_failure TEXT,
  PRIMARY KEY (incident_id, agency_id)
);

-- Articles and official documents are primary evidence; YouTube videos and
-- outlet posters are supporting only and need a primary item on the same
-- entry (app/lib/server/evidence-rules.server.ts). Wayback and R2 columns
-- arrive in build plan step 2.
CREATE TABLE evidence (
  id             INTEGER PRIMARY KEY,
  incident_id    INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  type           TEXT NOT NULL CHECK (type IN ('article', 'document', 'youtube', 'poster')),
  url            TEXT CHECK (url IS NULL OR url LIKE 'http%'),
  normalized_url TEXT UNIQUE,
  outlet         TEXT,
  title          TEXT,
  published_date TEXT CHECK (published_date IS NULL OR date(published_date) IS published_date),
  description    TEXT,
  added_by       TEXT NOT NULL,
  added_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (type = 'poster' OR url IS NOT NULL)
);

CREATE INDEX evidence_by_incident ON evidence (incident_id);

-- Linked follow-ups: inquiry, arrest, case stage change, compensation.
CREATE TABLE updates (
  id          INTEGER PRIMARY KEY,
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  update_date TEXT NOT NULL CHECK (date(update_date) IS update_date),
  kind        TEXT NOT NULL,
  summary_en  TEXT NOT NULL,
  summary_ml  TEXT,
  source_url  TEXT CHECK (source_url IS NULL OR source_url LIKE 'http%'),
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX updates_by_incident ON updates (incident_id, update_date);

-- Every change to an entry: who, what, before and after. No foreign key, so
-- the log outlives anything it describes. Names of people never go in here
-- (build plan step 4).
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   INTEGER,
  incident_id INTEGER,
  before      TEXT CHECK (before IS NULL OR json_valid(before)),
  after       TEXT CHECK (after IS NULL OR json_valid(after))
);

CREATE INDEX audit_log_by_incident ON audit_log (incident_id, at);
