/**
 * Reading a link with Gemini and reviewing the result (build plan step 3).
 *
 * `readLink`: refuse a link already stored, read the page (or take pasted
 * text), ask Gemini for the plan's JSON, run the Worker's checks, retry once
 * and then escalate to the fallback model, look for duplicates, and save an
 * `extractions` row for review. Nothing becomes an entry until a person
 * saves it (`saveExtraction`), adds it to an existing entry
 * (`mergeExtraction`), or throws it away (`discardExtraction`).
 *
 * Names never reach the database in plain text: each is checked against the
 * article, removed from the stored answer, and stored encrypted in
 * people_private with the review (moved to the entry when it is saved).
 */
import { HARM_NUMBER_FIELDS } from "@/lib/entry-vocabulary";
import {
  findDuplicateCandidates,
  findLinkHolder,
  judgeDuplicates,
  type DuplicateCandidate,
  type DuplicateProbe,
} from "@/lib/server/duplicates.server";
import type { Embedder } from "@/lib/server/embeddings.server";
import { addEvidence, createEntry, EntryNotFoundError, EntryValidationError, findPosterHolder, type NewEvidence } from "@/lib/server/entries.server";
import type { EntryInput } from "@/lib/server/entry-form.server";
import type { PreparedPoster } from "@/lib/server/evidence-files.server";
import { isYouTubeUrl } from "@/lib/server/evidence-form.server";
import {
  extractionInstructions,
  extractionJsonSchema,
  extractionParts,
  type Extraction,
  type ExtractionSource,
} from "@/lib/server/extraction-schema.server";
import { ArticleFetchError, fetchArticle, MAX_ARTICLE_CHARS, type ArticlePage } from "@/lib/server/fetch-article.server";
import { DEV_GEMINI_MODEL } from "@/lib/server/gemini-dev.server";
import { GeminiError, toBase64, type GeminiSettings } from "@/lib/server/gemini.server";
import { NAMES_OFF_MESSAGE, type NameCipher } from "@/lib/server/name-cipher.server";
import { normaliseUrl } from "@/lib/server/normalise-url.server";
import {
  deleteReviewPeople,
  incidentsSharingNames,
  mergePeopleIntoEntry,
  movePeopleToEntry,
  peopleFromExtraction,
  personInsert,
  preparePeople,
} from "@/lib/server/private/people.server";
import type { ReferenceData } from "@/lib/server/reference.server";
import { checkExtraction, toEntryInput, withoutNames, type CheckResult, type Problem } from "@/lib/server/validate-extraction.server";
import { fetchYouTubeDetails, type YouTubeDetails } from "@/lib/server/youtube.server";

export type SourceType = "article" | "document";

/** Pasted text shorter than this is too little to summarise. */
export const MIN_PASTED_CHARS = 200;

/** Today's date in Kerala (IST, UTC+5:30). */
export function todayInKerala(now = Date.now()): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * A link that can't be read as asked. `field` is the form field the message
 * belongs beside; `existing` points at the entry or review that already has it.
 */
export class ReadLinkError extends Error {
  constructor(
    message: string,
    readonly field: string | null,
    readonly existing: { incidentId?: number; extractionId?: number } = {},
  ) {
    super(message);
    this.name = "ReadLinkError";
  }
}

export interface ReadLinkInput {
  url: string;
  sourceType: SourceType;
  pastedText: string | null;
  youtubeUrl: string | null;
  poster: { prepared: PreparedPoster; url: string; outlet: string | null } | null;
}

export interface ReadLinkDeps {
  db: D1Database;
  files: R2Bucket;
  gemini: GeminiSettings | null;
  embedder: Embedder | null;
  /** Name encryption; null stores people without names (production without the secrets). */
  names: NameCipher | null;
  reference: ReferenceData;
  today: string;
  fetcher?: typeof fetch;
}

export interface Attempt {
  model: string;
  /** Checks the answer failed (empty when it passed). */
  problems: string[];
  /** Why the call itself failed, if it did. */
  error: string | null;
  ms: number;
}

/* ------------------------------------------------------------- extraction */

interface ExtractionRun {
  best: (CheckResult & { extraction: Extraction }) | null;
  model: string | null;
  attempts: Attempt[];
  failure: string | null;
}

/**
 * Asks Gemini, checks the answer, retries once with the problems spelled
 * out, then tries the fallback model. Keeps the first clean answer, or else
 * the one with the fewest problems.
 */
