/**
 * An entry's follow-ups: inquiry reports, court orders, cancelled or
 * regularised appointments and, on corruption entries, each change of case
 * stage. Every update carries its source link, which also becomes one of the
 * entry's sources. Adding and removing go through fetchers to
 * /admin/entries/:id/updates.
 */
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import { DateInput, ErrorSummary, RadioChoice, SelectChoice, TextArea, TextInput } from "@/components/admin/form-fields";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { toast } from "@/components/base/toast/toast";
import { CASE_STAGES, caseStageLabel, updateKindLabel, UPDATE_KINDS, type CaseStage } from "@/lib/entry-vocabulary";
import { formatDate } from "@/lib/format";
import type { UpdateRow } from "@/lib/server/updates.server";

interface UpdateActionData {
  ok: boolean;
  toast?: string;
  message?: string;
  errors?: Record<string, string>;
}

const STAGE_OPTIONS = CASE_STAGES.map((stage) => ({ value: stage.value, label: stage.label }));
const SOURCE_TYPES = [
  { value: "article", label: "News article" },
  { value: "document", label: "Official document" },
];

const LINK_CLASS =
  "rounded-sm text-body-2-regular text-text-secondary underline underline-offset-2 outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export function UpdatesPanel({
  entryId,
  updates,
  isCorruption,
  currentStage,
}: {
  entryId: number;
  updates: UpdateRow[];
  /** The entry carries the Corruption category, so updates can set a case stage. */
  isCorruption: boolean;
  currentStage: CaseStage | null;
}) {
  const action = `/admin/entries/${entryId}/updates`;
  const adder = useFetcher<UpdateActionData>({ key: `add-update-${entryId}` });
  const [formKey, setFormKey] = useState(0);
  const [kind, setKind] = useState<string | null>(null);
  const isAdding = adder.state !== "idle";
  const errors = adder.data?.ok ? undefined : adder.data?.errors;
  const kinds = UPDATE_KINDS.filter((option) => isCorruption || option.value !== "case_stage");

  useEffect(() => {
    if (adder.state === "idle" && adder.data?.ok) {
      setFormKey((key) => key + 1);
      setKind(null);
      toast(adder.data.toast ?? "Update added", { status: "success" });
    }
  }, [adder.state, adder.data]);

  return (
    <section
      aria-labelledby="updates-heading"
      className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-full p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="updates-heading" className="text-headline-semibold text-text-primary">
          Updates
        </h2>
        {isCorruption && currentStage ? (
          <p className="text-body-2-regular text-text-secondary">
            Case stage now: <span className="text-text-primary">{caseStageLabel(currentStage)}</span>. A new stage is
            added as an update with its source.
          </p>
        ) : null}
      </div>

      {updates.length === 0 ? (
        <p className="text-body-regular text-text-secondary">No follow-ups yet.</p>
      ) : (
        <ol className="flex flex-col">
          {updates.map((update) => (
            <UpdateItem key={update.id} update={update} action={action} />
          ))}
        </ol>
      )}

      <details className="rounded-2xl border border-border-button-default">
        <summary className="cursor-pointer rounded-2xl px-4 py-3 text-body-medium text-text-primary outline-none hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring">
          Add an update
        </summary>
        <adder.Form key={formKey} method="post" action={action} className="flex flex-col gap-4 px-4 pt-2 pb-4">
          <input type="hidden" name="intent" value="add" />
          {adder.data && !adder.data.ok ? <ErrorSummary message={adder.data.message} errors={adder.data.errors} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <DateInput name="update_date" label="Date" isRequired error={errors?.update_date} />
            <SelectChoice
              name="kind"
              label="Kind"
              options={kinds.map((option) => ({ value: option.value, label: option.label }))}
              error={errors?.kind}
              onChange={setKind}
            />
          </div>
          {isCorruption ? (
            <SelectChoice
              name="case_stage"
              label="Case stage reached"
              hint={
                kind === "case_stage"
                  ? "The stage this source reports."
                  : "Only if this source reports the case moving to a new stage."
              }
              options={STAGE_OPTIONS}
              error={errors?.case_stage}
            />
          ) : null}
          <TextArea
            name="summary_en"
            label="What happened"
            hint="One or two sentences, facts from the source only. Describe people by role, never by name."
            isRequired
            error={errors?.summary_en}
          />
          <TextArea name="summary_ml" label="In Malayalam" lang="ml" error={errors?.summary_ml} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              name="source_url"
              type="url"
              label="Source link"
              placeholder="https://"
              isRequired
              hint="Added to the entry's sources and archived."
              error={errors?.source_url}
            />
            <TextInput name="outlet" label="Outlet or issuing body" error={errors?.outlet} maxLength={200} />
          </div>
          <RadioChoice name="source_type" label="Source type" orientation="horizontal" options={SOURCE_TYPES} defaultValue="article" />
          <div>
            <Button type="submit" disabled={isAdding}>
              {isAdding ? "Adding…" : "Add update"}
            </Button>
          </div>
        </adder.Form>
      </details>
    </section>
  );
}

function UpdateItem({ update, action }: { update: UpdateRow; action: string }) {
  const remover = useFetcher<UpdateActionData>();
  const isRemoving = remover.state !== "idle";
  const failure = remover.data && !remover.data.ok ? remover.data : undefined;

  useEffect(() => {
    if (remover.state === "idle" && remover.data?.ok) toast(remover.data.toast ?? "Removed", { status: "success" });
  }, [remover.state, remover.data]);

  return (
    <li className="flex flex-col gap-2 border-t border-separator-border py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2 text-body-2-medium text-text-secondary">
            <time dateTime={update.date} className="tabular-nums">
              {formatDate(update.date)}
            </time>
            <span>{updateKindLabel(update.kind)}</span>
            {update.caseStage ? (
              <Chip variant="caption" color="blue">
                {caseStageLabel(update.caseStage)}
              </Chip>
            ) : null}
          </p>
          <p className="text-body-regular text-text-primary">{update.summaryEn}</p>
          {update.summaryMl ? (
            <p lang="ml" className="text-body-regular text-text-secondary">
              {update.summaryMl}
            </p>
          ) : null}
          {update.sourceUrl ? (
            <a href={update.sourceUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className={`truncate ${LINK_CLASS}`}>
              {update.sourceUrl}
            </a>
          ) : null}
          <p className="text-caption-1-regular text-text-secondary">Added by {update.createdBy}</p>
        </div>
        <remover.Form method="post" action={action}>
          <input type="hidden" name="intent" value="remove" />
          <input type="hidden" name="update_id" value={update.id} />
          <Button type="submit" variant="secondary" size="small" disabled={isRemoving}>
            {isRemoving ? "Removing…" : "Remove"}
          </Button>
        </remover.Form>
      </div>
      {failure ? (
        <p role="alert" className="text-body-2-regular text-text-error-primary">
          {failure.message}
        </p>
      ) : null}
    </li>
  );
}
