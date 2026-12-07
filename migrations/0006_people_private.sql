-- Build plan step 4: people named in sources, stored encrypted, and requests
-- to hide a name or take something down.
--
-- A name is never stored in plain text: `name_encrypted` is AES-GCM
-- ("v1.<iv>.<ciphertext>", app/lib/server/name-cipher.server.ts) and
-- `name_key` an HMAC of the normalised English spelling, so duplicate search
-- can match names without reading them. Only app/lib/server/private/ and the
-- guarded query in public-queries.server.ts read this table.
--
-- A row belongs to an entry, or to a read link still waiting for review
-- (`extraction_id`); saving the review moves it to the new entry.

CREATE TABLE people_private (
  id               INTEGER PRIMARY KEY,
  incident_id      INTEGER REFERENCES incidents(id) ON DELETE CASCADE,
  extraction_id    INTEGER REFERENCES extractions(id) ON DELETE CASCADE,
  -- How the source describes them (patient, student, accused…) and which
  -- wording the public site uses: allegations stay allegations.
  role             TEXT NOT NULL CHECK (length(trim(role)) BETWEEN 1 AND 100),
  kind             TEXT NOT NULL CHECK (kind IN ('affected', 'accused', 'beneficiary', 'official')),
  age              INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 120),
  gender           TEXT NOT NULL DEFAULT 'unknown' CHECK (gender IN ('M', 'F', 'other', 'unknown')),
  name_encrypted   TEXT CHECK (name_encrypted IS NULL OR name_encrypted LIKE 'v1.%'),
  name_key         TEXT CHECK (name_key IS NULL OR length(name_key) = 64),
  named_in_source  INTEGER NOT NULL DEFAULT 0 CHECK (named_in_source IN (0, 1)),
  is_minor         INTEGER NOT NULL DEFAULT 0 CHECK (is_minor IN (0, 1)),
  sexual_offence   INTEGER NOT NULL DEFAULT 0 CHECK (sexual_offence IN (0, 1)),
  name_visibility  TEXT NOT NULL DEFAULT 'private' CHECK (name_visibility IN ('public', 'private')),
  -- Why a name that could be public is hidden: an admin's choice or a request from the person or family.
  hidden_reason    TEXT CHECK (hidden_reason IS NULL OR hidden_reason IN ('admin', 'removal_request')),
  -- The outlet that printed the name ("as reported by …").
  source_outlet    TEXT,
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by       TEXT NOT NULL,
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CHECK ((incident_id IS NULL) <> (extraction_id IS NULL)),
  CHECK ((name_encrypted IS NULL) = (name_key IS NULL)),
  -- Anyone under 18 is a minor.
  CHECK (age IS NULL OR age >= 18 OR is_minor = 1),
  -- Minors and sexual-offence victims are never named (JJ Act, POCSO, BNS s. 72).
  CHECK ((is_minor = 0 AND sexual_offence = 0) OR name_visibility = 'private'),
  -- Only a name the outlet printed can be public.
  CHECK (name_visibility = 'private' OR (name_encrypted IS NOT NULL AND named_in_source = 1))
);

CREATE INDEX people_by_incident ON people_private (incident_id) WHERE incident_id IS NOT NULL;
CREATE INDEX people_by_extraction ON people_private (extraction_id) WHERE extraction_id IS NOT NULL;
CREATE INDEX people_by_name_key ON people_private (name_key) WHERE name_key IS NOT NULL;

-- Protection is one-way: once marked a minor or a sexual-offence victim, always.
CREATE TRIGGER people_protection_is_one_way
BEFORE UPDATE OF is_minor, sexual_offence ON people_private
WHEN (OLD.is_minor = 1 AND NEW.is_minor = 0) OR (OLD.sexual_offence = 1 AND NEW.sexual_offence = 0)
BEGIN
  SELECT RAISE(ABORT, 'protected person: protection cannot be removed');
END;

-- Name keys of protected people on saved entries. A name with one of these
-- keys is never public anywhere, so deleting a protected person and adding
-- them again unprotected can't reveal the name. Rows are never deleted.
CREATE TABLE protected_name_keys (
  name_key TEXT PRIMARY KEY CHECK (length(name_key) = 64),
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TRIGGER people_protect_key_on_insert
AFTER INSERT ON people_private
WHEN NEW.incident_id IS NOT NULL AND NEW.name_key IS NOT NULL AND (NEW.is_minor = 1 OR NEW.sexual_offence = 1)
BEGIN
  INSERT OR IGNORE INTO protected_name_keys (name_key) VALUES (NEW.name_key);
END;

CREATE TRIGGER people_protect_key_on_update
AFTER UPDATE OF incident_id, name_key, is_minor, sexual_offence ON people_private
WHEN NEW.incident_id IS NOT NULL AND NEW.name_key IS NOT NULL AND (NEW.is_minor = 1 OR NEW.sexual_offence = 1)
BEGIN
  INSERT OR IGNORE INTO protected_name_keys (name_key) VALUES (NEW.name_key);
END;

-- A newly protected key hides the same name wherever it was public.
CREATE TRIGGER protected_key_hides_matches
AFTER INSERT ON protected_name_keys
BEGIN
  UPDATE people_private SET name_visibility = 'private'
  WHERE name_key = NEW.name_key AND name_visibility = 'public';
END;

CREATE TRIGGER people_protected_key_insert_private
BEFORE INSERT ON people_private
WHEN NEW.name_visibility = 'public' AND EXISTS (SELECT 1 FROM protected_name_keys WHERE name_key = NEW.name_key)
BEGIN
  SELECT RAISE(ABORT, 'protected name: this name cannot be public');
END;

CREATE TRIGGER people_protected_key_update_private
BEFORE UPDATE OF name_visibility, name_key ON people_private
WHEN NEW.name_visibility = 'public' AND EXISTS (SELECT 1 FROM protected_name_keys WHERE name_key = NEW.name_key)
BEGIN
  SELECT RAISE(ABORT, 'protected name: this name cannot be public');
END;

-- Requests to hide a name, correct an entry or take something down. Step 8
-- adds the public form (with Turnstile); until then admins log requests that
-- arrive by email. `details` never holds the name itself.
CREATE TABLE removal_requests (
  id           INTEGER PRIMARY KEY,
  incident_id  INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
  person_id    INTEGER REFERENCES people_private(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('name', 'correction', 'takedown')),
  received_via TEXT NOT NULL CHECK (received_via IN ('email', 'form')),
  details      TEXT,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  handled_by   TEXT,
  handled_at   TEXT
);

CREATE INDEX removal_requests_by_status ON removal_requests (status, created_at);
CREATE INDEX removal_requests_by_incident ON removal_requests (incident_id);
