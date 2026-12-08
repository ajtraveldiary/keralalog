import { useEffect } from "react";
import { data, Form, useNavigation, useSearchParams } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-edit";
import { EntryForm } from "@/components/admin/entry-form";
import { EvidencePanel } from "@/components/admin/evidence-panel";
import { PeoplePanel } from "@/components/admin/people-panel";
import { StatusChip } from "@/components/admin/status-chip";
import { UpdatesPanel } from "@/components/admin/updates-panel";
import { Button } from "@/components/base/buttons/button";
import { toast } from "@/components/base/toast/toast";
import { getAdminUser } from "@/lib/server/admin-context.server";
import {
  changeStatus,
  checkReadiness,
  EntryNotFoundError,
  getEntry,
  updateEntry,
  type StatusIntent,
} from "@/lib/server/entries.server";
import { parseEntryForm } from "@/lib/server/entry-form.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { nameCipherFromEnv } from "@/lib/server/name-cipher.server";
import { listPeople, namedInEntryText } from "@/lib/server/private/people.server";
import { isPubliclyVerified } from "@/lib/server/public-queries.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { listUpdates } from "@/lib/server/updates.server";
import { pageMeta } from "@/lib/site";
import { CORRUPTION_SLUG } from "@/lib/entry-vocabulary";
import { currentCaseStage } from "@/lib/standing";

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta(loaderData ? `Entry #${loaderData.entry.id}` : "Entry");
}

function entryId(params: { id: string }): number {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw data(null, { status: 404 });
  return id;
}

async function loadEntry(id: number) {
  try {
    return await getEntry(env.DB, id);
  } catch (error) {
    if (error instanceof EntryNotFoundError) throw data(null, { status: 404 });
    throw error;
  }
}

export async function loader({ params }: Route.LoaderArgs) {
  const id = entryId(params);
  const names = await nameCipherFromEnv(env, import.meta.env.DEV);
  const [entry, reference, people, updates] = await Promise.all([
    loadEntry(id),
    loadReferenceData(env.DB),
    listPeople(env.DB, names, { incidentId: id }),
    listUpdates(env.DB, id),
  ]);
  const missing = checkReadiness(
    entry.input,
    entry.evidence.map((item) => item.type),
  );
  const { headlineEn, summaryEn, summaryMl, backgroundNote, govtResponse } = entry.input;
  const corruption = reference.categories.find((category) => category.slug === CORRUPTION_SLUG);
  const isCorruption = corruption !== undefined && entry.input.categoryIds.includes(corruption.id);
  const latestStage = [...updates].reverse().find((update) => update.caseStage !== null)?.caseStage;
  return {
    entry,
    reference,
    missing,
    isPublic: isPubliclyVerified(entry.status, entry.evidence),
    people,
    namesOff: names === null,
    namesStandIn: names?.standIn ?? false,
    namedInText: namedInEntryText(people, [
      headlineEn,
      summaryEn,
      summaryMl,
      backgroundNote,
      govtResponse,
      ...updates.flatMap((update) => [update.summaryEn, update.summaryMl]),
    ]),
    updates,
    isCorruption,
    currentStage: isCorruption ? currentCaseStage(entry.input.categoryFields[CORRUPTION_SLUG]?.case_stage, latestStage) : null,
  };
}

const STATUS_INTENTS: StatusIntent[] = ["submit", "approve", "return"];
const STATUS_MESSAGES: Record<StatusIntent, string> = {
  submit: "Sent for review",
  approve: "Approved",
  return: "Returned to draft",
};

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const id = entryId(params);
  const form = await request.formData();
  const intent = form.get("intent");

  if (STATUS_INTENTS.includes(intent as StatusIntent)) {
    try {
      await changeStatus(env.DB, id, intent as StatusIntent, user.email);
    } catch (error) {
      return handleWriteError(error);
    }
    return { ok: true as const, toast: STATUS_MESSAGES[intent as StatusIntent] };
  }

  if (intent !== "save") return formFailure({ message: "Unknown action." });

  const reference = await loadReferenceData(env.DB);
  const { input, errors } = parseEntryForm(form, reference);
  if (Object.keys(errors).length > 0) {
    return formFailure({ message: "The entry wasn't saved. Fix the fields marked below.", errors });
  }
  try {
    const updatedAt = form.get("updated_at");
    await updateEntry(env.DB, id, input, user.email, typeof updatedAt === "string" ? updatedAt : null);
  } catch (error) {
    return handleWriteError(error);
  }
  return { ok: true as const, toast: "Saved" };
}

