/**
 * People named or described in sources: stored, listed, hidden or shown,
 * edited and removed. Admin only: nothing under app/lib/server/private/ may
 * be imported by a public route (checked by privacy-boundary.test.ts).
 *
 * Names are encrypted before they reach D1 and decrypted only for admin
 * pages. Audit rows record that a name exists or changed, never the name;
 * error messages never include one.
 */
import type { Gender, PersonKind } from "@/lib/entry-vocabulary";
import { GENDER_VALUES, PERSON_KIND_VALUES } from "@/lib/entry-vocabulary";
import type { Extraction } from "@/lib/server/extraction-schema.server";
import { MAX_NAME_LENGTH, NAMES_OFF_MESSAGE, NameCipherError, type NameCipher } from "@/lib/server/name-cipher.server";
import {
  assertCanSetVisibility,
  initialVisibility,
  isProtected,
  kindFromRole,
  VisibilityError,
  type NameVisibility,
  type PersonFacts,
} from "@/lib/server/name-visibility.server";
import { appearsIn, normaliseForMatch } from "@/lib/server/validate-extraction.server";

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

export interface PersonInput {
  role: string;
  kind: PersonKind;
  age: number | null;
  gender: Gender;
  /** The name exactly as printed, in the source's script. */
  name: string | null;
  /** Its usual English spelling, for the name key; the printed name when absent. */
  nameEnglish: string | null;
  namedInSource: boolean;
  isMinor: boolean;
  sexualOffence: boolean;
  sourceOutlet: string | null;
}

export interface PersonRecord {
  id: number;
  role: string;
  kind: PersonKind;
  age: number | null;
  gender: Gender;
  /** Decrypted, for admin pages only. */
  name: string | null;
  hasName: boolean;
  /** A name is stored but can't be read with the current key. */
  nameUnreadable: boolean;
  namedInSource: boolean;
  isMinor: boolean;
  sexualOffence: boolean;
  /** Matches a protected person's name key. */
  protectedKey: boolean;
  isProtected: boolean;
  visibility: NameVisibility;
  hiddenReason: "admin" | "removal_request" | null;
  sourceOutlet: string | null;
}

/** A person can't be stored or changed as asked. Never carries a name. */
export class PersonError extends Error {
  constructor(
    message: string,
    readonly field: string | null = null,
  ) {
    super(message);
    this.name = "PersonError";
  }
}

export class PersonNotFoundError extends Error {
  constructor() {
    super("Person not found.");
    this.name = "PersonNotFoundError";
  }
}

/* ------------------------------------------------------------- preparing */

interface PreparedPerson {
  input: PersonInput;
  nameEncrypted: string | null;
  nameKey: string | null;
  visibility: NameVisibility;
  /** A name was given but not stored (no keys). */
  nameDropped: boolean;
}

function cleanInput(input: PersonInput): PersonInput {
  const age = input.age !== null && Number.isInteger(input.age) && input.age >= 0 && input.age <= 120 ? input.age : null;
  const name = input.name?.normalize("NFC").trim() || null;
  return {
    role: input.role.trim().slice(0, 100) || "person",
    kind: PERSON_KIND_VALUES.includes(input.kind) ? input.kind : "affected",
    age,
    gender: GENDER_VALUES.includes(input.gender) ? input.gender : "unknown",
    name,
    nameEnglish: name ? input.nameEnglish?.trim() || name : null,
    namedInSource: input.namedInSource && name !== null,
    // Anyone under 18 is a minor, whatever the source says.
    isMinor: input.isMinor || (age !== null && age < 18),
    sexualOffence: input.sexualOffence,
    sourceOutlet: input.sourceOutlet?.trim().slice(0, 200) || null,
  };
}

async function protectedKeys(db: D1Database, keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const { results } = await db
    .prepare(`SELECT name_key FROM protected_name_keys WHERE name_key IN (${keys.map(() => "?").join(", ")})`)
    .bind(...keys)
    .all<{ name_key: string }>();
  return new Set(results.map((row) => row.name_key));
}

