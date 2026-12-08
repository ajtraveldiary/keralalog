/**
 * The only module public pages read entries through (build plan
 * conventions). Public means Verified: approved by a person AND backed by at
 * least one news article or official document that has a Wayback snapshot
 * (project plan, evidence rules). Retracted entries stay readable, with their
 * note, but step 7's dashboard counts leave them out.
 *
 * `publicPeople` is the only read of people_private outside
 * app/lib/server/private/: its SQL hands back a name's ciphertext only when
 * the name may be shown, so nothing else is ever decrypted for the public.
 */
import { entryPath } from "@/lib/entry-slug";
import {
  ACCURACY,
  AFFECTED_GROUPS,
  CASE_STAGES,
  CASE_STEPS,
  CORRUPTION_SLUG,
  entryTypeDefinition,
  FAVOURITISM_SLUG,
  HARM_NUMBER_FIELDS,
  isCaseStage,
  OUTCOMES,
  updateKindLabel,
  WASTEFUL_SPENDING_SLUG,
  type CaseStage,
  type EntryType,
  type EvidenceType,
  type Gender,
  type PersonKind,
  type WorkflowStatus,
} from "@/lib/entry-vocabulary";
import { isFieldVisible, type FieldDefinition, type FieldValues } from "@/lib/fields";
import { formatCount, formatDate, formatRupees } from "@/lib/format";
import { currentCaseStage, standingFlags, type StandingFlag } from "@/lib/standing";
import { ftsMatchExpression } from "@/lib/search-query";
import type { ArchiveStatus } from "@/lib/server/entries.server";
import { isPrimaryEvidence } from "@/lib/server/evidence-rules.server";
import { parseExtraFields } from "@/lib/server/reference.server";
import { NameCipherError, type NameCipher } from "@/lib/server/name-cipher.server";
import { describePerson, type PublicPerson } from "@/lib/server/name-visibility.server";

/** SQL condition on an `incidents` row aliased `i`: the entry is public. */
export const VERIFIED_ENTRY_SQL = `(i.workflow_status = 'verified' AND EXISTS (
  SELECT 1 FROM evidence ve
  WHERE ve.incident_id = i.id AND ve.type IN ('article', 'document') AND ve.archive_status = 'archived'
))`;

/** The Verified rule for an entry already in memory (admin pages, tests). */
export function isPubliclyVerified(
  status: WorkflowStatus,
  evidence: readonly { type: EvidenceType; archiveStatus: ArchiveStatus }[],
): boolean {
  return status === "verified" && evidence.some((item) => isPrimaryEvidence(item.type) && item.archiveStatus === "archived");
}

/**
 * True when a stored file (poster or document PDF) belongs to a public entry,
 * or is the archived source document of an official figure.
 */
export async function isPublicFile(db: D1Database, key: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM evidence e JOIN incidents i ON i.id = e.incident_id
       WHERE e.file_key = ?1 AND ${VERIFIED_ENTRY_SQL}
       UNION ALL
       SELECT 1 FROM indicator_sources s WHERE s.file_key = ?1 AND s.archive_status = 'archived'
         AND EXISTS (SELECT 1 FROM indicator_values v WHERE v.source_id = s.id)
       LIMIT 1`,
    )
    .bind(key)
    .first();
  return row !== null;
}

/**
 * SQL condition on a `people_private` row aliased `p`: its name may be shown.
 * Repeats every rule the table's constraints and triggers enforce.
 */
export const SHOWABLE_NAME_SQL = `(p.name_visibility = 'public' AND p.named_in_source = 1 AND p.is_minor = 0
  AND p.sexual_offence = 0 AND (p.age IS NULL OR p.age >= 18) AND p.name_encrypted IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM protected_name_keys k WHERE k.name_key = p.name_key))`;

export interface PublicPersonRow extends PublicPerson {
  incidentId: number;
  gender: Gender;
}

/**
 * The people on public entries, in public wording: a name only where it may
 * be shown, otherwise role, age and place. Without the cipher (or if a name
 * can't be read) people are described without names.
 */
export async function publicPeople(db: D1Database, incidentIds: readonly number[], cipher: NameCipher | null): Promise<PublicPersonRow[]> {
  if (incidentIds.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT p.incident_id, p.role, p.kind, p.age, p.gender, p.source_outlet, i.place,
              CASE WHEN ${SHOWABLE_NAME_SQL} THEN p.name_encrypted END AS showable_name
       FROM people_private p JOIN incidents i ON i.id = p.incident_id
       WHERE p.incident_id IN (${incidentIds.map(() => "?").join(", ")}) AND ${VERIFIED_ENTRY_SQL}
       ORDER BY p.incident_id, p.id`,
    )
    .bind(...incidentIds)
    .all<{
      incident_id: number;
      role: string;
      kind: PersonKind;
      age: number | null;
      gender: Gender;
      source_outlet: string | null;
      place: string | null;
      showable_name: string | null;
    }>();

  return Promise.all(
    results.map(async (row) => {
      let name: string | null = null;
      if (row.showable_name && cipher) {
        try {
          name = await cipher.decrypt(row.showable_name);
        } catch (error) {
          if (!(error instanceof NameCipherError)) throw error;
        }
      }
      const person = describePerson({ name, role: row.role, kind: row.kind, age: row.age, outlet: row.source_outlet }, row.place);
      return { ...person, incidentId: row.incident_id, gender: row.gender };
    }),
  );
}

