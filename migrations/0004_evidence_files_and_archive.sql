-- Build plan step 2: stored files (posters, official-document PDFs) and
-- Wayback Machine archiving for every source link.
--
-- archive_status:
--   none      nothing to archive (posters, which are stored in R2 instead)
--   queued    waiting for the wayback-archive queue to send it to Save Page Now
--   pending   Save Page Now accepted it; the cron polls archive_job_id
--   archived  archive_url holds the snapshot
--   failed    gave up after repeated errors; an admin can try again
--
-- An entry counts as Verified (public) only when it is approved AND at least
-- one of its articles or documents is archived (app/lib/server/public-queries.server.ts).

ALTER TABLE evidence ADD COLUMN archive_status TEXT NOT NULL DEFAULT 'none'
  CHECK (archive_status IN ('none', 'queued', 'pending', 'archived', 'failed'));
ALTER TABLE evidence ADD COLUMN archive_job_id TEXT;
ALTER TABLE evidence ADD COLUMN archive_url TEXT
  CHECK (archive_url IS NULL OR archive_url LIKE 'https://web.archive.org/web/%');
ALTER TABLE evidence ADD COLUMN archive_attempts INTEGER NOT NULL DEFAULT 0 CHECK (archive_attempts >= 0);
ALTER TABLE evidence ADD COLUMN archive_error TEXT;
-- When the status last changed (or the row was last sent to the queue).
ALTER TABLE evidence ADD COLUMN archive_updated_at TEXT;
ALTER TABLE evidence ADD COLUMN archived_at TEXT;

-- R2 object: posters/<sha256>.webp (or .jpg) and documents/<sha256>.pdf.
ALTER TABLE evidence ADD COLUMN file_key TEXT;
ALTER TABLE evidence ADD COLUMN file_hash TEXT CHECK (file_hash IS NULL OR length(file_hash) = 64);
ALTER TABLE evidence ADD COLUMN image_width INTEGER CHECK (image_width > 0);
ALTER TABLE evidence ADD COLUMN image_height INTEGER CHECK (image_height > 0);
-- From YouTube oEmbed. Stored only: public pages never load images from other hosts.
ALTER TABLE evidence ADD COLUMN thumbnail_url TEXT CHECK (thumbnail_url IS NULL OR thumbnail_url LIKE 'https://%');

-- The same poster image can't be added twice (posters have no normalized_url).
CREATE UNIQUE INDEX evidence_poster_hash ON evidence (file_hash) WHERE type = 'poster';
CREATE INDEX evidence_by_archive_status ON evidence (archive_status, archive_updated_at);

-- Links saved before this step still need archiving.
UPDATE evidence SET archive_status = 'queued' WHERE type IN ('article', 'document', 'youtube');
