/**
 * Follow-ups on an entry's timeline (build plan step 6): inquiry reports,
 * court orders, cancelled or regularised appointments, and corruption case
 * stage changes. Each update needs a source link, which is also added to the
 * entry's sources (so it is archived like any other) unless it is one already.
 * Every add and removal is written to audit_log.
 */
import {
  CORRUPTION_SLUG,
  isCaseStage,
  UPDATE_KIND_VALUES,
  type CaseStage,
  type UpdateKind,
} from "@/lib/entry-vocabulary";
import { isHttpUrl, isIsoDate } from "@/lib/fields";
import { addEvidence, EntryNotFoundError, EntryValidationError } from "@/lib/server/entries.server";
import type { FieldErrors } from "@/lib/server/entry-form.server";
import { normaliseUrl } from "@/lib/server/normalise-url.server";

export interface UpdateInput {
  date: string;
  kind: UpdateKind;
  caseStage: CaseStage | null;
  summaryEn: string;
  summaryMl: string | null;
  sourceUrl: string;
  /** How to file the link if it isn't a source of the entry yet. */
  sourceType: "article" | "document";
  outlet: string | null;
}

export interface UpdateRow {
  id: number;
  date: string;
  kind: string;
  caseStage: CaseStage | null;
  summaryEn: string;
  summaryMl: string | null;
  sourceUrl: string | null;
  createdBy: string;
  createdAt: string;
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

function text(form: FormData, name: string, max: number): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** Reads the add-update form; errors are keyed by field name. */
export function parseUpdateForm(form: FormData, today: string): { input: UpdateInput | null; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const date = text(form, "update_date", 10);
  if (!date || !isIsoDate(date)) errors.update_date = "Enter the date of the follow-up.";
  else if (date > today) errors.update_date = "The date can't be in the future.";

  const kind = text(form, "kind", 40);
  if (!kind || !(UPDATE_KIND_VALUES as readonly string[]).includes(kind)) errors.kind = "Choose what kind of follow-up this is.";

  const stageRaw = text(form, "case_stage", 20);
  if (stageRaw && !isCaseStage(stageRaw)) errors.case_stage = "Choose one of the listed stages.";
  if (kind === "case_stage" && !stageRaw) errors.case_stage = "Choose the stage the case has reached.";

  const summaryEn = text(form, "summary_en", 1000);
  if (!summaryEn) errors.summary_en = "Say in a sentence or two what happened, from the source.";

  const sourceUrl = text(form, "source_url", 2000);
  if (!sourceUrl || !isHttpUrl(sourceUrl)) errors.source_url = "Link the news report or official document this comes from.";

  const sourceType = text(form, "source_type", 20) === "document" ? "document" : "article";

  if (Object.keys(errors).length > 0) return { input: null, errors };
  return {
    input: {
      date: date!,
      kind: kind as UpdateKind,
      caseStage: stageRaw as CaseStage | null,
      summaryEn: summaryEn!,
      summaryMl: text(form, "summary_ml", 1000),
      sourceUrl: sourceUrl!,
      sourceType,
      outlet: text(form, "outlet", 200),
    },
    errors,
  };
}

export async function listUpdates(db: D1Database, incidentId: number): Promise<UpdateRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, update_date AS date, kind, case_stage AS caseStage, summary_en AS summaryEn, summary_ml AS summaryMl,
              source_url AS sourceUrl, created_by AS createdBy, created_at AS createdAt
       FROM updates WHERE incident_id = ? ORDER BY update_date, id`,
    )
    .bind(incidentId)
    .all<UpdateRow>();
  return results;
}

async function hasCategory(db: D1Database, incidentId: number, slug: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM incident_categories ic JOIN categories c ON c.id = ic.category_id
       WHERE ic.incident_id = ? AND c.slug = ?`,
    )
    .bind(incidentId, slug)
    .first();
  return row !== null;
}

/**
 * Adds a follow-up. A case stage only goes on an entry that carries the
 * Corruption category. The source link is added to the entry's sources when
 * it isn't there yet; a link stored on another entry is refused.
 * Returns whether a new source was added (the caller sends it to the archive queue).
 */
export async function addUpdate(db: D1Database, incidentId: number, input: UpdateInput, actor: string): Promise<{ sourceAdded: boolean }> {
  const entry = await db.prepare(`SELECT id FROM incidents WHERE id = ?`).bind(incidentId).first();
  if (!entry) throw new EntryNotFoundError();

  if (input.caseStage && !(await hasCategory(db, incidentId, CORRUPTION_SLUG))) {
    throw new EntryValidationError("Not saved.", {
      case_stage: "Case stages are for corruption entries. Add the Corruption category to the entry first.",
    });
  }

  const holder = await db
    .prepare(`SELECT incident_id FROM evidence WHERE normalized_url = ?`)
    .bind(normaliseUrl(input.sourceUrl))
    .first<{ incident_id: number }>();
  if (holder && holder.incident_id !== incidentId) {
    throw new EntryValidationError("Not saved: this link is already stored.", {
      source_url: `This link is a source of entry #${holder.incident_id}. If it is the same story, add the update there.`,
    });
  }
  if (!holder) {
    await addEvidence(
      db,
      incidentId,
      [{ type: input.sourceType, url: input.sourceUrl, outlet: input.outlet, title: null, publishedDate: input.date, description: null }],
      actor,
    );
  }

  const stored = {
    update_date: input.date,
    kind: input.kind,
    case_stage: input.caseStage,
    summary_en: input.summaryEn,
    summary_ml: input.summaryMl,
    source_url: input.sourceUrl,
  };
  await db.batch([
    db
      .prepare(
        `INSERT INTO updates (incident_id, update_date, kind, case_stage, summary_en, summary_ml, source_url, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(incidentId, input.date, input.kind, input.caseStage, input.summaryEn, input.summaryMl, input.sourceUrl, actor),
    db
      .prepare(
        `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after)
         VALUES (?, 'add', 'update', last_insert_rowid(), ?, ?)`,
      )
      .bind(actor, incidentId, JSON.stringify(stored)),
    db.prepare(`UPDATE incidents SET updated_at = ${NOW}, updated_by = ? WHERE id = ?`).bind(actor, incidentId),
  ]);
  return { sourceAdded: !holder };
}

/** Removes a follow-up. Its source stays among the entry's sources. */
export async function removeUpdate(db: D1Database, incidentId: number, updateId: number, actor: string): Promise<void> {
  const before = await db
    .prepare(
      `SELECT update_date, kind, case_stage, summary_en, summary_ml, source_url FROM updates WHERE id = ? AND incident_id = ?`,
    )
    .bind(updateId, incidentId)
    .first();
  if (!before) throw new EntryNotFoundError();
  await db.batch([
    db.prepare(`DELETE FROM updates WHERE id = ? AND incident_id = ?`).bind(updateId, incidentId),
    db
      .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, before) VALUES (?, 'remove', 'update', ?, ?, ?)`)
      .bind(actor, updateId, incidentId, JSON.stringify(before)),
    db.prepare(`UPDATE incidents SET updated_at = ${NOW}, updated_by = ? WHERE id = ?`).bind(actor, incidentId),
  ]);
}
