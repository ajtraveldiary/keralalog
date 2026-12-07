-- Build plan step 3: reading a link with Gemini, the quality log, and
-- embeddings for duplicate detection.
--
-- An extraction is what Gemini made of one pasted link, waiting for a person
-- to review it. Nothing in it is public. Names of people are never stored here
-- (step 4 stores them encrypted): the Worker removes `name_as_printed` and
-- `officials_named` from Gemini's answer before saving it, and the article
-- text itself is not kept.

CREATE TABLE extractions (
  id               INTEGER PRIMARY KEY,
  -- The link as pasted, its duplicate key, and what kind of source it is.
  source_url       TEXT NOT NULL CHECK (source_url LIKE 'http%'),
  normalized_url   TEXT NOT NULL,
  source_type      TEXT NOT NULL CHECK (source_type IN ('article', 'document')),
  outlet           TEXT,
  title            TEXT,
  published_date   TEXT CHECK (published_date IS NULL OR date(published_date) IS published_date),
  -- Where the article text came from: read from the page, or pasted because the site blocked reading.
  text_source      TEXT NOT NULL CHECK (text_source IN ('fetched', 'pasted')),
  article_chars    INTEGER NOT NULL DEFAULT 0,
  -- Supporting media sent with the link (checked against the article).
  youtube_url      TEXT CHECK (youtube_url IS NULL OR youtube_url LIKE 'https://%'),
  youtube_title    TEXT,
  youtube_channel  TEXT,
  youtube_thumbnail TEXT,
  poster_url       TEXT CHECK (poster_url IS NULL OR poster_url LIKE 'http%'),
  poster_outlet    TEXT,
  poster_key       TEXT,
  poster_hash      TEXT CHECK (poster_hash IS NULL OR length(poster_hash) = 64),
  poster_width     INTEGER,
  poster_height    INTEGER,
  -- The model whose answer is kept, every attempt (model, problems, time), and the answer itself.
  model            TEXT,
  attempts         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(attempts) AND json_type(attempts) = 'array'),
  result           TEXT CHECK (result IS NULL OR json_valid(result)),
  -- Checks the answer still fails after the retries, shown to the reviewer.
  problems         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(problems) AND json_type(problems) = 'array'),
  -- Duplicate candidates with Gemini's verdict: [{incidentId, similarity, verdict, reason}].
  duplicates       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(duplicates) AND json_type(duplicates) = 'array'),
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'saved', 'merged', 'discarded')),
  incident_id      INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX extractions_by_status ON extractions (status, created_at);
-- One open review per link, so the same story isn't read twice in parallel.
CREATE UNIQUE INDEX extractions_open_link ON extractions (normalized_url) WHERE status = 'open';

-- The quality log: every field a reviewer changed from Gemini's value, so a
-- falling accuracy rate shows when to switch models. Values are JSON.
CREATE TABLE review_corrections (
  id            INTEGER PRIMARY KEY,
  extraction_id INTEGER NOT NULL REFERENCES extractions(id) ON DELETE CASCADE,
  incident_id   INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
  model         TEXT NOT NULL,
  field         TEXT NOT NULL,
  model_value   TEXT CHECK (model_value IS NULL OR json_valid(model_value)),
  saved_value   TEXT CHECK (saved_value IS NULL OR json_valid(saved_value)),
  actor         TEXT NOT NULL,
  at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX review_corrections_by_model ON review_corrections (model, field);

-- One embedding per entry (Workers AI, @cf/baai/bge-m3), as little-endian
-- float32 values. `text_hash` is the SHA-256 of the text embedded, so an
-- edited entry gets a fresh vector the next time it is compared.
CREATE TABLE embeddings (
  incident_id INTEGER PRIMARY KEY REFERENCES incidents(id) ON DELETE CASCADE,
  model       TEXT NOT NULL,
  text_hash   TEXT NOT NULL CHECK (length(text_hash) = 64),
  vector      BLOB NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