/**
 * Encrypts names and sets each person's visibility. Without a cipher, names
 * are dropped (production without the secrets) and `nameDropped` says so.
 */
export async function preparePeople(db: D1Database, cipher: NameCipher | null, inputs: readonly PersonInput[]): Promise<PreparedPerson[]> {
  const cleaned = inputs.map(cleanInput);
  for (const input of cleaned) {
    if (input.name && input.name.length > MAX_NAME_LENGTH) throw new PersonError(`A name can be at most ${MAX_NAME_LENGTH} characters.`, "name");
  }

  const sealed = await Promise.all(
    cleaned.map(async (input) => {
      if (!input.name || !cipher) return { nameEncrypted: null, nameKey: null };
      return { nameEncrypted: await cipher.encrypt(input.name), nameKey: await cipher.key(input.nameEnglish ?? input.name) };
    }),
  );
  const protectedSet = await protectedKeys(
    db,
    sealed.map((item) => item.nameKey).filter((key): key is string => key !== null),
  );

  return cleaned.map((input, index) => {
    const { nameEncrypted, nameKey } = sealed[index];
    const facts: PersonFacts = {
      hasName: nameEncrypted !== null,
      namedInSource: input.namedInSource,
      isMinor: input.isMinor,
      sexualOffence: input.sexualOffence,
      age: input.age,
      protectedKey: nameKey !== null && protectedSet.has(nameKey),
    };
    return { input, nameEncrypted, nameKey, visibility: initialVisibility(facts), nameDropped: input.name !== null && nameEncrypted === null };
  });
}

/** What an audit row may say about a person: everything but the name. */
function auditable(person: {
  role: string;
  kind: PersonKind;
  age: number | null;
  gender: Gender;
  hasName: boolean;
  namedInSource: boolean;
  isMinor: boolean;
  sexualOffence: boolean;
  visibility: NameVisibility;
  sourceOutlet: string | null;
}) {
  return {
    role: person.role,
    kind: person.kind,
    age: person.age,
    gender: person.gender,
    name: person.hasName ? "stored, encrypted" : null,
    named_in_source: person.namedInSource,
    minor: person.isMinor,
    sexual_offence: person.sexualOffence,
    visibility: person.visibility,
    outlet: person.sourceOutlet,
  };
}

function auditablePrepared(person: PreparedPerson) {
  return auditable({ ...person.input, hasName: person.nameEncrypted !== null, visibility: person.visibility });
}

export type PersonOwner = { incidentId: number } | { openExtractionUrl: string };

