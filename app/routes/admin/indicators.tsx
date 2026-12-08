/**
 * Official figures (build plan step 6): state debt and other dated
 * statistics, typed in by hand from the document that prints them, with who
 * published each one. Readings from different publishers for the same date
 * are all kept; the public page shows them side by side. A reading becomes
 * public once its document has a Wayback copy.
 */
import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/indicators";
import { DateInput, ErrorSummary, FieldGroup, RadioChoice, SelectChoice, TextArea, TextInput } from "@/components/admin/form-fields";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { toast } from "@/components/base/toast/toast";
import { INDICATOR_UNITS } from "@/lib/entry-vocabulary";
import { formatDate, formatIndicatorValue } from "@/lib/format";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { ArchiveRetryError, enqueueArchiving, retryIndicatorSourceArchive } from "@/lib/server/archive.server";
import { formFailure } from "@/lib/server/form-errors.server";
import {
  addIndicator,
  addReading,
  IndicatorError,
  listIndicators,
  listReadings,
  parseIndicatorForm,
  parseReadingForm,
  removeReading,
} from "@/lib/server/indicators.server";
import { pageMeta } from "@/lib/site";

export function meta() {
  return pageMeta("Official figures");
}

export async function loader() {
  const [indicators, readings] = await Promise.all([listIndicators(env.DB), listReadings(env.DB, { publicOnly: false })]);
  const byId = new Map(indicators.map((indicator) => [indicator.id, indicator]));
  return {
    indicators,
    readings: readings.map((reading) => {
      const indicator = byId.get(reading.indicatorId);
      return {
        ...reading,
        indicatorName: indicator?.nameEn ?? "Unknown",
        valueText: indicator ? formatIndicatorValue(reading.value, indicator.unit) : String(reading.value),
      };
    }),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "add_reading") {
      const { input, errors } = parseReadingForm(form, new Date().toISOString().slice(0, 10));
      if (!input) return formFailure({ message: "The figure wasn't added. Fix the fields marked below.", errors });
      const { sourceId, sourceIsNew } = await addReading(env.DB, input, user.email);
      if (sourceIsNew) {
        try {
          await enqueueArchiving(env.DB, env.ARCHIVE_QUEUE, [sourceId], "indicator_source");
        } catch (error) {
          console.error("Couldn't send the document to the archive queue; the cron will retry.", error);
        }
      }
      return { ok: true as const, toast: sourceIsNew ? "Figure added; its document is queued for archiving" : "Figure added" };
    }

    if (intent === "remove_reading") {
      const readingId = Number(form.get("reading_id"));
      if (!Number.isInteger(readingId) || readingId <= 0) return formFailure({ message: "Unknown figure." });
      await removeReading(env.DB, readingId, user.email);
      return { ok: true as const, toast: "Figure removed" };
    }

    if (intent === "retry_archive") {
      const sourceId = Number(form.get("source_id"));
      if (!Number.isInteger(sourceId) || sourceId <= 0) return formFailure({ message: "Unknown source." });
      await retryIndicatorSourceArchive(env.DB, env.ARCHIVE_QUEUE, sourceId, user.email);
      return { ok: true as const, toast: "Sent to the Wayback Machine again" };
    }

    if (intent === "add_indicator") {
      const { input, errors } = parseIndicatorForm(form);
      if (!input) return formFailure({ message: "The figure type wasn't added.", errors });
      await addIndicator(env.DB, input, user.email);
      return { ok: true as const, toast: "Figure type added" };
    }
  } catch (error) {
    if (error instanceof IndicatorError) return formFailure({ message: error.message, errors: error.errors });
    if (error instanceof ArchiveRetryError) return formFailure({ message: error.message });
    throw error;
  }

  return formFailure({ message: "Unknown action." });
}

type ActionResult = { ok: true; toast: string } | { ok: false; message?: string; errors?: Record<string, string> };

function useResetOnSuccess(fetcher: ReturnType<typeof useFetcher<ActionResult>>) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      ref.current?.reset();
      toast(fetcher.data.toast, { status: "success" });
    }
  }, [fetcher.state, fetcher.data]);
  return ref;
}

const ARCHIVE_LABELS: Record<string, { label: string; color: ChipColor }> = {
  queued: { label: "Waiting to archive", color: "neutral" },
  pending: { label: "Archiving", color: "blue" },
  archived: { label: "Archived · public", color: "lime" },
  failed: { label: "Archive failed", color: "rose" },
};

const TOPICS = [
  { value: "state_finances", label: "State finances" },
  { value: "public_services", label: "Public services" },
];

