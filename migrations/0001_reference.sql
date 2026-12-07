-- Reference lists every entry points at: districts, departments and their
-- groups, state agencies, ministers by portfolio and date, categories and the
-- inclusion rules. Seed rows are in 0003_seed.sql.
--
-- Dates are ISO text ("2026-05-20"). `date(x) IS x` rejects impossible dates
-- such as 2026-02-30, which SQLite would otherwise roll over.

CREATE TABLE districts (
  id         INTEGER PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name_en    TEXT NOT NULL,
  name_ml    TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE department_groups (
  id         INTEGER PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name_en    TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

-- The 50 Secretariat departments (project plan, Departments).
CREATE TABLE departments (
  id         INTEGER PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name_en    TEXT NOT NULL,
  name_ml    TEXT,
  group_id   INTEGER NOT NULL REFERENCES department_groups(id),
  sort_order INTEGER NOT NULL
);

-- State bodies (KSEB, KSRTC, Supplyco ...), each under a parent department.
CREATE TABLE agencies (
  id            INTEGER PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name_en       TEXT NOT NULL,
  short_name    TEXT,
  department_id INTEGER NOT NULL REFERENCES departments(id)
);

-- A minister, of this or an earlier government.
CREATE TABLE ministers (
  id         INTEGER PRIMARY KEY,
  name_en    TEXT NOT NULL,
  name_ml    TEXT,
  government TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Who held which department, from when to when, and the official source for
-- it. The Worker fills "minister in charge" from this table by department and
-- incident date; nobody types a minister into an entry.
CREATE TABLE minister_portfolios (
  id            INTEGER PRIMARY KEY,
  minister_id   INTEGER NOT NULL REFERENCES ministers(id),
  department_id INTEGER NOT NULL REFERENCES departments(id),
  start_date    TEXT NOT NULL CHECK (date(start_date) IS start_date),
  end_date      TEXT CHECK (end_date IS NULL OR (date(end_date) IS end_date AND end_date >= start_date)),
  source_url    TEXT NOT NULL CHECK (source_url LIKE 'http%'),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX minister_portfolios_by_department ON minister_portfolios (department_id, start_date);

-- Admin-editable categories. `extra_fields` is a JSON array of field
-- definitions (app/lib/fields.ts) rendered by the entry form, so a new
-- category needs no migration and no code.
CREATE TABLE categories (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name_en      TEXT NOT NULL,
  name_ml      TEXT,
  color_token  TEXT NOT NULL CHECK (color_token IN ('chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5')),
  icon         TEXT NOT NULL,
  sort_order   INTEGER NOT NULL,
  extra_fields TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(extra_fields) AND json_type(extra_fields) = 'array'),
  active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

-- The seven written inclusion rules. Keys match Gemini's `inclusion_rule` enum.
CREATE TABLE inclusion_rules (
  key            TEXT PRIMARY KEY,
  sort_order     INTEGER NOT NULL,
  title_en       TEXT NOT NULL,
  description_en TEXT NOT NULL
);