export async function runExtraction(
  gemini: GeminiSettings,
  reference: ReferenceData,
  today: string,
  source: ExtractionSource,
): Promise<ExtractionRun> {
  const plan = [gemini.model, gemini.model, gemini.fallbackModel];
  const system = extractionInstructions(reference, today);
  const schema = extractionJsonSchema(reference);
  const context = {
    articleText: source.text,
    reference,
    today,
    hasPoster: source.poster !== null,
    hasVideo: source.video !== null,
  };

  const attempts: Attempt[] = [];
  let best: ExtractionRun["best"] = null;
  let bestModel: string | null = null;
  let feedback: string[] = [];
  let failure: string | null = null;

  for (const model of plan) {
    const started = Date.now();
    let raw: unknown;
    try {
      const answer = await gemini.client.generateJson({ model, system, parts: extractionParts(source, feedback), schema });
      raw = JSON.parse(answer.text);
    } catch (error) {
      const message =
        error instanceof GeminiError ? error.message : error instanceof SyntaxError ? "Gemini's answer wasn't valid JSON." : "Gemini couldn't be asked.";
      attempts.push({ model, problems: [], error: message, ms: Date.now() - started });
      failure = message;
      if (error instanceof GeminiError && !error.retryable) break;
      if (!(error instanceof GeminiError) && !(error instanceof SyntaxError)) throw error;
      continue;
    }

    const result = checkExtraction(raw, context);
    attempts.push({ model, problems: result.problems.map((problem) => problem.message), error: null, ms: Date.now() - started });
    if (result.extraction && (!best || result.problems.length < best.problems.length)) {
      best = result as ExtractionRun["best"];
      bestModel = model;
    }
    if (result.extraction && result.problems.length === 0) break;
    feedback = result.problems.map((problem) => `${problem.field}: ${problem.message}`);
  }

  return { best, model: bestModel, attempts, failure: best ? null : failure };
}

/** The duplicate probe for an answer, from the entry values it maps to. */
export function probeFor(input: EntryInput, reference: ReferenceData): DuplicateProbe {
  return {
    entryType: input.entryType,
    incidentDate: input.incidentDate,
    reportedDate: input.reportedDate,
    districtIds: input.districtIds,
    statewide: input.statewide,
    categoryIds: input.categoryIds,
    departmentIds: input.departmentIds,
    typeFields: input.typeFields,
    headline: input.headlineEn,
    summary: input.summaryEn,
    place: input.place,
    institution: input.institution,
    districtNames: reference.districts.filter((district) => input.districtIds.includes(district.id)).map((district) => district.nameEn),
  };
}

