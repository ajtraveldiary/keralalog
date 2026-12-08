/**
 * Official figures (build plan step 6): dated statistics such as the state's
 * outstanding debt, entered by hand from primary documents (budget papers,
 * CAG reports, RBI's State Finances study). Gemini never produces them.
 *
 * Each reading keeps who published it. Publishers often disagree (a new
 * government's white paper against the previous government's accounts), so
 * every reading is kept and shown side by side, never averaged or replaced.
 * The source document is archived through the Wayback queue like an entry's
 * sources; a reading is public once its document is archived.
 *
 * Figures are kept apart from incident counts, so nothing is counted twice.
 */
import {
  INDICATOR_TOPIC_VALUES,
  INDICATOR_UNIT_VALUES,
  type IndicatorTopic,
  type IndicatorUnit,
} from "@/lib/entry-vocabulary";
import { isHttpUrl, isIsoDate } from "@/lib/fields";
import { formatIndicatorValue } from "@/lib/format";
import type { ArchiveStatus } from "@/lib/server/entries.server";
import { normaliseUrl } from "@/lib/server/normalise-url.server";

export interface IndicatorDefinition {
  id: number;
  slug: string;
  nameEn: string;
  nameMl: string | null;
  topic: IndicatorTopic;
  unit: IndicatorUnit;
  description: string | null;
}

export interface IndicatorReading {
  id: number;
  indicatorId: number;
  asOf: string;
  periodLabel: string | null;
  value: number;
  publisher: string;
  note: string | null;
  addedBy: string;
  source: {
    id: number;
    url: string;
    title: string | null;
    archiveStatus: Exclude<ArchiveStatus, "none">;
    archiveUrl: string | null;
    archiveError: string | null;
    fileKey: string | null;
  };
}

export class IndicatorError extends Error {
  constructor(
    message: string,
    readonly errors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "IndicatorError";
  }
}

/* ------------------------------------------------------------------ reads */

export async function listIndicators(db: D1Database, topic?: IndicatorTopic): Promise<IndicatorDefinition[]> {
  const { results } = await db
    .prepare(
      `SELECT id, slug, name_en AS nameEn, name_ml AS nameMl, topic, unit, description FROM indicators
       WHERE ?1 IS NULL OR topic = ?1 ORDER BY topic, sort_order, name_en`,
    )
    .bind(topic ?? null)
    .all<IndicatorDefinition>();
  return results;
}

interface ReadingRow {
  id: number;
  indicator_id: number;
  as_of: string;
  period_label: string | null;
  value: number;
  publisher: string;
  note: string | null;
  added_by: string;
  source_id: number;
  url: string;
  title: string | null;
  archive_status: Exclude<ArchiveStatus, "none">;
  archive_url: string | null;
  archive_error: string | null;
  file_key: string | null;
}

function toReading(row: ReadingRow): IndicatorReading {
  return {
    id: row.id,
    indicatorId: row.indicator_id,
    asOf: row.as_of,
    periodLabel: row.period_label,
    value: row.value,
    publisher: row.publisher,
    note: row.note,
    addedBy: row.added_by,
    source: {
      id: row.source_id,
      url: row.url,
      title: row.title,
      archiveStatus: row.archive_status,
      archiveUrl: row.archive_status === "archived" ? row.archive_url : null,
      archiveError: row.archive_error,
      fileKey: row.file_key,
    },
  };
}

/**
 * Readings, oldest first. `publicOnly` keeps those whose source document is
 * archived: the only readings public pages show.
 */
export async function listReadings(
  db: D1Database,
  { publicOnly, topic }: { publicOnly: boolean; topic?: IndicatorTopic },
): Promise<IndicatorReading[]> {
  const { results } = await db
    .prepare(
      `SELECT v.id, v.indicator_id, v.as_of, v.period_label, v.value, v.publisher, v.note, v.added_by, v.source_id,
              s.url, s.title, s.archive_status, s.archive_url, s.archive_error, s.file_key
       FROM indicator_values v
       JOIN indicator_sources s ON s.id = v.source_id
       JOIN indicators d ON d.id = v.indicator_id
       WHERE (?1 = 0 OR s.archive_status = 'archived') AND (?2 IS NULL OR d.topic = ?2)
       ORDER BY v.indicator_id, v.as_of, v.publisher`,
    )
    .bind(publicOnly ? 1 : 0, topic ?? null)
    .all<ReadingRow>();
  return results.map(toReading);
}

/* --------------------------------------------------------- public figures */

export interface PublicReading {
  publisher: string;
  value: number;
  text: string;
  note: string | null;
  sourceUrl: string;
  sourceTitle: string | null;
  archiveUrl: string | null;
  fileUrl: string | null;
}

