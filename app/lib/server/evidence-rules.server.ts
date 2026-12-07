/**
 * Evidence rules (project plan, Evidence rules). Every action that saves
 * evidence or changes an entry's status calls these, so a direct POST is held
 * to the same rules the form shows.
 *
 * - News articles and official documents are primary evidence.
 * - YouTube videos and outlet posters are supporting only: allowed on an
 *   entry only alongside an article or document.
 * - Without primary evidence an entry stays a draft marked "Needs article"
 *   and cannot go to review.
 */
import { PRIMARY_EVIDENCE_TYPES, type EvidenceType, type WorkflowStatus } from "@/lib/entry-vocabulary";

export class EvidenceRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvidenceRuleError";
  }
}

export const NEEDS_PRIMARY_MESSAGE =
  "Add a news article or official document first. YouTube videos and posters are supporting evidence only.";

export function isPrimaryEvidence(type: EvidenceType): boolean {
  return PRIMARY_EVIDENCE_TYPES.includes(type);
}

export function hasPrimaryEvidence(types: readonly EvidenceType[]): boolean {
  return types.some(isPrimaryEvidence);
}

/** Statuses an entry may hold without primary evidence. */
const STATUSES_WITHOUT_PRIMARY: readonly WorkflowStatus[] = ["draft", "needs_article"];

/** Refuses an addition that would leave supporting evidence without a primary item. */
export function assertCanAddEvidence(existing: readonly EvidenceType[], adding: readonly EvidenceType[]): void {
  if (adding.length === 0) return;
  const after = [...existing, ...adding];
  if (after.some((type) => !isPrimaryEvidence(type)) && !hasPrimaryEvidence(after)) {
    throw new EvidenceRuleError(NEEDS_PRIMARY_MESSAGE);
  }
}

/**
 * Refuses a removal that would leave supporting evidence on its own, or take
 * the last primary item from an entry that is in review or approved.
 */
export function assertCanRemoveEvidence(
  existing: readonly { id: number; type: EvidenceType }[],
  removeId: number,
  status: WorkflowStatus,
): void {
  const after = existing.filter((item) => item.id !== removeId).map((item) => item.type);
  if (hasPrimaryEvidence(after)) return;

  if (after.length > 0) {
    throw new EvidenceRuleError(
      "This is the entry's last news article or official document. Remove the videos and posters first, or add another article.",
    );
  }
  if (!STATUSES_WITHOUT_PRIMARY.includes(status)) {
    throw new EvidenceRuleError(
      "An entry in review or approved needs a news article or official document. Return it to draft before removing its last one.",
    );
  }
}

/** Refuses a status change that would take an entry out of draft without primary evidence. */
export function assertCanHoldStatus(status: WorkflowStatus, evidence: readonly EvidenceType[]): void {
  if (!STATUSES_WITHOUT_PRIMARY.includes(status) && !hasPrimaryEvidence(evidence)) {
    throw new EvidenceRuleError(NEEDS_PRIMARY_MESSAGE);
  }
}

/** The draft status an entry should show: "Needs article" until it has primary evidence. */
export function draftStatusFor(evidence: readonly EvidenceType[]): "draft" | "needs_article" {
  return hasPrimaryEvidence(evidence) ? "draft" : "needs_article";
}