const LINK_CLASS =
  "rounded-sm text-text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export default function Indicators({ loaderData }: Route.ComponentProps) {
  const { indicators, readings } = loaderData;
  const readingForm = useFetcher<ActionResult>();
  const indicatorForm = useFetcher<ActionResult>();
  const readingRef = useResetOnSuccess(readingForm);
  const indicatorRef = useResetOnSuccess(indicatorForm);
  const readingFailure = readingForm.data && !readingForm.data.ok ? readingForm.data : undefined;
  const indicatorFailure = indicatorForm.data && !indicatorForm.data.ok ? indicatorForm.data : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display-4-semibold text-text-primary">Official figures</h1>
        <p className="max-w-2xl text-body-regular text-text-secondary">
          Type each figure from the document that prints it (budget papers, CAG reports, RBI&apos;s State Finances study, a white
          paper) and say who published it. When publishers disagree, add each one&apos;s figure: the public page shows them side by
          side. A figure is public once its document has a Wayback copy.
        </p>
      </div>

      {readings.length === 0 ? (
        <p className="rounded-3xl bg-background-secondary-default p-8 text-center text-body-regular text-text-secondary">
          No figures recorded yet.
        </p>
      ) : (
        <Table aria-label="Recorded figures" size="sm">
          <TableHeader>
            <TableColumn isRowHeader>Figure</TableColumn>
            <TableColumn>As of</TableColumn>
            <TableColumn>Value</TableColumn>
            <TableColumn>Publisher</TableColumn>
            <TableColumn>Document</TableColumn>
            <TableColumn>
              <span className="sr-only">Remove</span>
            </TableColumn>
          </TableHeader>
          <TableBody items={readings}>
            {(reading) => (
              <TableRow id={reading.id}>
                <TableCell>{reading.indicatorName}</TableCell>
                <TableCell>
                  <span className="tabular-nums">{formatDate(reading.asOf)}</span>
                  {reading.periodLabel ? (
                    <span className="block text-caption-1-regular text-text-secondary">{reading.periodLabel}</span>
                  ) : null}
                </TableCell>
                <TableCell>
                  <span className="tabular-nums">{reading.valueText}</span>
                </TableCell>
                <TableCell>{reading.publisher}</TableCell>
                <TableCell>
                  <span className="flex flex-col items-start gap-1">
                    <a href={reading.source.url} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                      {reading.source.title ?? "Document"}
                    </a>
                    <Chip variant="caption" color={ARCHIVE_LABELS[reading.source.archiveStatus].color}>
                      {ARCHIVE_LABELS[reading.source.archiveStatus].label}
                    </Chip>
                    {reading.source.archiveStatus === "failed" ? <RetryArchive sourceId={reading.source.id} /> : null}
                  </span>
                </TableCell>
                <TableCell>
                  <RemoveReading readingId={reading.id} />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <readingForm.Form ref={readingRef} method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="add_reading" />
          <FieldGroup legend="Add a figure">
            <ErrorSummary message={readingFailure?.message} errors={readingFailure?.errors} />
            <SelectChoice
              name="indicator_id"
              label="Figure"
              error={readingFailure?.errors?.indicator_id}
              options={indicators.map((indicator) => ({
                value: String(indicator.id),
                label: `${indicator.nameEn} (${INDICATOR_UNITS.find((unit) => unit.value === indicator.unit)?.label ?? indicator.unit})`,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DateInput
                name="as_of"
                label="As of"
                isRequired
                hint="The date the figure refers to, e.g. 31 Mar 2026 for the end of 2025-26."
                error={readingFailure?.errors?.as_of}
              />
              <TextInput name="period_label" label="Period as printed" hint="e.g. 2025-26 (Revised Estimates)" maxLength={60} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                name="value"
                label="Value"
                isRequired
                hint="In the figure's unit: ₹ crore as the document prints it, or per cent."
                error={readingFailure?.errors?.value}
                maxLength={40}
              />
              <TextInput
                name="publisher"
                label="Published by"
                isRequired
                hint="Finance Department, CAG, RBI, the white paper…"
                error={readingFailure?.errors?.publisher}
                maxLength={200}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                name="source_url"
                type="url"
                label="Document link"
                isRequired
                placeholder="https://"
                error={readingFailure?.errors?.source_url}
              />
              <TextInput name="source_title" label="Document title" maxLength={300} />
            </div>
            <TextArea name="note" label="Note" hint="Shown with the figure: page or table number, what it includes." />
            <div>
              <Button type="submit" disabled={readingForm.state !== "idle"}>
                Add figure
              </Button>
            </div>
          </FieldGroup>
        </readingForm.Form>

        <indicatorForm.Form ref={indicatorRef} method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="add_indicator" />
          <FieldGroup legend="Add a kind of figure">
            <ErrorSummary message={indicatorFailure?.message} errors={indicatorFailure?.errors} />
            <TextInput name="name_en" label="Name" isRequired error={indicatorFailure?.errors?.name_en} maxLength={120} />
            <TextInput name="name_ml" label="Name in Malayalam" maxLength={200} />
            <RadioChoice name="topic" label="Belongs to" options={TOPICS} defaultValue="state_finances" error={indicatorFailure?.errors?.topic} />
            <SelectChoice
              name="unit"
              label="Unit"
              options={INDICATOR_UNITS.map((unit) => ({ value: unit.value, label: unit.label }))}
              error={indicatorFailure?.errors?.unit}
            />
            <TextArea name="description" label="What it measures" />
            <div>
              <Button type="submit" variant="secondary" disabled={indicatorForm.state !== "idle"}>
                Add kind of figure
              </Button>
            </div>
          </FieldGroup>
        </indicatorForm.Form>
      </div>
    </div>
  );
}

function RemoveReading({ readingId }: { readingId: number }) {
  const fetcher = useFetcher<ActionResult>();
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) toast(fetcher.data.toast, { status: "success" });
  }, [fetcher.state, fetcher.data]);
  return (
    <fetcher.Form method="post">
      <input type="hidden" name="intent" value="remove_reading" />
      <input type="hidden" name="reading_id" value={readingId} />
      <Button type="submit" variant="secondary" size="small" disabled={fetcher.state !== "idle"}>
        Remove
      </Button>
    </fetcher.Form>
  );
}

function RetryArchive({ sourceId }: { sourceId: number }) {
  const fetcher = useFetcher<ActionResult>();
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) toast(fetcher.data.toast, { status: "success" });
  }, [fetcher.state, fetcher.data]);
  return (
    <fetcher.Form method="post">
      <input type="hidden" name="intent" value="retry_archive" />
      <input type="hidden" name="source_id" value={sourceId} />
      <Button type="submit" variant="secondary" size="small" disabled={fetcher.state !== "idle"}>
        Try archiving again
      </Button>
    </fetcher.Form>
  );
}