/** The insert for one prepared person, owned by an entry or by the open review of a link. */
export function personInsert(db: D1Database, person: PreparedPerson, owner: PersonOwner, actor: string): D1PreparedStatement {
  const { input } = person;
  const ownerSql =
    "incidentId" in owner
      ? { column: "incident_id", value: "?", param: owner.incidentId }
      : { column: "extraction_id", value: `(SELECT id FROM extractions WHERE normalized_url = ? AND status = 'open')`, param: owner.openExtractionUrl };
  return db
    .prepare(
      `INSERT INTO people_private (${ownerSql.column}, role, kind, age, gender, name_encrypted, name_key, named_in_source,
                                   is_minor, sexual_offence, name_visibility, source_outlet, created_by, updated_by)
       VALUES (${ownerSql.value}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ownerSql.param,
      input.role,
      input.kind,
      input.age,
      input.gender,
      person.nameEncrypted,
      person.nameKey,
      input.namedInSource ? 1 : 0,
      input.isMinor ? 1 : 0,
      input.sexualOffence ? 1 : 0,
      person.visibility,
      input.sourceOutlet,
      actor,
      actor,
    );
}

/* ---------------------------------------------------------- from Gemini */

/**
 * The people in Gemini's answer, plus named officials. A name that doesn't
 * appear in the article is dropped (it may be invented); the person is kept
 * by role, age and place. Officials are only worth keeping by name, so they
 * are left out when names can't be stored.
 */
export function peopleFromExtraction(
  extraction: Extraction,
  articleText: string,
  outlet: string | null,
  { namesStored = true }: { namesStored?: boolean } = {},
): PersonInput[] {
  const article = normaliseForMatch(articleText);
  const printed = (name: string | null | undefined) => {
    const clean = name?.trim() || null;
    return clean && appearsIn(clean, article) ? clean : null;
  };

  const people = extraction.people.map((person): PersonInput => {
    const name = printed(person.name_as_printed);
    return {
      role: person.role,
      kind: kindFromRole(person.role),
      age: person.age,
      gender: person.gender,
      name,
      nameEnglish: name ? person.name_english?.trim() || null : null,
      namedInSource: person.named_in_source && name !== null,
      isMinor: person.is_minor,
      sexualOffence: person.sexual_offence,
      sourceOutlet: outlet,
    };
  });
  if (!namesStored) return people;
  const officials = extraction.officials_named
    .map(printed)
    .filter((name): name is string => name !== null)
    .map(
      (name): PersonInput => ({
        role: "official",
        kind: "official",
        age: null,
        gender: "unknown",
        name,
        nameEnglish: name,
        namedInSource: true,
        isMinor: false,
        sexualOffence: false,
        sourceOutlet: outlet,
      }),
    );
  return [...people, ...officials];
}

/* ------------------------------------------------------------------ reads */

interface PersonRow {
  id: number;
  role: string;
  kind: PersonKind;
  age: number | null;
  gender: Gender;
  name_encrypted: string | null;
  name_key: string | null;
  named_in_source: number;
  is_minor: number;
  sexual_offence: number;
  name_visibility: NameVisibility;
  hidden_reason: "admin" | "removal_request" | null;
  source_outlet: string | null;
  protected_key: number;
}

const PERSON_COLUMNS = `p.id, p.role, p.kind, p.age, p.gender, p.name_encrypted, p.name_key, p.named_in_source, p.is_minor,
  p.sexual_offence, p.name_visibility, p.hidden_reason, p.source_outlet,
  EXISTS (SELECT 1 FROM protected_name_keys k WHERE k.name_key = p.name_key) AS protected_key`;

async function toRecord(row: PersonRow, cipher: NameCipher | null): Promise<PersonRecord> {
  let name: string | null = null;
  let nameUnreadable = false;
  if (row.name_encrypted) {
    if (!cipher) nameUnreadable = true;
    else {
      try {
        name = await cipher.decrypt(row.name_encrypted);
      } catch (error) {
        if (!(error instanceof NameCipherError)) throw error;
        nameUnreadable = true;
      }
    }
  }
  const facts = {
    isMinor: row.is_minor === 1,
    sexualOffence: row.sexual_offence === 1,
    age: row.age,
    protectedKey: row.protected_key === 1,
  };
  return {
    id: row.id,
    role: row.role,
    kind: row.kind,
    age: row.age,
    gender: row.gender,
    name,
    hasName: row.name_encrypted !== null,
    nameUnreadable,
    namedInSource: row.named_in_source === 1,
    isMinor: facts.isMinor,
    sexualOffence: facts.sexualOffence,
    protectedKey: facts.protectedKey,
    isProtected: isProtected(facts),
    visibility: row.name_visibility,
    hiddenReason: row.hidden_reason,
    sourceOutlet: row.source_outlet,
  };
}

/** An entry's people, or a review's, with names decrypted for the admin. */
export async function listPeople(
  db: D1Database,
  cipher: NameCipher | null,
  owner: { incidentId: number } | { extractionId: number },
): Promise<PersonRecord[]> {
  const [column, id] = "incidentId" in owner ? ["incident_id", owner.incidentId] : ["extraction_id", owner.extractionId];
  const { results } = await db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM people_private p WHERE p.${column} = ? ORDER BY p.id`)
    .bind(id)
    .all<PersonRow>();
  return Promise.all(results.map((row) => toRecord(row, cipher)));
}

