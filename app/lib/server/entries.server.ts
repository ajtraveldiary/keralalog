/**
 * Entries: create, update, status changes and evidence, each written in one
 * D1 batch (a single transaction) together with its audit_log row. Every
 * status change and evidence change goes through the evidence rules.
 *
 * Workflow: draft / needs_article → pending_review → verified ("approved").
 * Nothing is public until approved (build plan step 5 reads only verified).
 */
import {
  GOVERNMENT_TOOK_OFFICE,
  HARM_NUMBER_FIELDS,
  type EntryType,
  type EvidenceType,
  type WorkflowStatus,
} from "@/lib/entry-vocabulary";
import type { FieldValues } from "@/lib/fields";
import type { EntryInput, FieldErrors } from "@/lib/server/entry-form.server";
import {
  assertCanAddEvidence,
  assertCanHoldStatus,
  assertCanRemoveEvidence,
  draftStatusFor,
  hasPrimaryEvidence,
  NEEDS_PRIMARY_MESSAGE,
} from "@/lib/server/evidence-rules.server";
import { assignMinistersStatement } from "@/lib/server/minister.server";
import { normaliseUrl } from "@/lib/server/normalise-url.server";

/* ------------------------------------------------------------------ errors */

/** The entry can't be saved or moved as asked; `errors` are keyed by form field. */
export class EntryValidationError extends Error {
  constructor(
    message: string,
    readonly errors: FieldErrors = {},
  ) {
    super(message);
    this.name = "EntryValidationError";
  }
}

export class EntryNotFoundError extends Error {
  constructor() {
    super("Entry not found.");
    this.name = "EntryNotFoundError";
  }
}

/* -------------------------------------------------------------- readiness */

/**
 * What an entry still needs before it can go to review or stay approved.
 * Empty when ready. Keys match the entry form's field names.
 */
export function checkReadiness(input: EntryInput, evidence: readonly EvidenceType[]): FieldErrors {
  const errors: FieldErrors = {};

  if (!hasPrimaryEvidence(evidence)) errors.evidence = NEEDS_PRIMARY_MESSAGE;
  if (!input.inclusionRule) errors.inclusion_rule = "Choose the inclusion rule this entry meets.";
  if (!input.stateResponsible) {
    errors.state_responsible =
      "Only failures the state government is responsible for are recorded. If a state department also failed, mark the state as responsible.";
  }
  if (!input.summaryEn) errors.summary_en = "Write the English summary.";
  if (!input.incidentDate) errors.incident_date = "Enter the incident date.";
  if (input.departmentIds.length === 0) errors.departments = "Choose at least one department.";
  if (!input.statewide && input.districtIds.length === 0) {
    errors.districts = "Choose at least one district, or mark the entry as statewide.";
  }
  if (input.categoryIds.length === 0) {
    errors.categories = "Choose at least one category.";
  } else if (input.primaryCategoryId === null || !input.categoryIds.includes(input.primaryCategoryId)) {
    errors.primary_category = "Mark one of the categories as primary.";
  }

  const earlier = [input.causeDate, input.incidentDate].some((date) => date !== null && date < GOVERNMENT_TOOK_OFFICE);
  if (earlier && !input.backgroundNote) {
    errors.background_note =
      "This began before the current government took office. Add a Background note saying so, so readers can judge responsibility.";
  }

  return errors;
}

/* ---------------------------------------------------------------- columns */

type ColumnValue = string | number | null;