/** Reads a link and saves the result for review. Returns the extraction's id. */
export async function readLink(deps: ReadLinkDeps, input: ReadLinkInput, actor: string): Promise<number> {
  const { db, files, gemini, reference, today } = deps;
  if (!gemini) {
    throw new ReadLinkError("Gemini isn't set up yet (the GEMINI_API_KEY secret is missing). Add the entry by hand for now.", null);
  }

  let normalised: string;
  try {
    normalised = normaliseUrl(input.url);
  } catch {
    throw new ReadLinkError("Paste a full web address starting with https://.", "source_url");
  }
  if (isYouTubeUrl(input.url)) {
    throw new ReadLinkError("A YouTube video can't stand alone: paste the news article or document link here, and the video below.", "source_url");
  }

  // 1. The same link is already stored, or already waiting for review.
  const holder = await findLinkHolder(db, input.url);
  if (holder !== null) {
    throw new ReadLinkError(`This link is already stored, on entry #${holder}.`, "source_url", { incidentId: holder });
  }
  const open = await db
    .prepare(`SELECT id FROM extractions WHERE normalized_url = ? AND status = 'open'`)
    .bind(normalised)
    .first<{ id: number }>();
  if (open) {
    throw new ReadLinkError("This link is already waiting for review.", "source_url", { extractionId: open.id });
  }
  if (input.poster) {
    const posterHolder = await findPosterHolder(db, input.poster.prepared.ref.hash);
    if (posterHolder !== null) {
      throw new ReadLinkError(`This poster is already stored, on entry #${posterHolder}.`, "poster_file", { incidentId: posterHolder });
    }
  }

  // 2. The article text: read from the page, or pasted when the site blocks reading.
  const pasted = input.pastedText?.trim() ?? "";
  let page: ArticlePage | null = null;
  let pageError: ArticleFetchError | null = null;
  try {
    page = await fetchArticle(input.url, deps.fetcher);
  } catch (error) {
    if (!(error instanceof ArticleFetchError)) throw error;
    if (error.reason === "unsafe_address") throw new ReadLinkError(error.message, "source_url");
    pageError = error;
  }
  let text: string;
  let textSource: "fetched" | "pasted";
  if (pasted.length >= MIN_PASTED_CHARS) {
    text = pasted.slice(0, MAX_ARTICLE_CHARS);
    textSource = "pasted";
  } else if (page) {
    text = page.text;
    textSource = "fetched";
  } else {
    const why = pageError?.message ?? "The page couldn't be read.";
    throw new ReadLinkError(
      pasted.length > 0
        ? `${why} The pasted text is too short: paste the whole article.`
        : `${why} Paste the article text below and read it again.`,
      "article_text",
    );
  }

  // 3. Supporting video details.
  let video: YouTubeDetails | null = null;
  if (input.youtubeUrl) {
    if (!isYouTubeUrl(input.youtubeUrl)) throw new ReadLinkError("This isn't a YouTube link.", "youtube_url");
    video = await fetchYouTubeDetails(input.youtubeUrl, deps.fetcher);
  }

  const source: ExtractionSource = {
    url: input.url,
    outlet: page?.siteName ?? null,
    title: page?.title ?? null,
    publishedDate: page?.publishedDate ?? null,
    text,
    video: input.youtubeUrl ? { title: video?.title ?? "(title unavailable)", channel: video?.channel ?? null } : null,
    poster: input.poster
      ? {
          mimeType: input.poster.prepared.image.contentType,
          base64: toBase64(input.poster.prepared.bytes),
          outlet: input.poster.outlet ?? page?.siteName ?? null,
        }
      : null,
  };

  // 4. Gemini, checks, retry and fallback.
  const run = await runExtraction(gemini, reference, today, source);
  if (!run.best) {
    throw new ReadLinkError(`Gemini couldn't read this article: ${run.failure ?? "every answer failed the checks"}. Try again, or add the entry by hand.`, null);
  }
  const extraction = run.best.extraction;

  // 5. People, names encrypted; then duplicates, with a shared name in the same district as a strong signal.
  const entry = toEntryInput(extraction, reference);
  const people = await preparePeople(db, deps.names, peopleFromExtraction(extraction, text, page?.siteName ?? null, { namesStored: deps.names !== null }));
  const problems = [...run.best.problems];
  if (people.some((person) => person.nameDropped)) problems.push({ field: "people", message: NAMES_OFF_MESSAGE });
  const nameKeys = [...new Set(people.map((person) => person.nameKey).filter((key): key is string => key !== null))];
  const nameMatchIds = await incidentsSharingNames(db, nameKeys, entry.districtIds);

  let duplicates: DuplicateCandidate[] = await findDuplicateCandidates(db, probeFor(entry, reference), {
    embedder: deps.embedder,
    today,
    nameMatchIds,
  });
  if (duplicates.length > 0) {
    duplicates = await judgeDuplicates(
      gemini,
      {
        headline: entry.headlineEn,
        summary: entry.summaryEn,
        incidentDate: entry.incidentDate,
        place: entry.place,
        districts: probeFor(entry, reference).districtNames,
        entryType: entry.entryType,
        typeFields: entry.typeFields,
      },
      duplicates,
    );
  }

  // 6. Store the poster (by hash, so a repeat is harmless) and the extraction.
  if (input.poster) {
    await files.put(input.poster.prepared.ref.key, input.poster.prepared.bytes, {
      httpMetadata: { contentType: input.poster.prepared.image.contentType },
      sha256: input.poster.prepared.ref.hash,
    });
  }

  const poster = input.poster;
  try {
    const [inserted] = await db.batch<{ id: number }>([
      db
        .prepare(
          `INSERT INTO extractions (source_url, normalized_url, source_type, outlet, title, published_date, text_source, article_chars,
                                    youtube_url, youtube_title, youtube_channel, youtube_thumbnail,
                                    poster_url, poster_outlet, poster_key, poster_hash, poster_width, poster_height,
                                    model, attempts, result, problems, duplicates, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`,
        )
        .bind(
          input.url,
          normalised,
          input.sourceType,
          page?.siteName?.slice(0, 200) ?? null,
          page?.title?.slice(0, 500) ?? null,
          page?.publishedDate ?? null,
          textSource,
          text.length,
          input.youtubeUrl,
          video?.title ?? null,
          video?.channel ?? null,
          video?.thumbnailUrl ?? null,
          poster?.url ?? null,
          poster?.outlet ?? null,
          poster?.prepared.ref.key ?? null,
          poster?.prepared.ref.hash ?? null,
          poster?.prepared.ref.width ?? null,
          poster?.prepared.ref.height ?? null,
          run.model,
          JSON.stringify(run.attempts),
          JSON.stringify(withoutNames(extraction)),
          JSON.stringify(problems),
          JSON.stringify(duplicates),
          actor,
        ),
      ...people.map((person) => personInsert(db, person, { openExtractionUrl: normalised }, actor)),
    ]);
    const id = inserted.results[0].id;
    await auditExtraction(db, actor, "read", id, null, {
      url: input.url,
      model: run.model,
      attempts: run.attempts.length,
      problems: problems.length,
      people: people.length,
      duplicates: duplicates.map((candidate) => candidate.incidentId),
    });
    return id;
  } catch (error) {
    if (poster) await deleteExtractionPosterIfUnused(db, files, poster.prepared.ref.key, null);
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      throw new ReadLinkError("This link was just sent for review by someone else.", "source_url");
    }
    throw error;
  }
}