/* -------------------------------------------------------- reference pages */

export interface PublicPlace {
  id: number;
  slug: string;
  nameEn: string;
  nameMl: string | null;
}

/** A category, department or district by its slug, for its public page. */
export async function findPublicPlace(
  db: D1Database,
  kind: "category" | "department" | "district",
  slug: string,
): Promise<PublicPlace | null> {
  const sql = {
    category: `SELECT id, slug, name_en, name_ml FROM categories WHERE slug = ? AND active = 1`,
    department: `SELECT id, slug, name_en, name_ml FROM departments WHERE slug = ?`,
    district: `SELECT id, slug, name_en, name_ml FROM districts WHERE slug = ?`,
  }[kind];
  const row = await db.prepare(sql).bind(slug).first<{ id: number; slug: string; name_en: string; name_ml: string | null }>();
  return row ? { id: row.id, slug: row.slug, nameEn: row.name_en, nameMl: row.name_ml } : null;
}

/* ------------------------------------------------------------ entry lists */

export const PAGE_SIZE = 20;

export interface CategoryLabel {
  slug: string;
  nameEn: string;
  nameMl: string | null;
}

export interface PublicEntryCard {
  id: number;
  path: string;
  headline: string;
  summary: string | null;
  entryType: EntryType;
  entryTypeLabel: string;
  /** Incident date, else the date it was reported. */
  date: string | null;
  statewide: boolean;
  districts: string[];
  primaryCategory: CategoryLabel | null;
  accuracy: string;
  politicalAllegation: boolean;
  fiscalStress: boolean;
  /** "Alleged", case stage or confirmation, for corruption and favouritism entries. */
  standing: StandingFlag[];
}

export interface EntryFilter {
  categoryId?: number | null;
  departmentId?: number | null;
  districtId?: number | null;
  entryType?: EntryType | null;
  /** Only entries tagged "fiscal stress". */
  fiscalStress?: boolean;
  /** What the reader typed; turned into a safe FTS5 query. */
  query?: string | null;
}

