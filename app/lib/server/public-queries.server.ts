/**
 * The only module public pages read entries through (build plan
 * conventions). Public means Verified: approved by a person AND backed by at
 * least one news article or official document that has a Wayback snapshot
 * (project plan, evidence rules). Step 5 adds the entry and category queries;
 * step 7 the dashboard counts, which also leave out retracted entries.
 *
 * `publicPeople` is the only read of people_private outside
 * app/lib/server/private/: its SQL hands back a name's ciphertext only when
 * the name may be shown, so nothing else is ever decrypted for the public.
 */
import type { EvidenceType, Gender, PersonKind, WorkflowStatus } from "@/lib/entry-vocabulary";
import type { ArchiveStatus } from "@/lib/server/entries.server";
import { isPrimaryEvidence } from "@/lib/server/evidence-rules.server";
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

/** True when a stored file (poster or document PDF) belongs to a public entry. */
export async function isPublicFile(db: D1Database, key: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM evidence e JOIN incidents i ON i.id = e.incident_id
       WHERE e.file_key = ? AND ${VERIFIED_ENTRY_SQL}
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