/* ------------------------------------------------------------------ reads */

export interface ExtractionRecord {
  id: number;
  sourceUrl: string;
  sourceType: SourceType;
  outlet: string | null;
  title: string | null;
  publishedDate: string | null;
  textSource: "fetched" | "pasted";
  articleChars: number;
  youtube: { url: string; title: string | null; channel: string | null; thumbnailUrl: string | null } | null;
  poster: { url: string; outlet: string | null; key: string; hash: string; width: number; height: number } | null;
  model: string | null;
  standIn: boolean;
  attempts: Attempt[];
  result: Extraction | null;
  problems: Problem[];
  duplicates: DuplicateCandidate[];
  status: "open" | "saved" | "merged" | "discarded";
  incidentId: number | null;
  createdBy: string;
  createdAt: string;
}

interface ExtractionRow {
  id: number;
  source_url: string;
  source_type: SourceType;
  outlet: string | null;
  title: string | null;
  published_date: string | null;
  text_source: "fetched" | "pasted";
  article_chars: number;
  youtube_url: string | null;
  youtube_title: string | null;
  youtube_channel: string | null;
  youtube_thumbnail: string | null;
  poster_url: string | null;
  poster_outlet: string | null;
  poster_key: string | null;
  poster_hash: string | null;
  poster_width: number | null;
  poster_height: number | null;
  model: string | null;
  attempts: string;
  result: string | null;
  problems: string;
  duplicates: string;
  status: ExtractionRecord["status"];
  incident_id: number | null;
  created_by: string;
  created_at: string;
}