export interface EntryPage {
  entries: PublicEntryCard[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}

const SORT_DATE_SQL = `coalesce(i.incident_date, i.reported_date, substr(i.approved_at, 1, 10))`;

function filterSql(filter: EntryFilter): { join: string; where: string; params: (string | number)[]; searching: boolean } {
  const where = [VERIFIED_ENTRY_SQL];
  const params: (string | number)[] = [];
  if (filter.categoryId) {
    where.push(`EXISTS (SELECT 1 FROM incident_categories fc WHERE fc.incident_id = i.id AND fc.category_id = ?)`);
    params.push(filter.categoryId);
  }
  if (filter.departmentId) {
    where.push(`EXISTS (SELECT 1 FROM incident_departments fd WHERE fd.incident_id = i.id AND fd.department_id = ?)`);
    params.push(filter.departmentId);
  }
  if (filter.districtId) {
    where.push(`EXISTS (SELECT 1 FROM incident_districts fx WHERE fx.incident_id = i.id AND fx.district_id = ?)`);
    params.push(filter.districtId);
  }
  if (filter.entryType) {
    where.push(`i.entry_type = ?`);
    params.push(filter.entryType);
  }
  if (filter.fiscalStress) where.push(`i.fiscal_stress = 1`);
  const match = filter.query ? ftsMatchExpression(filter.query) : null;
  if (match) {
    where.push(`incidents_fts MATCH ?`);
    params.push(match);
  }
  return {
    join: match ? `JOIN incidents_fts ON incidents_fts.rowid = i.id` : "",
    where: where.join(" AND "),
    params,
    searching: match !== null,
  };
}

/**
 * Columns on an `incidents` row aliased `i` that say how far an allegation
 * has been tested: whether it carries Corruption or Favouritism, its case
 * stages, and a favour's confirmation (app/lib/standing.ts).
 */
const STANDING_COLUMNS = `
  EXISTS (SELECT 1 FROM incident_categories sc JOIN categories scc ON scc.id = sc.category_id
          WHERE sc.incident_id = i.id AND scc.slug = '${CORRUPTION_SLUG}') AS is_corruption,
  EXISTS (SELECT 1 FROM incident_categories sf JOIN categories sfc ON sfc.id = sf.category_id
          WHERE sf.incident_id = i.id AND sfc.slug = '${FAVOURITISM_SLUG}') AS is_favour,
  json_extract(i.category_fields, '$."${CORRUPTION_SLUG}".case_stage') AS initial_stage,
  (SELECT u.case_stage FROM updates u WHERE u.incident_id = i.id AND u.case_stage IS NOT NULL
   ORDER BY u.update_date DESC, u.id DESC LIMIT 1) AS latest_stage,
  json_extract(i.category_fields, '$."${FAVOURITISM_SLUG}".confirmed_by') AS confirmed_by,
  json_extract(i.category_fields, '$."${FAVOURITISM_SLUG}".favour_type') AS favour_type`;

interface StandingRow {
  is_corruption: number;
  is_favour: number;
  initial_stage: unknown;
  latest_stage: unknown;
  confirmed_by: unknown;
  favour_type: unknown;
}

function stageOf(row: StandingRow): CaseStage | null {
  return row.is_corruption === 1 ? currentCaseStage(row.initial_stage, row.latest_stage) : null;
}

function standingOf(row: StandingRow): StandingFlag[] {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return standingFlags({
    caseStage: stageOf(row),
    favour: row.is_favour === 1 ? { confirmedBy: text(row.confirmed_by), favourType: text(row.favour_type) } : null,
  });
}

const CARD_COLUMNS = `i.id, i.headline_en, i.summary_en, i.entry_type, i.statewide, i.accuracy, i.political_allegation, i.fiscal_stress,
  ${STANDING_COLUMNS},
  ${SORT_DATE_SQL} AS sort_date,
  c.slug AS category_slug, c.name_en AS category_name_en, c.name_ml AS category_name_ml,
  (SELECT group_concat(name_en, '|') FROM (
     SELECT d.name_en FROM incident_districts x JOIN districts d ON d.id = x.district_id
     WHERE x.incident_id = i.id ORDER BY d.sort_order)) AS district_names`;

const CARD_JOINS = `LEFT JOIN incident_categories pc ON pc.incident_id = i.id AND pc.is_primary = 1
  LEFT JOIN categories c ON c.id = pc.category_id`;

interface CardRow extends StandingRow {
  id: number;
  headline_en: string;
  summary_en: string | null;
  entry_type: EntryType;
  statewide: number;
  accuracy: string;
  political_allegation: number;
  fiscal_stress: number;
  sort_date: string | null;
  category_slug: string | null;
  category_name_en: string | null;
  category_name_ml: string | null;
  district_names: string | null;
}

function toCard(row: CardRow): PublicEntryCard {
  return {
    id: row.id,
    path: entryPath(row.id, row.headline_en),
    headline: row.headline_en,
    summary: row.summary_en,
    entryType: row.entry_type,
    entryTypeLabel: entryTypeDefinition(row.entry_type)?.label ?? row.entry_type,
    date: row.sort_date,
    statewide: row.statewide === 1,
    districts: row.district_names ? row.district_names.split("|") : [],
    primaryCategory: row.category_slug
      ? { slug: row.category_slug, nameEn: row.category_name_en ?? row.category_slug, nameMl: row.category_name_ml }
      : null,
    accuracy: row.accuracy,
    politicalAllegation: row.political_allegation === 1,
    fiscalStress: row.fiscal_stress === 1,
    standing: standingOf(row),
  };
}

/**
 * Verified entries matching a filter, newest first (best match first when
 * searching), one page at a time. Retracted entries are listed, marked.
 */
export async function listPublicEntries(db: D1Database, filter: EntryFilter, page: number): Promise<EntryPage> {
  const { join, where, params, searching } = filterSql(filter);
  const current = Math.max(1, Math.floor(page));
  const [count, rows] = await db.batch([
    db.prepare(`SELECT count(*) AS total FROM incidents i ${join} WHERE ${where}`).bind(...params),
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM incidents i ${join} ${CARD_JOINS}
         WHERE ${where}
         ORDER BY ${searching ? "incidents_fts.rank, " : ""}sort_date DESC, i.id DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...params, PAGE_SIZE, (current - 1) * PAGE_SIZE),
  ]);
  const total = (count.results[0] as { total: number }).total;
  return {
    entries: (rows.results as CardRow[]).map(toCard),
    total,
    page: current,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    pageSize: PAGE_SIZE,
  };
}

