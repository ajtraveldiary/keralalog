-- Build plan step 5: full-text search over entry headlines and summaries
-- (English and Malayalam) for the public /search page.
--
-- An external-content FTS5 table: the text stays in `incidents` and the
-- index is kept in step by the triggers below. Public search joins it back
-- to `incidents` and applies the Verified rule there
-- (app/lib/server/public-queries.server.ts), so drafts are indexed but never
-- found by the public.
--
-- `categories 'L* N* Co M*'` makes combining marks (Malayalam vowel signs and
-- the virama) part of a word instead of breaking it. Kerala/Keralam is
-- handled in the query (app/lib/search-query.ts), not here.
--
-- Note: a database with a virtual table exports only with
-- `wrangler d1 export --compatibility sqlite3_cli_only`, and that dump can't
-- be imported back into D1. Time Travel restores are unaffected.

CREATE VIRTUAL TABLE incidents_fts USING fts5(
  headline_en,
  summary_en,
  summary_ml,
  content = 'incidents',
  content_rowid = 'id',
  tokenize = "unicode61 remove_diacritics 2 categories 'L* N* Co M*'"
);

CREATE TRIGGER incidents_fts_after_insert AFTER INSERT ON incidents
BEGIN
  INSERT INTO incidents_fts (rowid, headline_en, summary_en, summary_ml)
  VALUES (new.id, new.headline_en, new.summary_en, new.summary_ml);
END;

CREATE TRIGGER incidents_fts_after_delete AFTER DELETE ON incidents
BEGIN
  INSERT INTO incidents_fts (incidents_fts, rowid, headline_en, summary_en, summary_ml)
  VALUES ('delete', old.id, old.headline_en, old.summary_en, old.summary_ml);
END;

CREATE TRIGGER incidents_fts_after_update AFTER UPDATE OF headline_en, summary_en, summary_ml ON incidents
BEGIN
  INSERT INTO incidents_fts (incidents_fts, rowid, headline_en, summary_en, summary_ml)
  VALUES ('delete', old.id, old.headline_en, old.summary_en, old.summary_ml);
  INSERT INTO incidents_fts (rowid, headline_en, summary_en, summary_ml)
  VALUES (new.id, new.headline_en, new.summary_en, new.summary_ml);
END;

-- Entries saved before this migration.
INSERT INTO incidents_fts (incidents_fts) VALUES ('rebuild');