function toRecord(row: ExtractionRow): ExtractionRecord {
  return {
    id: row.id,
    sourceUrl: row.source_url,
    sourceType: row.source_type,
    outlet: row.outlet,
    title: row.title,
    publishedDate: row.published_date,
    textSource: row.text_source,
    articleChars: row.article_chars,
    youtube: row.youtube_url
      ? { url: row.youtube_url, title: row.youtube_title, channel: row.youtube_channel, thumbnailUrl: row.youtube_thumbnail }
      : null,
    poster:
      row.poster_url && row.poster_key && row.poster_hash
        ? {
            url: row.poster_url,
            outlet: row.poster_outlet,
            key: row.poster_key,
            hash: row.poster_hash,
            width: row.poster_width ?? 0,
            height: row.poster_height ?? 0,
          }
        : null,
    model: row.model,
    standIn: row.model === DEV_GEMINI_MODEL,
    attempts: JSON.parse(row.attempts) as Attempt[],
    result: row.result ? (JSON.parse(row.result) as Extraction) : null,
    problems: JSON.parse(row.problems) as Problem[],
    duplicates: JSON.parse(row.duplicates) as DuplicateCandidate[],
    status: row.status,
    incidentId: row.incident_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export class ExtractionNotFoundError extends Error {
  constructor() {
    super("Review not found.");
    this.name = "ExtractionNotFoundError";
  }
}

export async function getExtraction(db: D1Database, id: number): Promise<ExtractionRecord> {
  const row = await db.prepare(`SELECT * FROM extractions WHERE id = ?`).bind(id).first<ExtractionRow>();
  if (!row) throw new ExtractionNotFoundError();
  return toRecord(row);
}

export interface OpenExtraction {
  id: number;
  headline: string | null;
  sourceUrl: string;
  outlet: string | null;
  problems: number;
  duplicates: number;
  createdBy: string;
  createdAt: string;
}

/** Links read and waiting for a person, newest first. */
export async function listOpenExtractions(db: D1Database): Promise<OpenExtraction[]> {
  const { results } = await db
    .prepare(
      `SELECT id, json_extract(result, '$.headline_en') AS headline, source_url, outlet,
              json_array_length(problems) AS problems, json_array_length(duplicates) AS duplicates, created_by, created_at
       FROM extractions WHERE status = 'open' ORDER BY created_at DESC LIMIT 100`,
    )
    .all<{ id: number; headline: string | null; source_url: string; outlet: string | null; problems: number; duplicates: number; created_by: string; created_at: string }>();
  return results.map((row) => ({
    id: row.id,
    headline: row.headline,
    sourceUrl: row.source_url,
    outlet: row.outlet,
    problems: row.problems,
    duplicates: row.duplicates,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }));
}

/** Whether Gemini judged the state not responsible (the plan's scope rule). */
export function isOutOfScope(result: Extraction | null): boolean {
  return result !== null && !result.state_responsible && result.departments.length === 0;
}

/* ---------------------------------------------------------------- writes */

async function auditExtraction(db: D1Database, actor: string, action: string, id: number, incidentId: number | null, after: unknown) {
  await db
    .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after) VALUES (?, ?, 'extraction', ?, ?, ?)`)
    .bind(actor, action, id, incidentId, JSON.stringify(after))
    .run();
}

function assertOpen(record: ExtractionRecord) {
  if (record.status !== "open") {
    throw new EntryValidationError(
      record.status === "discarded" ? "This review was discarded." : `This review was already ${record.status === "saved" ? "saved" : "added to an entry"}.`,
    );
  }
}

/** The sources a reviewed link brings: the article or document, then any video and poster. */
export function evidenceFor(record: ExtractionRecord): NewEvidence[] {
  const items: NewEvidence[] = [
    {
      type: record.sourceType,
      url: record.sourceUrl,
      outlet: record.outlet,
      title: record.title,
      publishedDate: record.publishedDate,
      description: null,
    },
  ];
  if (record.youtube) {
    items.push({
      type: "youtube",
      url: record.youtube.url,
      outlet: record.youtube.channel,
      title: record.youtube.title,
      publishedDate: null,
      description: null,
      thumbnailUrl: record.youtube.thumbnailUrl,
    });
  }
  if (record.poster) {
    items.push({
      type: "poster",
      url: record.poster.url,
      outlet: record.poster.outlet ?? record.outlet,
      title: null,
      publishedDate: null,
      description: null,
      poster: { key: record.poster.key, hash: record.poster.hash, width: record.poster.width, height: record.poster.height },
    });
  }
  return items;
}

/** Field-by-field differences between Gemini's values and what the reviewer saved. */
export function entryCorrections(model: EntryInput, saved: EntryInput): { field: string; model: unknown; saved: unknown }[] {
  const canonical = (value: unknown): string => {
    if (Array.isArray(value)) {
      const items = value.map(canonical).sort();
      return `[${items.join(",")}]`;
    }
    if (value && typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== null && item !== undefined && item !== "")
        .sort(([a], [b]) => a.localeCompare(b));
      return `{${entries.map(([key, item]) => `${key}:${canonical(item)}`).join(",")}}`;
    }
    return JSON.stringify(value ?? null);
  };

  const corrections: { field: string; model: unknown; saved: unknown }[] = [];
  const compare = (field: string, before: unknown, after: unknown) => {
    if (canonical(before) !== canonical(after)) corrections.push({ field, model: before ?? null, saved: after ?? null });
  };
  for (const key of Object.keys(saved) as (keyof EntryInput)[]) {
    if (key === "harm") continue;
    compare(key, model[key], saved[key]);
  }
  for (const { key } of HARM_NUMBER_FIELDS) compare(`harm.${key}`, model.harm[key], saved.harm[key]);
  return corrections;
}

/** Saves a reviewed link as a new draft entry, logging every field the reviewer changed. */
export async function saveExtraction(
  db: D1Database,
  record: ExtractionRecord,
  input: EntryInput,
  reference: ReferenceData,
  actor: string,
): Promise<number> {
  assertOpen(record);
  const incidentId = await createEntry(db, input, evidenceFor(record), actor);

  const corrections = record.result && record.model ? entryCorrections(toEntryInput(record.result, reference), input) : [];
  await db.batch([
    db
      .prepare(`UPDATE extractions SET status = 'saved', incident_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .bind(incidentId, record.id),
    ...movePeopleToEntry(db, record.id, incidentId, actor),
    ...corrections.map((correction) =>
      db
        .prepare(
          `INSERT INTO review_corrections (extraction_id, incident_id, model, field, model_value, saved_value, actor) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(record.id, incidentId, record.model!, correction.field, JSON.stringify(correction.model), JSON.stringify(correction.saved), actor),
    ),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after) VALUES (?, 'save', 'extraction', ?, ?, ?)`)
      .bind(actor, record.id, incidentId, JSON.stringify({ corrections: corrections.map((correction) => correction.field) })),
  ]);
  return incidentId;
}