/** The most recently approved entries, for the dashboard. */
export async function latestPublicEntries(db: D1Database, limit = 6): Promise<PublicEntryCard[]> {
  const { results } = await db
    .prepare(
      `SELECT ${CARD_COLUMNS} FROM incidents i ${CARD_JOINS}
       WHERE ${VERIFIED_ENTRY_SQL}
       ORDER BY i.approved_at DESC, i.id DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<CardRow>();
  return results.map(toCard);
}

/* ------------------------------------------------------------- entry page */

export interface PublicFact {
  label: string;
  text: string;
  /** For web-address fields. */
  href?: string;
}

export interface PublicEvidence {
  id: number;
  type: EvidenceType;
  url: string | null;
  outlet: string | null;
  title: string | null;
  publishedDate: string | null;
  description: string | null;
  /** The Wayback snapshot, once there is one. */
  archiveUrl: string | null;
  /** This site's copy of a poster or official-document PDF. */
  fileUrl: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
}

export interface PublicUpdate {
  id: number;
  date: string;
  kind: string;
  kindLabel: string;
  caseStage: CaseStage | null;
  caseStageLabel: string | null;
  summaryEn: string;
  summaryMl: string | null;
  sourceUrl: string | null;
}

export interface PublicEntry {
  id: number;
  path: string;
  headline: string;
  summaryEn: string | null;
  summaryMl: string | null;
  backgroundNote: string | null;
  entryType: EntryType;
  entryTypeLabel: string;
  inclusionRule: string | null;
  causeDate: string | null;
  incidentDate: string | null;
  reportedDate: string | null;
  approvedAt: string | null;
  statewide: boolean;
  place: string | null;
  institution: string | null;
  /** Harm figures the source stated, formatted. */
  harm: PublicFact[];
  affectedGroups: string[];
  /** Entry-type fields, then each category's extra fields. */
  typeFacts: PublicFact[];
  categoryFacts: { category: string; facts: PublicFact[] }[];
  govtResponse: string | null;
  outcome: string;
  outcomeLabel: string;
  accuracy: string;
  accuracyLabel: string;
  accuracyNote: string | null;
  politicalAllegation: boolean;
  fiscalStress: boolean;
  standing: StandingFlag[];
  /** Corruption entries: the stage the case has reached. */
  caseStage: CaseStage | null;
  categories: (CategoryLabel & { isPrimary: boolean })[];
  departments: (PublicPlace & { minister: string | null; ministerMl: string | null })[];
  districts: PublicPlace[];
  agencies: { name: string; shortName: string | null; role: string | null }[];
  evidence: PublicEvidence[];
  updates: PublicUpdate[];
  people: PublicPersonRow[];
}

function fieldText(field: FieldDefinition, value: string | number): PublicFact {
  const label = field.label;
  switch (field.type) {
    case "rupees":
      return { label, text: formatRupees(Number(value)) };
    case "number":
      return { label, text: formatCount(Number(value)) };
    case "date":
      return { label, text: formatDate(String(value)) };
    case "select":
      return { label, text: field.options?.find((option) => option.value === value)?.label ?? String(value) };
    case "url":
      return { label, text: String(value), href: String(value) };
    default:
      return { label, text: String(value) };
  }
}

/** Stored extra-field values as label/text pairs, in definition order. */
export function fieldFacts(fields: FieldDefinition[], values: FieldValues | undefined): PublicFact[] {
  if (!values) return [];
  return fields
    .filter((field) => values[field.key] !== undefined && values[field.key] !== "" && isFieldVisible(field, values))
    .map((field) => fieldText(field, values[field.key]));
}

function harmFacts(row: Record<string, unknown>): PublicFact[] {
  const facts: PublicFact[] = [];
  for (const field of HARM_NUMBER_FIELDS) {
    const value = row[field.key];
    if (typeof value !== "number") continue;
    const text = field.kind === "rupees" ? formatRupees(value) : formatCount(value);
    facts.push({ label: field.label, text });
  }
  const text = (key: string) => (typeof row[key] === "string" && (row[key] as string).trim()) || null;
  const suspended = text("service_suspended");
  if (suspended) {
    const since = text("service_suspended_since");
    facts.push({ label: "Service suspended or reduced", text: since ? `${suspended}, since ${formatDate(since)}` : suspended });
  }
  const areas = text("areas_affected");
  if (areas) facts.push({ label: "Wards or panchayats affected", text: areas });
  const other = text("harm_other");
  if (other) facts.push({ label: "Other harm", text: other });
  return facts;
}

/**
 * One entry as the public sees it, or null when it isn't Verified (drafts,
 * entries waiting for review and entries whose source isn't archived yet all
 * read as "not found"). People are described through publicPeople.
 */
export async function getPublicEntry(db: D1Database, id: number, cipher: NameCipher | null): Promise<PublicEntry | null> {
  const row = await db
    .prepare(
      `SELECT i.*, r.title_en AS rule_title, ${STANDING_COLUMNS}
       FROM incidents i LEFT JOIN inclusion_rules r ON r.key = i.inclusion_rule
       WHERE i.id = ? AND ${VERIFIED_ENTRY_SQL}`,
    )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return null;

  const [categories, departments, districts, agencies, evidence, updates] = await db.batch([
    db
      .prepare(
        `SELECT c.slug, c.name_en, c.name_ml, c.extra_fields, ic.is_primary FROM incident_categories ic
         JOIN categories c ON c.id = ic.category_id WHERE ic.incident_id = ?
         ORDER BY ic.is_primary DESC, c.sort_order`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT d.id, d.slug, d.name_en, d.name_ml, m.name_en AS minister, m.name_ml AS minister_ml
         FROM incident_departments x JOIN departments d ON d.id = x.department_id
         LEFT JOIN ministers m ON m.id = x.minister_id
         WHERE x.incident_id = ? ORDER BY d.sort_order`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT d.id, d.slug, d.name_en, d.name_ml FROM incident_districts x JOIN districts d ON d.id = x.district_id
         WHERE x.incident_id = ? ORDER BY d.sort_order`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT a.name_en, a.short_name, x.role_in_failure FROM incident_agencies x JOIN agencies a ON a.id = x.agency_id
         WHERE x.incident_id = ? ORDER BY a.name_en`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT id, type, url, outlet, title, published_date, description, file_key, image_width, image_height,
                CASE WHEN archive_status = 'archived' THEN archive_url END AS archive_url
         FROM evidence WHERE incident_id = ?
         ORDER BY CASE type WHEN 'article' THEN 0 WHEN 'document' THEN 1 WHEN 'youtube' THEN 2 ELSE 3 END, id`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT id, update_date, kind, case_stage, summary_en, summary_ml, source_url FROM updates
         WHERE incident_id = ? ORDER BY update_date, id`,
      )
      .bind(id),
  ]);

  type Row = Record<string, unknown>;
  const rows = (result: D1Result) => result.results as Row[];
  const str = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

  const entryType = row.entry_type as EntryType;
  const typeDefinition = entryTypeDefinition(entryType);
  const categoryFields = JSON.parse(row.category_fields as string) as Record<string, FieldValues>;
  const groups = new Set(JSON.parse(row.affected_groups as string) as string[]);

  return {
    id,
    path: entryPath(id, row.headline_en as string),
    headline: row.headline_en as string,
    summaryEn: str(row.summary_en),
    summaryMl: str(row.summary_ml),
    backgroundNote: str(row.background_note),
    entryType,
    entryTypeLabel: typeDefinition?.label ?? entryType,
    inclusionRule: str(row.rule_title),
    causeDate: str(row.cause_date),
    incidentDate: str(row.incident_date),
    reportedDate: str(row.reported_date),
    approvedAt: str(row.approved_at),
    statewide: row.statewide === 1,
    place: str(row.place),
    institution: str(row.institution),
    harm: harmFacts(row),
    affectedGroups: AFFECTED_GROUPS.filter((group) => groups.has(group.value)).map((group) => group.label),
    typeFacts: fieldFacts(typeDefinition?.fields ?? [], JSON.parse(row.type_fields as string) as FieldValues),
    categoryFacts: rows(categories)
      .map((category) => ({
        category: category.name_en as string,
        facts: fieldFacts(parseExtraFields(category.slug as string, category.extra_fields as string), categoryFields[category.slug as string]),
      }))
      .filter((group) => group.facts.length > 0),
    govtResponse: str(row.govt_response),
    outcome: row.outcome as string,
    outcomeLabel: OUTCOMES.find((option) => option.value === row.outcome)?.label ?? String(row.outcome),
    accuracy: row.accuracy as string,
    accuracyLabel: ACCURACY.find((option) => option.value === row.accuracy)?.label ?? String(row.accuracy),
    accuracyNote: str(row.accuracy_note),
    politicalAllegation: row.political_allegation === 1,
    fiscalStress: row.fiscal_stress === 1,
    standing: standingOf(row as unknown as StandingRow),
    caseStage: stageOf(row as unknown as StandingRow),
    categories: rows(categories).map((category) => ({
      slug: category.slug as string,
      nameEn: category.name_en as string,
      nameMl: (category.name_ml as string | null) ?? null,
      isPrimary: category.is_primary === 1,
    })),
    departments: rows(departments).map((department) => ({
      id: department.id as number,
      slug: department.slug as string,
      nameEn: department.name_en as string,
      nameMl: (department.name_ml as string | null) ?? null,
      minister: (department.minister as string | null) ?? null,
      ministerMl: (department.minister_ml as string | null) ?? null,
    })),
    districts: rows(districts).map((district) => ({
      id: district.id as number,
      slug: district.slug as string,
      nameEn: district.name_en as string,
      nameMl: (district.name_ml as string | null) ?? null,
    })),
    agencies: rows(agencies).map((agency) => ({
      name: agency.name_en as string,
      shortName: (agency.short_name as string | null) ?? null,
      role: str(agency.role_in_failure),
    })),
    evidence: rows(evidence).map((item) => ({
      id: item.id as number,
      type: item.type as EvidenceType,
      url: (item.url as string | null) ?? null,
      outlet: str(item.outlet),
      title: str(item.title),
      publishedDate: str(item.published_date),
      description: str(item.description),
      archiveUrl: (item.archive_url as string | null) ?? null,
      fileUrl: item.file_key ? `/${item.file_key as string}` : null,
      imageWidth: (item.image_width as number | null) ?? null,
      imageHeight: (item.image_height as number | null) ?? null,
    })),
    updates: rows(updates).map((update) => ({
      id: update.id as number,
      date: update.update_date as string,
      kind: update.kind as string,
      kindLabel: updateKindLabel(update.kind as string),
      caseStage: isCaseStage(update.case_stage) ? update.case_stage : null,
      caseStageLabel: CASE_STAGES.find((stage) => stage.value === update.case_stage)?.label ?? null,
      summaryEn: update.summary_en as string,
      summaryMl: str(update.summary_ml),
      sourceUrl: (update.source_url as string | null) ?? null,
    })),
    people: await publicPeople(db, [id], cipher),
  };
}

