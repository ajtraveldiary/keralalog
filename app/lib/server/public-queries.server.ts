/**
 * The only module public pages read entries through (build plan
 * conventions). Public means Verified: approved by a person AND backed by at
 * least one news article or official document that has a Wayback snapshot
 * (project plan, evidence rules). Step 5 adds the entry and category queries;
 * step 7 the dashboard counts, which also leave out retracted entries.
 */
import type { EvidenceType, WorkflowStatus } from "@/lib/entry-vocabulary";
import type { ArchiveStatus } from "@/lib/server/entries.server";
import { isPrimaryEvidence } from "@/lib/server/evidence-rules.server";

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