async function getPersonRow(db: D1Database, incidentId: number, personId: number): Promise<PersonRow> {
  const row = await db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM people_private p WHERE p.id = ? AND p.incident_id = ?`)
    .bind(personId, incidentId)
    .first<PersonRow>();
  if (!row) throw new PersonNotFoundError();
  return row;
}

/**
 * Entries in the same districts (any, when none are given) that name a
 * person with one of these keys: a strong duplicate signal.
 */
export async function incidentsSharingNames(db: D1Database, keys: readonly string[], districtIds: readonly number[]): Promise<number[]> {
  if (keys.length === 0) return [];
  const districtClause =
    districtIds.length > 0
      ? `AND (i.statewide = 1 OR EXISTS (SELECT 1 FROM incident_districts x WHERE x.incident_id = i.id AND x.district_id IN (${districtIds.map(() => "?").join(", ")})))`
      : "";
  const { results } = await db
    .prepare(
      `SELECT DISTINCT p.incident_id AS id FROM people_private p JOIN incidents i ON i.id = p.incident_id
       WHERE p.name_key IN (${keys.map(() => "?").join(", ")}) AND i.accuracy != 'retracted' ${districtClause}
       ORDER BY p.incident_id DESC LIMIT 10`,
    )
    .bind(...keys, ...districtIds)
    .all<{ id: number }>();
  return results.map((row) => row.id);
}

/** People whose stored name appears in the entry's own text (names belong in People only). */
export function namedInEntryText(people: readonly PersonRecord[], texts: readonly (string | null | undefined)[]): PersonRecord[] {
  const text = normaliseForMatch(texts.filter(Boolean).join(" \n "));
  if (!text) return [];
  return people.filter((person) => person.name && appearsIn(person.name, text));
}

/* ----------------------------------------------------------------- writes */

async function assertEntryExists(db: D1Database, incidentId: number) {
  const row = await db.prepare(`SELECT id FROM incidents WHERE id = ?`).bind(incidentId).first();
  if (!row) throw new PersonNotFoundError();
}

/** Turns the database's privacy guards into a readable refusal. */
function rethrowGuard(error: unknown): never {
  if (error instanceof Error && /protected (name|person)|CHECK constraint failed.*name_visibility/i.test(error.message)) {
    throw new VisibilityError(
      /protection cannot be removed/.test(error.message)
        ? "A minor or sexual-offence victim stays protected."
        : "That change would make a protected name public, so it wasn't made.",
    );
  }
  throw error;
}

function auditPerson(db: D1Database, actor: string, action: string, personId: number | "last", incidentId: number, before: unknown, after: unknown) {
  return db
    .prepare(
      `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, before, after)
       VALUES (?, ?, 'person', ${personId === "last" ? "last_insert_rowid()" : "?"}, ?, ?, ?)`,
    )
    .bind(
      ...(personId === "last" ? [actor, action] : [actor, action, personId]),
      incidentId,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
    );
}

/** Adds a person to an entry by hand. A name needs the encryption keys. */
export async function addPerson(db: D1Database, cipher: NameCipher | null, incidentId: number, input: PersonInput, actor: string): Promise<void> {
  await assertEntryExists(db, incidentId);
  if (input.name?.trim() && !cipher) throw new PersonError(NAMES_OFF_MESSAGE, "name");
  const [person] = await preparePeople(db, cipher, [input]);
  try {
    await db.batch([
      personInsert(db, person, { incidentId }, actor),
      auditPerson(db, actor, "add", "last", incidentId, null, auditablePrepared(person)),
    ]);
  } catch (error) {
    rethrowGuard(error);
  }
}

/**
 * Shows or hides a name. Hiding after a request from the person or family
 * also logs the request (without the name), and keeps the name hidden.
 */
export async function setVisibility(
  db: D1Database,
  incidentId: number,
  personId: number,
  to: NameVisibility,
  actor: string,
  request: { reason: "admin" | "removal_request"; details?: string | null } = { reason: "admin" },
): Promise<void> {
  const row = await getPersonRow(db, incidentId, personId);
  assertCanSetVisibility(
    {
      hasName: row.name_encrypted !== null,
      namedInSource: row.named_in_source === 1,
      isMinor: row.is_minor === 1,
      sexualOffence: row.sexual_offence === 1,
      age: row.age,
      protectedKey: row.protected_key === 1,
      hiddenReason: row.hidden_reason,
    },
    to,
  );
  const hiddenReason = to === "private" ? (row.hidden_reason === "removal_request" ? "removal_request" : request.reason) : null;
  const statements = [
    db
      .prepare(`UPDATE people_private SET name_visibility = ?, hidden_reason = ?, updated_by = ?, updated_at = ${NOW} WHERE id = ? AND incident_id = ?`)
      .bind(to, hiddenReason, actor, personId, incidentId),
    auditPerson(
      db,
      actor,
      to === "public" ? "show_name" : "hide_name",
      personId,
      incidentId,
      { visibility: row.name_visibility, hidden_reason: row.hidden_reason },
      { visibility: to, hidden_reason: hiddenReason },
    ),
  ];
  if (to === "private" && request.reason === "removal_request") {
    statements.push(
      db
        .prepare(
          `INSERT INTO removal_requests (incident_id, person_id, kind, received_via, details, status, created_by, handled_by, handled_at)
           VALUES (?, ?, 'name', 'email', ?, 'done', ?, ?, ${NOW})`,
        )
        .bind(incidentId, personId, request.details?.trim().slice(0, 1000) || null, actor, actor),
    );
  }
  try {
    await db.batch(statements);
  } catch (error) {
    rethrowGuard(error);
  }
}

/** Marks a person a minor or a sexual-offence victim. One-way: their name is then never public. */
export async function markProtected(
  db: D1Database,
  incidentId: number,
  personId: number,
  which: "minor" | "sexual_offence",
  actor: string,
): Promise<void> {
  const row = await getPersonRow(db, incidentId, personId);
  const column = which === "minor" ? "is_minor" : "sexual_offence";
  await db.batch([
    db
      .prepare(`UPDATE people_private SET ${column} = 1, name_visibility = 'private', updated_by = ?, updated_at = ${NOW} WHERE id = ? AND incident_id = ?`)
      .bind(actor, personId, incidentId),
    auditPerson(
      db,
      actor,
      which === "minor" ? "mark_minor" : "mark_sexual_offence",
      personId,
      incidentId,
      { [column]: row[column] === 1, visibility: row.name_visibility },
      { [column]: true, visibility: "private" },
    ),
  ]);
}

/** Changes role, kind, age, gender or outlet. A new age under 18 makes the person a minor. */
export async function updatePerson(
  db: D1Database,
  incidentId: number,
  personId: number,
  details: Pick<PersonInput, "role" | "kind" | "age" | "gender" | "sourceOutlet">,
  actor: string,
): Promise<void> {
  const row = await getPersonRow(db, incidentId, personId);
  const clean = cleanInput({
    ...details,
    name: null,
    nameEnglish: null,
    namedInSource: false,
    isMinor: row.is_minor === 1,
    sexualOffence: row.sexual_offence === 1,
  });
  const becomesMinor = clean.isMinor && row.is_minor === 0;
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE people_private SET role = ?, kind = ?, age = ?, gender = ?, source_outlet = ?,
             is_minor = ?, name_visibility = CASE WHEN ? = 1 THEN 'private' ELSE name_visibility END,
             updated_by = ?, updated_at = ${NOW}
           WHERE id = ? AND incident_id = ?`,
        )
        .bind(clean.role, clean.kind, clean.age, clean.gender, clean.sourceOutlet, clean.isMinor ? 1 : 0, becomesMinor ? 1 : 0, actor, personId, incidentId),
      auditPerson(
        db,
        actor,
        "update",
        personId,
        incidentId,
        { role: row.role, kind: row.kind, age: row.age, gender: row.gender, outlet: row.source_outlet, minor: row.is_minor === 1 },
        { role: clean.role, kind: clean.kind, age: clean.age, gender: clean.gender, outlet: clean.sourceOutlet, minor: clean.isMinor },
      ),
    ]);
  } catch (error) {
    rethrowGuard(error);
  }
}

