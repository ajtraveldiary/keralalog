import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { WORKFLOW_STATUSES, type WorkflowStatus } from "@/lib/entry-vocabulary";

const COLORS: Record<WorkflowStatus, ChipColor> = {
  draft: "neutral",
  needs_article: "orange",
  pending_review: "blue",
  verified: "lime",
};

/** An entry's workflow status, in words (colour is never the only cue). */
export function StatusChip({ status }: { status: WorkflowStatus }) {
  const label = WORKFLOW_STATUSES.find((option) => option.value === status)?.label ?? status;
  return (
    <Chip variant="caption" color={COLORS[status]}>
      {label}
    </Chip>
  );
}