/* ------------------------------------------------ section views (step 6) */

/** Public and counted: retracted entries stay readable but never count (project plan). */
const COUNTED_ENTRY_SQL = `${VERIFIED_ENTRY_SQL} AND i.accuracy != 'retracted'`;

/** One bar of a ranked or ordered bar list. */
export interface BarItem {
  key: string;
  label: string;
  value: number;
  /** The value as shown: a count or a rupee amount. */
  text: string;
}

export interface SpendingRow {
  id: number;
  path: string;
  headline: string;
  date: string | null;
  item: string | null;
  amount: number | null;
  amountText: string | null;
  office: string | null;
  sanctionOrder: string | null;
  approvedBy: string | null;
}

export type CategorySection =
  | { kind: "corruption"; cases: number; rupeesInvolved: number; amountsReported: number; byStep: BarItem[] }
  | { kind: "favouritism"; favours: number; confirmed: number; rupeesValue: number; byType: BarItem[]; byLink: BarItem[] }
  | { kind: "wasteful"; items: number; rupeesSpent: number; byItem: BarItem[]; byOffice: BarItem[]; rows: SpendingRow[] };

interface SectionRow extends StandingRow {
  id: number;
  headline_en: string;
  sort_date: string | null;
  fields_json: string | null;
}

/** Counted entries carrying a category, with that category's field values, newest first. */
async function categoryEntries(db: D1Database, slug: string): Promise<{ fields: FieldDefinition[]; rows: (SectionRow & { values: FieldValues })[] }> {
  const category = await db.prepare(`SELECT extra_fields FROM categories WHERE slug = ?`).bind(slug).first<{ extra_fields: string }>();
  if (!category) return { fields: [], rows: [] };
  const { results } = await db
    .prepare(
      `SELECT i.id, i.headline_en, ${SORT_DATE_SQL} AS sort_date,
              json_extract(i.category_fields, '$."' || ?1 || '"') AS fields_json, ${STANDING_COLUMNS}
       FROM incidents i
       WHERE ${COUNTED_ENTRY_SQL} AND EXISTS (
         SELECT 1 FROM incident_categories xc JOIN categories xcc ON xcc.id = xc.category_id
         WHERE xc.incident_id = i.id AND xcc.slug = ?1)
       ORDER BY sort_date DESC, i.id DESC`,
    )
    .bind(slug)
    .all<SectionRow>();
  return {
    fields: parseExtraFields(slug, category.extra_fields),
    rows: results.map((row) => ({ ...row, values: row.fields_json ? (JSON.parse(row.fields_json) as FieldValues) : {} })),
  };
}