/** Removes a person. A protected person's name key stays protected. */
export async function removePerson(db: D1Database, incidentId: number, personId: number, actor: string): Promise<void> {
  const row = await getPersonRow(db, incidentId, personId);
  const record = await toRecord(row, null);
  await db.batch([
    db.prepare(`DELETE FROM people_private WHERE id = ? AND incident_id = ?`).bind(personId, incidentId),
    auditPerson(db, actor, "remove", personId, incidentId, auditable(record), null),
  ]);
}

/* ------------------------------------------------- reviews (extractions) */

/** A name that became protected while its review waited stays hidden. */
const HIDE_IF_PROTECTED = `name_visibility = CASE WHEN name_key IN (SELECT name_key FROM protected_name_keys) THEN 'private' ELSE name_visibility END`;

/** Moves a saved review's people to its new entry. */
export function movePeopleToEntry(db: D1Database, extractionId: number, incidentId: number, actor: string): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE people_private SET incident_id = ?, extraction_id = NULL, ${HIDE_IF_PROTECTED}, updated_by = ?, updated_at = ${NOW}
         WHERE extraction_id = ?`,
      )
      .bind(incidentId, actor, extractionId),
  ];
}

/** Review rows (`?2` = extraction id) that are protected and named. */
const PROTECTED_REVIEW_KEYS = `SELECT name_key FROM people_private
  WHERE extraction_id = ?2 AND name_key IS NOT NULL AND (is_minor = 1 OR sexual_offence = 1)`;

/**
 * Adds a merged review's named people to the existing entry, skipping anyone
 * the entry already names (same name key), and drops the rest (unnamed
 * people the entry already describes).
 *
 * Protection comes first: when the new report says a person the entry
 * already names is a minor or a sexual-offence victim, the entry's row is
 * marked so and hidden, and the name key is protected everywhere, before the
 * review's duplicate row is dropped.
 */
export function mergePeopleIntoEntry(db: D1Database, extractionId: number, incidentId: number, actor: string): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE people_private SET
           is_minor = CASE WHEN EXISTS (SELECT 1 FROM people_private r WHERE r.extraction_id = ?2 AND r.name_key = people_private.name_key AND r.is_minor = 1)
                           THEN 1 ELSE is_minor END,
           sexual_offence = CASE WHEN EXISTS (SELECT 1 FROM people_private r WHERE r.extraction_id = ?2 AND r.name_key = people_private.name_key AND r.sexual_offence = 1)
                                 THEN 1 ELSE sexual_offence END,
           name_visibility = 'private', updated_by = ?3, updated_at = ${NOW}
         WHERE incident_id = ?1 AND name_key IN (${PROTECTED_REVIEW_KEYS})`,
      )
      .bind(incidentId, extractionId, actor),
    db
      .prepare(
        `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, after)
         SELECT ?3, 'protect_from_review', 'person', id, ?1, json_object('minor', is_minor, 'sexual_offence', sexual_offence, 'review', ?2)
         FROM people_private WHERE incident_id = ?1 AND name_key IN (${PROTECTED_REVIEW_KEYS})`,
      )
      .bind(incidentId, extractionId, actor),
    // The keys themselves, whether or not the entry had a matching row: hides the name wherever it was shown.
    db.prepare(`INSERT OR IGNORE INTO protected_name_keys (name_key) ${PROTECTED_REVIEW_KEYS.replaceAll("?2", "?1")}`).bind(extractionId),
    db
      .prepare(
        `UPDATE people_private SET incident_id = ?1, extraction_id = NULL, ${HIDE_IF_PROTECTED}, updated_by = ?2, updated_at = ${NOW}
         WHERE extraction_id = ?3 AND name_key IS NOT NULL
           AND name_key NOT IN (SELECT name_key FROM people_private WHERE incident_id = ?1 AND name_key IS NOT NULL)`,
      )
      .bind(incidentId, actor, extractionId),
    db.prepare(`DELETE FROM people_private WHERE extraction_id = ?`).bind(extractionId),
  ];
}

/** Deletes a discarded review's people. */
export function deleteReviewPeople(db: D1Database, extractionId: number): D1PreparedStatement {
  return db.prepare(`DELETE FROM people_private WHERE extraction_id = ?`).bind(extractionId);
}