/** The `incidents` columns an entry form writes, in a fixed order. */
function entryColumns(input: EntryInput): [string, ColumnValue][] {
  const flag = (value: boolean) => (value ? 1 : 0);
  return [
    ["entry_type", input.entryType],
    ["inclusion_rule", input.inclusionRule],
    ["headline_en", input.headlineEn],
    ["summary_en", input.summaryEn],
    ["summary_ml", input.summaryMl],
    ["background_note", input.backgroundNote],
    ["cause_date", input.causeDate],
    ["incident_date", input.incidentDate],
    ["reported_date", input.reportedDate],
    ["statewide", flag(input.statewide)],
    ["place", input.place],
    ["institution", input.institution],
    ...HARM_NUMBER_FIELDS.map(({ key }): [string, ColumnValue] => [key, input.harm[key]]),
    ["harm_other", input.harmOther],
    ["service_suspended", input.serviceSuspended],
    ["service_suspended_since", input.serviceSuspendedSince],
    ["areas_affected", input.areasAffected],
    ["affected_groups", JSON.stringify(input.affectedGroups)],
    ["season", input.season],
    ["govt_response", input.govtResponse],
    ["outcome", input.outcome],
    ["accuracy", input.accuracy],
    ["accuracy_note", input.accuracyNote],
    ["political_allegation", flag(input.politicalAllegation)],
    ["fiscal_stress", flag(input.fiscalStress)],
    ["state_responsible", flag(input.stateResponsible)],
    ["type_fields", JSON.stringify(input.typeFields)],
    ["category_fields", JSON.stringify(input.categoryFields)],
  ];
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/**
 * An incident id for statements in a batch. "last" is the incident inserted
 * earlier in the same batch: D1 runs a batch as one transaction and applies
 * writes one at a time, so max(id) inside it is that row.
 */
type IncidentRef = number | "last";

function idSql(ref: IncidentRef): { sql: string; params: number[] } {
  return ref === "last" ? { sql: "(SELECT max(id) FROM incidents)", params: [] } : { sql: "?", params: [ref] };
}

function relationStatements(db: D1Database, ref: IncidentRef, input: EntryInput): D1PreparedStatement[] {
  const id = idSql(ref);
  const statements: D1PreparedStatement[] = [];

  for (const categoryId of input.categoryIds) {
    statements.push(
      db
        .prepare(`INSERT INTO incident_categories (incident_id, category_id, is_primary) VALUES (${id.sql}, ?, ?)`)
        .bind(...id.params, categoryId, categoryId === input.primaryCategoryId ? 1 : 0),
    );
  }
  for (const departmentId of input.departmentIds) {
    statements.push(
      db.prepare(`INSERT INTO incident_departments (incident_id, department_id) VALUES (${id.sql}, ?)`).bind(...id.params, departmentId),
    );
  }
  for (const districtId of input.districtIds) {
    statements.push(
      db.prepare(`INSERT INTO incident_districts (incident_id, district_id) VALUES (${id.sql}, ?)`).bind(...id.params, districtId),
    );
  }
  for (const agency of input.agencies) {
    statements.push(
      db
        .prepare(`INSERT INTO incident_agencies (incident_id, agency_id, role_in_failure) VALUES (${id.sql}, ?, ?)`)
        .bind(...id.params, agency.agencyId, agency.role),
    );
  }
  statements.push(assignMinistersStatement(db, ref));
  return statements;
}

function auditStatement(
  db: D1Database,
  entry: { actor: string; action: string; entity: "incident" | "evidence"; entityId?: IncidentRef | number; incident: IncidentRef },
  before: unknown,
  after: unknown,
): D1PreparedStatement {
  const incident = idSql(entry.incident);
  const entity =
    entry.entityId === undefined ? incident : entry.entityId === "last" ? idSql("last") : idSql(entry.entityId);
  return db
    .prepare(
      `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, before, after)
       VALUES (?, ?, ?, ${entity.sql}, ${incident.sql}, ?, ?)`,
    )
    .bind(
      entry.actor,
      entry.action,
      entry.entity,
      ...entity.params,
      ...incident.params,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
    );
}

/* --------------------------------------------------------------- evidence */

/** A poster image already stored in R2 (evidence-files.server.ts). */
export interface StoredPosterRef {
  key: string;
  hash: string;
  width: number;
  height: number;
}

export interface NewEvidence {
  type: EvidenceType;
  /** For a poster: where the outlet published it. */
  url: string;
  outlet: string | null;
  title: string | null;
  publishedDate: string | null;
  description: string | null;
  /** YouTube oEmbed thumbnail, stored only. */
  thumbnailUrl?: string | null;
  /** Posters only. */
  poster?: StoredPosterRef;
}

export type ArchiveStatus = "none" | "queued" | "pending" | "archived" | "failed";

export interface EvidenceRow {
  id: number;
  type: EvidenceType;
  url: string | null;
  outlet: string | null;
  title: string | null;
  publishedDate: string | null;
  description: string | null;
  addedBy: string;
  addedAt: string;
  archiveStatus: ArchiveStatus;
  archiveUrl: string | null;
  archiveError: string | null;
  archivedAt: string | null;
  fileKey: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
}

/** Links go to the Wayback queue; posters are stored in R2 instead. */
export function initialArchiveStatus(type: EvidenceType): ArchiveStatus {
  return type === "poster" ? "none" : "queued";
}

/**
 * Refuses links and poster images already stored, naming the entry that
 * holds them. Returns each item's normalised link (null for posters).
 */
async function assertNewSources(db: D1Database, items: readonly NewEvidence[]): Promise<(string | null)[]> {
  const normalised = items.map((item) => (item.type === "poster" ? null : normaliseUrl(item.url)));
  const links = normalised.filter((value): value is string => value !== null);
  if (new Set(links).size !== links.length) {
    throw new EntryValidationError("Not saved: duplicate link.", { evidence_url: "The same link was given twice." });
  }
  if (links.length > 0) {
    const placeholders = links.map(() => "?").join(", ");
    const existing = await db
      .prepare(`SELECT incident_id FROM evidence WHERE normalized_url IN (${placeholders}) LIMIT 1`)
      .bind(...links)
      .first<{ incident_id: number }>();
    if (existing) {
      const message = `This link is already stored, on entry #${existing.incident_id}. Add any new detail there instead.`;
      throw new EntryValidationError("Not saved: this link is already stored.", { evidence_url: message });
    }
  }
  for (const item of items) {
    if (item.type !== "poster") continue;
    if (!item.poster) throw new EntryValidationError("Not saved: the poster image is missing.", { poster_file: "Add the image." });
    const holder = await findPosterHolder(db, item.poster.hash);
    if (holder !== null) {
      throw new EntryValidationError("Not saved: this poster is already stored.", {
        poster_file: `This poster is already stored, on entry #${holder}.`,
      });
    }
  }
  return normalised;
}

/** The entry that already holds a poster image with this hash, if any. */
export async function findPosterHolder(db: D1Database, hash: string): Promise<number | null> {
  const row = await db
    .prepare(`SELECT incident_id FROM evidence WHERE type = 'poster' AND file_hash = ?`)
    .bind(hash)
    .first<{ incident_id: number }>();
  return row?.incident_id ?? null;
}

function evidenceInsert(
  db: D1Database,
  ref: IncidentRef,
  item: NewEvidence,
  normalisedUrl: string | null,
  actor: string,
): D1PreparedStatement {
  const id = idSql(ref);
  const archiveStatus = initialArchiveStatus(item.type);
  return db
    .prepare(
      `INSERT INTO evidence (incident_id, type, url, normalized_url, outlet, title, published_date, description, added_by,
                             archive_status, archive_updated_at, thumbnail_url, file_key, file_hash, image_width, image_height)
       VALUES (${id.sql}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${NOW}, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ...id.params,
      item.type,
      item.url,
      normalisedUrl,
      item.outlet,
      item.title,
      item.publishedDate,
      item.description,
      actor,
      archiveStatus,
      item.thumbnailUrl ?? null,
      item.poster?.key ?? null,
      item.poster?.hash ?? null,
      item.poster?.width ?? null,
      item.poster?.height ?? null,
    );
}

/** What the audit log records for a new item (the image itself lives in R2). */
function auditableEvidence(item: NewEvidence) {
  const { poster, ...rest } = item;
  return poster ? { ...rest, fileKey: poster.key, fileHash: poster.hash } : rest;
}

async function evidenceFor(db: D1Database, incidentId: number): Promise<EvidenceRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, type, url, outlet, title, published_date AS publishedDate, description,
              added_by AS addedBy, added_at AS addedAt,
              archive_status AS archiveStatus, archive_url AS archiveUrl, archive_error AS archiveError,
              archived_at AS archivedAt, file_key AS fileKey, image_width AS imageWidth, image_height AS imageHeight
       FROM evidence WHERE incident_id = ?
       ORDER BY CASE type WHEN 'article' THEN 0 WHEN 'document' THEN 1 WHEN 'youtube' THEN 2 ELSE 3 END, id`,
    )
    .bind(incidentId)
    .all<EvidenceRow>();
  return results;
}

/* ------------------------------------------------------------------ reads */

export interface EntryRecord {
  id: number;
  status: WorkflowStatus;
  input: EntryInput;
  evidence: EvidenceRow[];
  /** Minister in charge per department, as filled by the Worker. */
  ministers: { departmentId: number; ministerName: string | null }[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

type IncidentRow = Record<string, string | number | null>;

function rowToInput(
  row: IncidentRow,
  relations: {
    categories: { category_id: number; is_primary: number }[];
    departments: { department_id: number }[];
    districts: { district_id: number }[];
    agencies: { agency_id: number; role_in_failure: string | null }[];
  },
): EntryInput {
  const str = (key: string) => (row[key] as string | null) ?? null;
  const harm = Object.fromEntries(
    HARM_NUMBER_FIELDS.map(({ key }) => [key, (row[key] as number | null) ?? null]),
  ) as EntryInput["harm"];
  return {
    entryType: row.entry_type as EntryType,
    inclusionRule: str("inclusion_rule"),
    headlineEn: row.headline_en as string,
    summaryEn: str("summary_en"),
    summaryMl: str("summary_ml"),
    backgroundNote: str("background_note"),
    causeDate: str("cause_date"),
    incidentDate: str("incident_date"),
    reportedDate: str("reported_date"),
    statewide: row.statewide === 1,
    place: str("place"),
    institution: str("institution"),
    harm,
    harmOther: str("harm_other"),
    serviceSuspended: str("service_suspended"),
    serviceSuspendedSince: str("service_suspended_since"),
    areasAffected: str("areas_affected"),
    affectedGroups: JSON.parse(row.affected_groups as string) as string[],
    season: str("season"),
    govtResponse: str("govt_response"),
    outcome: row.outcome as string,
    accuracy: row.accuracy as string,
    accuracyNote: str("accuracy_note"),
    politicalAllegation: row.political_allegation === 1,
    fiscalStress: row.fiscal_stress === 1,
    stateResponsible: row.state_responsible === 1,
    typeFields: JSON.parse(row.type_fields as string) as FieldValues,
    categoryFields: JSON.parse(row.category_fields as string) as Record<string, FieldValues>,
    categoryIds: relations.categories.map((category) => category.category_id),
    primaryCategoryId: relations.categories.find((category) => category.is_primary === 1)?.category_id ?? null,
    departmentIds: relations.departments.map((department) => department.department_id),
    districtIds: relations.districts.map((district) => district.district_id),
    agencies: relations.agencies.map((agency) => ({ agencyId: agency.agency_id, role: agency.role_in_failure })),
  };
}

export async function getEntry(db: D1Database, id: number): Promise<EntryRecord> {
  const [incident, categories, departments, districts, agencies] = await db.batch([
    db.prepare(`SELECT * FROM incidents WHERE id = ?`).bind(id),
    db.prepare(`SELECT category_id, is_primary FROM incident_categories WHERE incident_id = ?`).bind(id),
    db
      .prepare(
        `SELECT d.department_id, m.name_en AS minister_name
         FROM incident_departments d LEFT JOIN ministers m ON m.id = d.minister_id
         WHERE d.incident_id = ?`,
      )
      .bind(id),
    db.prepare(`SELECT district_id FROM incident_districts WHERE incident_id = ?`).bind(id),
    db.prepare(`SELECT agency_id, role_in_failure FROM incident_agencies WHERE incident_id = ?`).bind(id),
  ]);

  const row = incident.results[0] as IncidentRow | undefined;
  if (!row) throw new EntryNotFoundError();

  const departmentRows = departments.results as { department_id: number; minister_name: string | null }[];
  return {
    id,
    status: row.workflow_status as WorkflowStatus,
    input: rowToInput(row, {
      categories: categories.results as { category_id: number; is_primary: number }[],
      departments: departmentRows,
      districts: districts.results as { district_id: number }[],
      agencies: agencies.results as { agency_id: number; role_in_failure: string | null }[],
    }),
    evidence: await evidenceFor(db, id),
    ministers: departmentRows.map((department) => ({
      departmentId: department.department_id,
      ministerName: department.minister_name,
    })),
    createdAt: row.created_at as string,
    createdBy: row.created_by as string,
    updatedAt: row.updated_at as string,
    updatedBy: row.updated_by as string,
    approvedAt: (row.approved_at as string | null) ?? null,
    approvedBy: (row.approved_by as string | null) ?? null,
  };
}

export interface EntrySummary {
  id: number;
  headline: string;
  entryType: EntryType;
  status: WorkflowStatus;
  incidentDate: string | null;
  updatedAt: string;
  primaryCategory: string | null;
  primaryEvidence: number;
  supportingEvidence: number;
  /** Articles and documents with a Wayback snapshot: an approved entry needs one to be public. */
  archivedPrimaryEvidence: number;
}

export async function listEntries(db: D1Database, status: WorkflowStatus | null): Promise<EntrySummary[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.headline_en AS headline, i.entry_type AS entryType, i.workflow_status AS status,
              i.incident_date AS incidentDate, i.updated_at AS updatedAt,
              (SELECT c.name_en FROM incident_categories ic JOIN categories c ON c.id = ic.category_id
               WHERE ic.incident_id = i.id AND ic.is_primary = 1) AS primaryCategory,
              (SELECT count(*) FROM evidence e WHERE e.incident_id = i.id AND e.type IN ('article', 'document')) AS primaryEvidence,
              (SELECT count(*) FROM evidence e WHERE e.incident_id = i.id AND e.type IN ('youtube', 'poster')) AS supportingEvidence,
              (SELECT count(*) FROM evidence e WHERE e.incident_id = i.id AND e.type IN ('article', 'document')
                 AND e.archive_status = 'archived') AS archivedPrimaryEvidence
       FROM incidents i
       WHERE ?1 IS NULL OR i.workflow_status = ?1
       ORDER BY i.updated_at DESC
       LIMIT 200`,
    )
    .bind(status)
    .all<EntrySummary>();
  return results;
}

export async function countEntriesByStatus(db: D1Database): Promise<Record<WorkflowStatus, number>> {
  const { results } = await db
    .prepare(`SELECT workflow_status AS status, count(*) AS count FROM incidents GROUP BY workflow_status`)
    .all<{ status: WorkflowStatus; count: number }>();
  const counts: Record<WorkflowStatus, number> = { draft: 0, needs_article: 0, pending_review: 0, verified: 0 };
  for (const row of results) counts[row.status] = row.count;
  return counts;
}

/* ----------------------------------------------------------------- writes */

/** Creates an entry, with any first evidence, as a draft or "needs article". Returns its id. */
export async function createEntry(
  db: D1Database,
  input: EntryInput,
  evidence: readonly NewEvidence[],
  actor: string,
): Promise<number> {
  const types = evidence.map((item) => item.type);
  assertCanAddEvidence([], types);
  const normalised = evidence.length > 0 ? await assertNewSources(db, evidence) : [];
  const status = draftStatusFor(types);

  const columns = entryColumns(input);
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO incidents (${columns.map(([name]) => name).join(", ")}, workflow_status, created_by, updated_by)
         VALUES (${columns.map(() => "?").join(", ")}, ?, ?, ?)`,
      )
      .bind(...columns.map(([, value]) => value), status, actor, actor),
    ...relationStatements(db, "last", input),
    ...evidence.map((item, index) => evidenceInsert(db, "last", item, normalised[index], actor)),
    auditStatement(db, { actor, action: "create", entity: "incident", incident: "last" }, null, { status, ...input, evidence: evidence.map(auditableEvidence) }),
    db.prepare(`SELECT max(id) AS id FROM incidents`),
  ];

  const results = await db.batch<{ id: number }>(statements);
  return results.at(-1)!.results[0].id;
}

/**
 * Saves edits. A draft's status follows its evidence (draft or needs
 * article); an entry in review or approved keeps its status and must still be
 * complete. `expectedUpdatedAt` refuses a save over someone else's newer one.
 */
export async function updateEntry(
  db: D1Database,
  id: number,
  input: EntryInput,
  actor: string,
  expectedUpdatedAt?: string | null,
): Promise<void> {
  const current = await getEntry(db, id);
  if (expectedUpdatedAt && expectedUpdatedAt !== current.updatedAt) {
    throw new EntryValidationError(
      `This entry was changed by ${current.updatedBy} after you opened it. Reload the page to see their changes, then make yours again.`,
    );
  }

  const types = current.evidence.map((item) => item.type);
  let status = current.status;
  if (status === "draft" || status === "needs_article") {
    status = draftStatusFor(types);
  } else {
    const missing = checkReadiness(input, types);
    if (Object.keys(missing).length > 0) {
      throw new EntryValidationError("An entry in review or approved must stay complete. Fix the fields marked below.", missing);
    }
  }

  const columns = entryColumns(input);
  await db.batch([
    db
      .prepare(
        `UPDATE incidents
         SET ${columns.map(([name]) => `${name} = ?`).join(", ")}, workflow_status = ?, updated_at = ${NOW}, updated_by = ?
         WHERE id = ?`,
      )
      .bind(...columns.map(([, value]) => value), status, actor, id),
    db.prepare(`DELETE FROM incident_categories WHERE incident_id = ?`).bind(id),
    db.prepare(`DELETE FROM incident_departments WHERE incident_id = ?`).bind(id),
    db.prepare(`DELETE FROM incident_districts WHERE incident_id = ?`).bind(id),
    db.prepare(`DELETE FROM incident_agencies WHERE incident_id = ?`).bind(id),
    ...relationStatements(db, id, input),
    auditStatement(
      db,
      { actor, action: "update", entity: "incident", incident: id },
      { status: current.status, ...current.input },
      { status, ...input },
    ),
  ]);
}

export type StatusIntent = "submit" | "approve" | "return";

const ALLOWED_FROM: Record<StatusIntent, readonly WorkflowStatus[]> = {
  submit: ["draft", "needs_article"],
  approve: ["pending_review"],
  return: ["pending_review", "verified"],
};

/** Moves an entry through review. Submitting and approving re-check the evidence rules and completeness. */
export async function changeStatus(db: D1Database, id: number, intent: StatusIntent, actor: string): Promise<WorkflowStatus> {
  const current = await getEntry(db, id);
  if (!ALLOWED_FROM[intent].includes(current.status)) {
    throw new EntryValidationError(`An entry that is "${current.status.replace("_", " ")}" can't be moved this way.`);
  }

  const types = current.evidence.map((item) => item.type);
  let next: WorkflowStatus;
  if (intent === "return") {
    next = draftStatusFor(types);
  } else {
    next = intent === "submit" ? "pending_review" : "verified";
    assertCanHoldStatus(next, types);
    const missing = checkReadiness(current.input, types);
    if (Object.keys(missing).length > 0) {
      throw new EntryValidationError("This entry isn't complete yet. Fix the fields marked below, save, then try again.", missing);
    }
  }

  const approval =
    intent === "approve"
      ? `, approved_at = ${NOW}, approved_by = ?`
      : intent === "return"
        ? `, approved_at = NULL, approved_by = NULL`
        : "";
  await db.batch([
    db
      .prepare(`UPDATE incidents SET workflow_status = ?, updated_at = ${NOW}, updated_by = ?${approval} WHERE id = ?`)
      .bind(next, actor, ...(intent === "approve" ? [actor] : []), id),
    auditStatement(db, { actor, action: intent, entity: "incident", incident: id }, { status: current.status }, { status: next }),
  ]);
  return next;
}

/** Adds evidence to an entry. A draft with no article becomes a plain draft once one is added. */
export async function addEvidence(
  db: D1Database,
  incidentId: number,
  items: readonly NewEvidence[],
  actor: string,
): Promise<void> {
  const current = await getEntry(db, incidentId);
  const existing = current.evidence.map((item) => item.type);
  assertCanAddEvidence(existing, items.map((item) => item.type));
  const normalised = await assertNewSources(db, items);

  const after = [...existing, ...items.map((item) => item.type)];
  const statusUpdate =
    current.status === "needs_article" && hasPrimaryEvidence(after)
      ? [
          db.prepare(`UPDATE incidents SET workflow_status = 'draft' WHERE id = ?`).bind(incidentId),
          auditStatement(
            db,
            { actor, action: "status", entity: "incident", incident: incidentId },
            { status: "needs_article" },
            { status: "draft" },
          ),
        ]
      : [];

  await db.batch([
    ...items.flatMap((item, index) => [
      evidenceInsert(db, incidentId, item, normalised[index], actor),
      db
        .prepare(
          `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after)
           VALUES (?, 'add', 'evidence', last_insert_rowid(), ?, ?)`,
        )
        .bind(actor, incidentId, JSON.stringify(auditableEvidence(item))),
    ]),
    ...statusUpdate,
    db.prepare(`UPDATE incidents SET updated_at = ${NOW}, updated_by = ? WHERE id = ?`).bind(actor, incidentId),
  ]);
}

/**
 * Removes one evidence item, refusing removals that would break the evidence
 * rules. Returns the removed item, so the caller can delete its stored file.
 */
export async function removeEvidence(
  db: D1Database,
  incidentId: number,
  evidenceId: number,
  actor: string,
): Promise<EvidenceRow> {
  const current = await getEntry(db, incidentId);
  const item = current.evidence.find((evidence) => evidence.id === evidenceId);
  if (!item) throw new EntryNotFoundError();
  assertCanRemoveEvidence(current.evidence, evidenceId, current.status);

  const remaining = current.evidence.filter((evidence) => evidence.id !== evidenceId).map((evidence) => evidence.type);
  const statusUpdate =
    current.status === "draft" && !hasPrimaryEvidence(remaining)
      ? [
          db.prepare(`UPDATE incidents SET workflow_status = 'needs_article' WHERE id = ?`).bind(incidentId),
          auditStatement(
            db,
            { actor, action: "status", entity: "incident", incident: incidentId },
            { status: "draft" },
            { status: "needs_article" },
          ),
        ]
      : [];

  await db.batch([
    db.prepare(`DELETE FROM evidence WHERE id = ? AND incident_id = ?`).bind(evidenceId, incidentId),
    auditStatement(db, { actor, action: "remove", entity: "evidence", entityId: evidenceId, incident: incidentId }, item, null),
    ...statusUpdate,
    db.prepare(`UPDATE incidents SET updated_at = ${NOW}, updated_by = ? WHERE id = ?`).bind(actor, incidentId),
  ]);
  return item;
}