export interface PublicIndicator {
  slug: string;
  nameEn: string;
  nameMl: string | null;
  unit: IndicatorUnit;
  description: string | null;
  /** Publishers in the order they first appear (oldest reading first); their colour follows this order. */
  publishers: string[];
  /** One row per date, every publisher's reading for it. */
  rows: { asOf: string; periodLabel: string | null; readings: PublicReading[]; publishersDiffer: boolean }[];
}

/**
 * Groups readings by indicator and date. Where two publishers give different
 * values for the same date, the row says so and keeps both.
 */
export function groupIndicators(definitions: readonly IndicatorDefinition[], readings: readonly IndicatorReading[]): PublicIndicator[] {
  return definitions
    .map((definition) => {
      const own = readings.filter((reading) => reading.indicatorId === definition.id);
      const publishers: string[] = [];
      const byDate = new Map<string, IndicatorReading[]>();
      for (const reading of [...own].sort((a, b) => a.asOf.localeCompare(b.asOf))) {
        if (!publishers.includes(reading.publisher)) publishers.push(reading.publisher);
        byDate.set(reading.asOf, [...(byDate.get(reading.asOf) ?? []), reading]);
      }
      return {
        slug: definition.slug,
        nameEn: definition.nameEn,
        nameMl: definition.nameMl,
        unit: definition.unit,
        description: definition.description,
        publishers,
        rows: [...byDate].map(([asOf, group]) => {
          const sorted = [...group].sort((a, b) => publishers.indexOf(a.publisher) - publishers.indexOf(b.publisher));
          return {
            asOf,
            periodLabel: sorted.find((reading) => reading.periodLabel)?.periodLabel ?? null,
            publishersDiffer: new Set(sorted.map((reading) => reading.value)).size > 1,
            readings: sorted.map((reading) => ({
              publisher: reading.publisher,
              value: reading.value,
              text: formatIndicatorValue(reading.value, definition.unit),
              note: reading.note,
              sourceUrl: reading.source.url,
              sourceTitle: reading.source.title,
              archiveUrl: reading.source.archiveUrl,
              fileUrl: reading.source.fileKey ? `/${reading.source.fileKey}` : null,
            })),
          };
        }),
      };
    })
    .filter((indicator) => indicator.rows.length > 0);
}

/** The state-finance figures public pages show: archived readings only. */
export async function publicStateFinanceFigures(db: D1Database): Promise<PublicIndicator[]> {
  const [definitions, readings] = await Promise.all([
    listIndicators(db, "state_finances"),
    listReadings(db, { publicOnly: true, topic: "state_finances" }),
  ]);
  return groupIndicators(definitions, readings);
}

/* ----------------------------------------------------------------- writes */

export interface ReadingInput {
  indicatorId: number;
  asOf: string;
  periodLabel: string | null;
  value: number;
  publisher: string;
  sourceUrl: string;
  sourceTitle: string | null;
  note: string | null;
}

function text(form: FormData, name: string, max: number): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export function parseReadingForm(form: FormData, today: string): { input: ReadingInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const indicatorId = Number(form.get("indicator_id"));
  if (!Number.isInteger(indicatorId) || indicatorId <= 0) errors.indicator_id = "Choose the figure.";
  const asOf = text(form, "as_of", 10);
  if (!asOf || !isIsoDate(asOf)) errors.as_of = "Enter the date the figure refers to, such as the last day of the financial year.";
  else if (asOf > today) errors.as_of = "Projections aren't recorded: enter a date that has passed.";
  const valueText = text(form, "value", 40)?.replaceAll(",", "") ?? "";
  const value = Number(valueText);
  if (!valueText || !Number.isFinite(value)) errors.value = "Enter the figure as a number, in the figure's unit.";
  const publisher = text(form, "publisher", 200);
  if (!publisher) errors.publisher = "Say who published the figure (Finance Department, CAG, RBI…).";
  const sourceUrl = text(form, "source_url", 2000);
  if (!sourceUrl || !isHttpUrl(sourceUrl)) errors.source_url = "Link the document the figure is printed in.";
  if (Object.keys(errors).length > 0) return { input: null, errors };
  return {
    input: {
      indicatorId,
      asOf: asOf!,
      periodLabel: text(form, "period_label", 60),
      value,
      publisher: publisher!,
      sourceUrl: sourceUrl!,
      sourceTitle: text(form, "source_title", 300),
      note: text(form, "note", 1000),
    },
    errors,
  };
}

/**
 * Adds a reading. Its document is stored once (by normalised link) and
 * queued for archiving the first time it is seen. Returns the source id and
 * whether it is new, so the caller can send it to the archive queue.
 */