export default function EditEntry({ loaderData, actionData }: Route.ComponentProps) {
  const { entry, reference, missing, isPublic } = loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigation = useNavigation();
  const pendingIntent = navigation.state === "submitting" ? navigation.formData?.get("intent") : null;

  // Confirm saves and status changes; a new entry arrives with ?saved=created.
  useEffect(() => {
    if (actionData && "toast" in actionData) toast(actionData.toast, { status: "success" });
  }, [actionData]);
  useEffect(() => {
    const saved = searchParams.get("saved");
    const message =
      saved === "created" ? "Entry created" : saved === "evidence" ? "Link added as evidence" : saved === "update" ? "Link saved as an update" : null;
    if (message) {
      toast(message, { status: "success" });
      setSearchParams({}, { replace: true, preventScrollReset: true });
    }
  }, [searchParams, setSearchParams]);

  const failure = actionData && !actionData.ok ? actionData : undefined;
  const missingList = Object.values(missing);
  const canSubmit = entry.status === "draft" || entry.status === "needs_article";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip status={entry.status} />
          <span className="text-body-2-regular text-text-secondary">
            Entry #{entry.id} · last saved by {entry.updatedBy}
          </span>
        </div>
        <h1 id="entry-form-heading" className="text-display-4-semibold text-balance text-text-primary">
          {entry.input.headlineEn}
        </h1>
      </div>

      <section
        aria-labelledby="review-heading"
        className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-full p-5"
      >
        <h2 id="review-heading" className="text-headline-semibold text-text-primary">
          Review
        </h2>
        {missingList.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="text-body-regular text-text-secondary">Before this entry can go to review:</p>
            <ul className="flex list-disc flex-col gap-1 ps-5 text-body-regular text-text-primary">
              {missingList.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-body-regular text-text-secondary">
            {entry.status !== "verified"
              ? "Complete. Nothing is public until a person approves it."
              : isPublic
                ? `Approved by ${entry.approvedBy} and Verified: its source is archived, so it is public.`
                : `Approved by ${entry.approvedBy}. It becomes public (Verified) once one of its articles or documents has a Wayback copy.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {canSubmit ? (
            <StatusButton intent="submit" pendingIntent={pendingIntent}>
              Send for review
            </StatusButton>
          ) : null}
          {entry.status === "pending_review" ? (
            <StatusButton intent="approve" pendingIntent={pendingIntent}>
              Approve
            </StatusButton>
          ) : null}
          {entry.status === "pending_review" || entry.status === "verified" ? (
            <StatusButton intent="return" pendingIntent={pendingIntent} variant="secondary">
              Return to draft
            </StatusButton>
          ) : null}
        </div>
      </section>

      <EvidencePanel entryId={entry.id} evidence={entry.evidence} />

      <UpdatesPanel
        entryId={entry.id}
        updates={loaderData.updates}
        isCorruption={loaderData.isCorruption}
        currentStage={loaderData.currentStage}
      />

      <PeoplePanel
        entryId={entry.id}
        people={loaderData.people}
        namesOff={loaderData.namesOff}
        standIn={loaderData.namesStandIn}
        namedInText={loaderData.namedInText}
      />

      <EntryForm
        key={entry.updatedAt}
        reference={reference}
        values={entry.input}
        ministers={entry.ministers}
        updatedAt={entry.updatedAt}
        errors={failure?.errors}
        message={failure?.message}
        submitLabel="Save changes"
      />
    </div>
  );
}

function StatusButton({
  intent,
  pendingIntent,
  variant = "primary",
  children,
}: {
  intent: StatusIntent;
  pendingIntent: FormDataEntryValue | null | undefined;
  variant?: "primary" | "secondary";
  children: string;
}) {
  const isPending = pendingIntent === intent;
  return (
    <Form method="post">
      <input type="hidden" name="intent" value={intent} />
      <Button type="submit" variant={variant} disabled={isPending}>
        {isPending ? "Working…" : children}
      </Button>
    </Form>
  );
}
