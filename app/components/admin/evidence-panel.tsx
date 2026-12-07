/**
 * An entry's sources: articles and documents first, then videos and posters
 * marked as supporting. Each link shows where its Wayback archiving stands;
 * posters show the stored image. Adding, removing and retrying go through
 * fetchers to /admin/entries/:id/evidence, which applies the evidence rules.
 */
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import { EvidenceFields } from "@/components/admin/evidence-fields";
import { ErrorSummary } from "@/components/admin/form-fields";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { toast } from "@/components/base/toast/toast";
import { EVIDENCE_TYPES, PRIMARY_EVIDENCE_TYPES } from "@/lib/entry-vocabulary";
import type { ArchiveStatus, EvidenceRow } from "@/lib/server/entries.server";

interface EvidenceActionData {
  ok: boolean;
  toast?: string;
  message?: string;
  errors?: Record<string, string>;
}

const ARCHIVE_LABELS: Record<Exclude<ArchiveStatus, "none">, { label: string; color: ChipColor }> = {
  queued: { label: "Waiting to archive", color: "neutral" },
  pending: { label: "Archiving", color: "blue" },
  archived: { label: "Archived", color: "lime" },
  failed: { label: "Archive failed", color: "rose" },
};

const LINK_CLASS =
  "rounded-sm text-body-2-regular text-text-secondary underline underline-offset-2 outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export function EvidencePanel({ entryId, evidence }: { entryId: number; evidence: EvidenceRow[] }) {
  const action = `/admin/entries/${entryId}/evidence`;
  const adder = useFetcher<EvidenceActionData>({ key: `add-evidence-${entryId}` });
  // Remounting the fields clears them, the chosen kind and any poster after a successful add.
  const [formKey, setFormKey] = useState(0);
  const hasPrimary = evidence.some((item) => PRIMARY_EVIDENCE_TYPES.includes(item.type));
  const isAdding = adder.state !== "idle";

  useEffect(() => {
    if (adder.state === "idle" && adder.data?.ok) {
      setFormKey((key) => key + 1);
      toast(adder.data.toast ?? "Source added", { status: "success" });
    }
  }, [adder.state, adder.data]);

  return (
    <section
      aria-labelledby="evidence-heading"
      className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-full p-5"
    >
      <h2 id="evidence-heading" className="text-headline-semibold text-text-primary">
        Sources
      </h2>

      {evidence.length === 0 ? (
        <p className="text-body-regular text-text-secondary">
          No sources yet. This entry needs a news article or official document before it can go to review.
        </p>
      ) : (
        <ul className="flex flex-col">
          {evidence.map((item) => (
            <EvidenceItem key={item.id} item={item} action={action} />
          ))}
        </ul>
      )}

      <details className="group rounded-2xl border border-border-button-default" open={evidence.length === 0}>
        <summary className="cursor-pointer rounded-2xl px-4 py-3 text-body-medium text-text-primary outline-none hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring">
          Add a source
        </summary>
        <adder.Form
          key={formKey}
          method="post"
          action={action}
          encType="multipart/form-data"
          className="flex flex-col gap-4 px-4 pt-2 pb-4"
        >
          <input type="hidden" name="intent" value="add" />
          {adder.data && !adder.data.ok ? <ErrorSummary message={adder.data.message} errors={adder.data.errors} /> : null}
          <EvidenceFields errors={adder.data?.ok ? undefined : adder.data?.errors} hasPrimary={hasPrimary} allowPoster />
          <div>
            <Button type="submit" disabled={isAdding}>
              {isAdding ? "Adding…" : "Add source"}
            </Button>
          </div>
        </adder.Form>
      </details>
    </section>
  );
}

function EvidenceItem({ item, action }: { item: EvidenceRow; action: string }) {
  const remover = useFetcher<EvidenceActionData>();
  const retrier = useFetcher<EvidenceActionData>();
  const isPrimary = PRIMARY_EVIDENCE_TYPES.includes(item.type);
  const typeLabel = EVIDENCE_TYPES.find((type) => type.value === item.type)?.label ?? item.type;
  const failure = [remover.data, retrier.data].find((data) => data && !data.ok);

  useEffect(() => {
    if (retrier.state === "idle" && retrier.data?.ok) toast(retrier.data.toast ?? "Sent again", { status: "success" });
  }, [retrier.state, retrier.data]);

  return (
    <li className="flex flex-col gap-2 border-t border-separator-border py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 gap-3">
          {item.type === "poster" && item.fileKey ? (
            <a href={`/admin/files/${item.fileKey}`} target="_blank" rel="noopener" className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring">
              <img
                src={`/admin/files/${item.fileKey}`}
                width={item.imageWidth ?? undefined}
                height={item.imageHeight ?? undefined}
                loading="lazy"
                alt={`Poster by ${item.outlet ?? "the outlet"}${item.title ? `: ${item.title}` : ""}`}
                className="h-auto max-h-28 w-auto max-w-24 rounded-lg border border-separator-border object-contain"
              />
            </a>
          ) : null}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Chip variant="caption" color={isPrimary ? "blue" : "neutral"}>
                {typeLabel}
              </Chip>
              {!isPrimary ? <span className="text-caption-1-regular text-text-secondary">Supporting only</span> : null}
              {item.archiveStatus !== "none" ? (
                <Chip variant="caption" color={ARCHIVE_LABELS[item.archiveStatus].color}>
                  {ARCHIVE_LABELS[item.archiveStatus].label}
                </Chip>
              ) : null}
            </div>
            <p className="text-body-medium text-text-primary">
              {item.title ?? item.outlet ?? "Untitled"}
              {item.title && item.outlet ? <span className="text-text-secondary"> · {item.outlet}</span> : null}
            </p>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer" dir="ltr" className={`truncate ${LINK_CLASS}`}>
                {item.type === "poster" ? `Original: ${item.url}` : item.url}
              </a>
            ) : null}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {item.archiveStatus === "archived" && item.archiveUrl ? (
                <a href={item.archiveUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                  Wayback copy
                </a>
              ) : null}
              {item.type === "document" && item.fileKey ? (
                <a href={`/admin/files/${item.fileKey}`} target="_blank" rel="noopener" className={LINK_CLASS}>
                  Stored PDF
                </a>
              ) : null}
            </div>
            {item.archiveError && item.archiveStatus !== "archived" ? (
              <p className="text-caption-1-medium text-text-secondary">{item.archiveError}</p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.archiveStatus === "failed" ? (
            <retrier.Form method="post" action={action}>
              <input type="hidden" name="intent" value="retry_archive" />
              <input type="hidden" name="evidence_id" value={item.id} />
              <Button type="submit" variant="secondary" size="small" disabled={retrier.state !== "idle"}>
                {retrier.state !== "idle" ? "Sending…" : "Try archiving again"}
              </Button>
            </retrier.Form>
          ) : null}
          <remover.Form method="post" action={action}>
            <input type="hidden" name="intent" value="remove" />
            <input type="hidden" name="evidence_id" value={item.id} />
            <Button
              type="submit"
              variant="secondary"
              size="small"
              disabled={remover.state !== "idle"}
              aria-label={`Remove ${typeLabel}: ${item.title ?? item.url ?? ""}`}
            >
              {remover.state !== "idle" ? "Removing…" : "Remove"}
            </Button>
          </remover.Form>
        </div>
      </div>
      {failure ? (
        <p role="alert" className="text-caption-1-medium text-text-error-primary">
          {Object.values(failure.errors ?? {})[0] ?? failure.message}
        </p>
      ) : null}
    </li>
  );
}