export async function addReading(db: D1Database, input: ReadingInput, actor: string): Promise<{ sourceId: number; sourceIsNew: boolean }> {
  const indicator = await db.prepare(`SELECT id FROM indicators WHERE id = ?`).bind(input.indicatorId).first();
  if (!indicator) throw new IndicatorError("Not saved.", { indicator_id: "Choose one of the listed figures." });

  const duplicate = await db
    .prepare(`SELECT 1 FROM indicator_values WHERE indicator_id = ? AND as_of = ? AND publisher = ?`)
    .bind(input.indicatorId, input.asOf, input.publisher)
    .first();
  if (duplicate) {
    throw new IndicatorError("Not saved: this reading is already recorded.", {
      publisher: "This publisher's figure for that date is already recorded. Remove it first to replace it.",
    });
  }

  const normalised = normaliseUrl(input.sourceUrl);
  let source = await db.prepare(`SELECT id FROM indicator_sources WHERE normalized_url = ?`).bind(normalised).first<{ id: number }>();
  const sourceIsNew = source === null;
  if (!source) {
    const [inserted] = await db.batch<{ id: number }>([
      db
        .prepare(
          `INSERT INTO indicator_sources (url, normalized_url, title, added_by, archive_updated_at)
           VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) RETURNING id`,
        )
        .bind(input.sourceUrl, normalised, input.sourceTitle, actor),
      db
        .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, after) VALUES (?, 'add', 'indicator_source', last_insert_rowid(), ?)`)
        .bind(actor, JSON.stringify({ url: input.sourceUrl, title: input.sourceTitle })),
    ]);
    source = inserted.results[0];
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO indicator_values (indicator_id, as_of, period_label, value, publisher, source_id, note, added_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(input.indicatorId, input.asOf, input.periodLabel, input.value, input.publisher, source.id, input.note, actor),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, after) VALUES (?, 'add', 'indicator_value', last_insert_rowid(), ?)`)
      .bind(actor, JSON.stringify({ ...input, sourceId: source.id })),
  ]);
  return { sourceId: source.id, sourceIsNew };
}

export async function removeReading(db: D1Database, readingId: number, actor: string): Promise<void> {
  const before = await db
    .prepare(`SELECT indicator_id, as_of, period_label, value, publisher, source_id, note FROM indicator_values WHERE id = ?`)
    .bind(readingId)
    .first();
  if (!before) throw new IndicatorError("That reading no longer exists.");
  await db.batch([
    db.prepare(`DELETE FROM indicator_values WHERE id = ?`).bind(readingId),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, before) VALUES (?, 'remove', 'indicator_value', ?, ?)`)
      .bind(actor, readingId, JSON.stringify(before)),
  ]);
}

export interface IndicatorInput {
  nameEn: string;
  nameMl: string | null;
  topic: IndicatorTopic;
  unit: IndicatorUnit;
  description: string | null;
}

export function parseIndicatorForm(form: FormData): { input: IndicatorInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const nameEn = text(form, "name_en", 120);
  if (!nameEn) errors.name_en = "Name the figure as the documents name it.";
  const topic = text(form, "topic", 40);
  if (!topic || !(INDICATOR_TOPIC_VALUES as readonly string[]).includes(topic)) errors.topic = "Choose where the figure belongs.";
  const unit = text(form, "unit", 40);
  if (!unit || !(INDICATOR_UNIT_VALUES as readonly string[]).includes(unit)) errors.unit = "Choose the figure's unit.";
  if (Object.keys(errors).length > 0) return { input: null, errors };
  return {
    input: {
      nameEn: nameEn!,
      nameMl: text(form, "name_ml", 200),
      topic: topic as IndicatorTopic,
      unit: unit as IndicatorUnit,
      description: text(form, "description", 500),
    },
    errors,
  };
}

/** "Doctor vacancies (sanctioned posts)" → "doctor-vacancies-sanctioned-posts". */
export function indicatorSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "figure"
  );
}

export async function addIndicator(db: D1Database, input: IndicatorInput, actor: string): Promise<void> {
  const slug = indicatorSlug(input.nameEn);
  const taken = await db.prepare(`SELECT 1 FROM indicators WHERE slug = ?`).bind(slug).first();
  if (taken) throw new IndicatorError("Not saved.", { name_en: "A figure with this name already exists." });
  await db.batch([
    db
      .prepare(
        `INSERT INTO indicators (slug, name_en, name_ml, topic, unit, description, sort_order, created_by)
         VALUES (?, ?, ?, ?, ?, ?, (SELECT coalesce(max(sort_order), 0) + 1 FROM indicators), ?)`,
      )
      .bind(slug, input.nameEn, input.nameMl, input.topic, input.unit, input.description, actor),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, after) VALUES (?, 'create', 'indicator', last_insert_rowid(), ?)`)
      .bind(actor, JSON.stringify({ slug, ...input })),
  ]);
}