export type MergeMode = "evidence" | "update";

/**
 * Adds a reviewed link to an existing entry: as more evidence for the same
 * incident, or as a dated follow-up on its timeline (with its sources added
 * too). A person chooses which, after confirming.
 */
export async function mergeExtraction(
  db: D1Database,
  record: ExtractionRecord,
  targetId: number,
  mode: MergeMode,
  today: string,
  actor: string,
): Promise<void> {
  assertOpen(record);
  const target = await db.prepare(`SELECT id FROM incidents WHERE id = ?`).bind(targetId).first();
  if (!target) throw new EntryNotFoundError();

  await addEvidence(db, targetId, evidenceFor(record), actor);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(`UPDATE extractions SET status = 'merged', incident_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .bind(targetId, record.id),
    ...mergePeopleIntoEntry(db, record.id, targetId, actor),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after) VALUES (?, ?, 'extraction', ?, ?, ?)`)
      .bind(actor, mode === "update" ? "merge_update" : "merge_evidence", record.id, targetId, JSON.stringify({ url: record.sourceUrl })),
  ];
  if (mode === "update") {
    const result = record.result;
    const date = [result?.incident_date, result?.reported_date, record.publishedDate].find((value) => value && /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? today;
    const summary = result?.summary_en?.trim() || record.title || "Follow-up report";
    statements.push(
      db
        .prepare(`INSERT INTO updates (incident_id, update_date, kind, summary_en, summary_ml, source_url, created_by) VALUES (?, ?, 'follow_up', ?, ?, ?, ?)`)
        .bind(targetId, date, summary, result?.summary_ml?.trim() || null, record.sourceUrl, actor),
      db
        .prepare(
          `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after)
           VALUES (?, 'add', 'update', last_insert_rowid(), ?, ?)`,
        )
        .bind(actor, targetId, JSON.stringify({ update_date: date, kind: "follow_up", summary_en: summary, source_url: record.sourceUrl })),
    );
  }
  await db.batch(statements);
}

/** Deletes a poster image no entry and no other open review uses. */
async function deleteExtractionPosterIfUnused(db: D1Database, files: R2Bucket, key: string | null, exceptId: number | null) {
  if (!key) return;
  const used = await db
    .prepare(
      `SELECT 1 FROM evidence WHERE file_key = ?1
       UNION ALL SELECT 1 FROM extractions WHERE poster_key = ?1 AND status = 'open' AND id IS NOT ?2
       LIMIT 1`,
    )
    .bind(key, exceptId)
    .first();
  if (!used) await files.delete(key);
}

export async function discardExtraction(db: D1Database, files: R2Bucket, record: ExtractionRecord, actor: string): Promise<void> {
  assertOpen(record);
  await db.batch([
    db
      .prepare(`UPDATE extractions SET status = 'discarded', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND status = 'open'`)
      .bind(record.id),
    deleteReviewPeople(db, record.id),
  ]);
  await auditExtraction(db, actor, "discard", record.id, null, { url: record.sourceUrl });
  await deleteExtractionPosterIfUnused(db, files, record.poster?.key ?? null, record.id);
}