function optionLabel(fields: FieldDefinition[], key: string, value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  return fields.find((field) => field.key === key)?.options?.find((option) => option.value === value)?.label ?? value;
}

function amountOf(values: FieldValues, key: string): number | null {
  const value = values[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Totals per option of a select field, in the field's option order (the
 * order the category defines), with "Not reported" last. Counts entries, or
 * sums an amount when `amountKey` is given.
 */
function tally(
  fields: FieldDefinition[],
  rows: readonly { values: FieldValues }[],
  key: string,
  amountKey?: string,
): BarItem[] {
  const options = fields.find((field) => field.key === key)?.options ?? [];
  const totals = new Map<string, number>();
  for (const row of rows) {
    const value = typeof row.values[key] === "string" ? (row.values[key] as string) : "";
    const add = amountKey ? (amountOf(row.values, amountKey) ?? 0) : 1;
    totals.set(value, (totals.get(value) ?? 0) + add);
  }
  const items: BarItem[] = options.map((option) => {
    const value = totals.get(option.value) ?? 0;
    return { key: option.value, label: option.label, value, text: amountKey ? formatRupees(value) : formatCount(value) };
  });
  const missing = totals.get("") ?? 0;
  if (missing > 0) items.push({ key: "", label: "Not reported", value: missing, text: amountKey ? formatRupees(missing) : formatCount(missing) });
  return items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
}

/** Corruption: how many cases stand at each stage, and the amounts involved. */
export async function corruptionSection(db: D1Database): Promise<CategorySection> {
  const { rows } = await categoryEntries(db, CORRUPTION_SLUG);
  const counts = new Map<number, number>();
  let rupeesInvolved = 0;
  let amountsReported = 0;
  for (const row of rows) {
    const stage = currentCaseStage(row.initial_stage, row.latest_stage);
    const step = CASE_STAGES.find((option) => option.value === stage)?.step ?? 1;
    counts.set(step, (counts.get(step) ?? 0) + 1);
    const amount = amountOf(row.values, "rupees_involved");
    if (amount !== null) {
      rupeesInvolved += amount;
      amountsReported += 1;
    }
  }
  return {
    kind: "corruption",
    cases: rows.length,
    rupeesInvolved,
    amountsReported,
    // In stage order, not ranked: the point is where cases stall.
    byStep: CASE_STEPS.map(({ step, label }) => {
      const value = counts.get(step) ?? 0;
      return { key: String(step), label, value, text: formatCount(value) };
    }),
  };
}

/** Favouritism & Nepotism: favours by type and by the beneficiary's link. */
export async function favouritismSection(db: D1Database): Promise<CategorySection> {
  const { fields, rows } = await categoryEntries(db, FAVOURITISM_SLUG);
  return {
    kind: "favouritism",
    favours: rows.length,
    confirmed: rows.filter((row) => typeof row.values.confirmed_by === "string" && row.values.confirmed_by).length,
    rupeesValue: rows.reduce((sum, row) => sum + (amountOf(row.values, "rupees_value") ?? 0), 0),
    byType: tally(fields, rows, "favour_type"),
    byLink: tally(fields, rows, "beneficiary_link"),
  };
}

/** Rows shown in the wasteful-spending table: the newest this many. */
export const SPENDING_TABLE_LIMIT = 50;

/** Wasteful Spending: ₹ by item and by office, and each item with its sanction order. */
export async function wastefulSpendingSection(db: D1Database): Promise<CategorySection> {
  const { fields, rows } = await categoryEntries(db, WASTEFUL_SPENDING_SLUG);
  return {
    kind: "wasteful",
    items: rows.length,
    rupeesSpent: rows.reduce((sum, row) => sum + (amountOf(row.values, "rupees_spent") ?? 0), 0),
    byItem: tally(fields, rows, "item", "rupees_spent"),
    byOffice: tally(fields, rows, "beneficiary_office", "rupees_spent"),
    rows: rows.slice(0, SPENDING_TABLE_LIMIT).map((row) => {
      const amount = amountOf(row.values, "rupees_spent");
      const number = typeof row.values.sanction_order_number === "string" ? row.values.sanction_order_number : null;
      const date = typeof row.values.sanction_order_date === "string" ? formatDate(row.values.sanction_order_date) : null;
      return {
        id: row.id,
        path: entryPath(row.id, row.headline_en),
        headline: row.headline_en,
        date: row.sort_date,
        item: optionLabel(fields, "item", row.values.item),
        amount,
        amountText: amount === null ? null : formatRupees(amount),
        office: optionLabel(fields, "beneficiary_office", row.values.beneficiary_office),
        sanctionOrder: number && date ? `${number}, ${date}` : (number ?? (date ? `Dated ${date}` : null)),
        approvedBy: typeof row.values.approved_by === "string" ? row.values.approved_by : null,
      };
    }),
  };
}

/** The section view for a category's page, when it has one. */
export async function categorySection(db: D1Database, slug: string): Promise<CategorySection | null> {
  switch (slug) {
    case CORRUPTION_SLUG:
      return corruptionSection(db);
    case FAVOURITISM_SLUG:
      return favouritismSection(db);
    case WASTEFUL_SPENDING_SLUG:
      return wastefulSpendingSection(db);
    default:
      return null;
  }
}

/** Entries tagged "fiscal stress" that count, and the newest few, for the state finances page. */
export async function fiscalStressEntries(db: D1Database, limit = 5): Promise<{ total: number; latest: PublicEntryCard[] }> {
  const [count, rows] = await db.batch([
    db.prepare(`SELECT count(*) AS total FROM incidents i WHERE ${COUNTED_ENTRY_SQL} AND i.fiscal_stress = 1`),
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM incidents i ${CARD_JOINS}
         WHERE ${COUNTED_ENTRY_SQL} AND i.fiscal_stress = 1
         ORDER BY sort_date DESC, i.id DESC LIMIT ?`,
      )
      .bind(limit),
  ]);
  return {
    total: (count.results[0] as { total: number }).total,
    latest: (rows.results as CardRow[]).map(toCard),
  };
}
