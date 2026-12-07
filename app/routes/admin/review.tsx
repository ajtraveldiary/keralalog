/**
 * Review a read link: Gemini's draft, pre-filled in the entry form, with
 * everything the reviewer should check first (failed checks, poster or video
 * that may not match, possible duplicates). Nothing is saved until a person
 * chooses: save as a new entry, add to an existing entry (after confirming),
 * or discard.
 */
import { useId, useRef, type ReactNode } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/review";
import { EntryForm } from "@/components/admin/entry-form";
import { StatusChip } from "@/components/admin/status-chip";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import type { WorkflowStatus } from "@/lib/entry-vocabulary";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { enqueueQueuedFor } from "@/lib/server/archive.server";
import type { DuplicateCandidate } from "@/lib/server/duplicates.server";
import { EntryNotFoundError } from "@/lib/server/entries.server";
import { parseEntryForm } from "@/lib/server/entry-form.server";
import {
  discardExtraction,
  ExtractionNotFoundError,
  getExtraction,
  isOutOfScope,
  mergeExtraction,
  saveExtraction,
  todayInKerala,
  type MergeMode,
} from "@/lib/server/extractions.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { nameCipherFromEnv } from "@/lib/server/name-cipher.server";
import { listPeople, type PersonRecord } from "@/lib/server/private/people.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { toEntryInput, unmatchedAgencies } from "@/lib/server/validate-extraction.server";
import { pageMeta } from "@/lib/site";

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta(loaderData ? `Review #${loaderData.record.id}` : "Review");
}

function reviewId(params: { id: string }): number {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw data(null, { status: 404 });
  return id;
}

async function loadRecord(id: number) {
  try {
    return await getExtraction(env.DB, id);
  } catch (error) {
    if (error instanceof ExtractionNotFoundError) throw data(null, { status: 404 });
    throw error;
  }
}

export async function loader({ params }: Route.LoaderArgs) {
  const id = reviewId(params);
  const names = await nameCipherFromEnv(env, import.meta.env.DEV);
  const [record, reference, people] = await Promise.all([loadRecord(id), loadReferenceData(env.DB), listPeople(env.DB, names, { extractionId: id })]);
  const result = record.result;
  return {
    record,
    reference,
    people,
    values: result ? toEntryInput(result, reference) : undefined,
    outOfScope: isOutOfScope(result),
    mediaMismatches: (result?.media_checks ?? []).filter((check) => !check.matches_article),
    unmatchedAgencies: result ? unmatchedAgencies(result, reference) : [],
  };
}

const MERGE_INTENTS: Record<string, MergeMode> = { merge_evidence: "evidence", merge_update: "update" };

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const record = await loadRecord(reviewId(params));
  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "save") {
      const reference = await loadReferenceData(env.DB);
      const { input, errors } = parseEntryForm(form, reference);
      if (Object.keys(errors).length > 0) {
        return formFailure({ message: "The entry wasn't saved. Fix the fields marked below.", errors });
      }
      const incidentId = await saveExtraction(env.DB, record, input, reference, user.email);
      await enqueueQueuedFor(env.DB, env.ARCHIVE_QUEUE, incidentId);
      return redirect(`/admin/entries/${incidentId}?saved=created`);
    }

    if (typeof intent === "string" && intent in MERGE_INTENTS) {
      const targetId = Number(form.get("target_id"));
      if (!Number.isInteger(targetId) || targetId <= 0) return formFailure({ message: "Choose the entry to add this link to." });
      await mergeExtraction(env.DB, record, targetId, MERGE_INTENTS[intent], todayInKerala(), user.email);
      await enqueueQueuedFor(env.DB, env.ARCHIVE_QUEUE, targetId);
      return redirect(`/admin/entries/${targetId}?saved=${MERGE_INTENTS[intent] === "update" ? "update" : "evidence"}`);
    }

    if (intent === "discard") {
      await discardExtraction(env.DB, env.FILES, record, user.email);
      return redirect("/admin");
    }
  } catch (error) {
    if (error instanceof EntryNotFoundError) return formFailure({ message: "That entry no longer exists." });
    return handleWriteError(error);
  }
  return formFailure({ message: "Unknown action." });
}

const VERDICTS: Record<string, { label: string; color: ChipColor }> = {
  same_incident: { label: "Same incident", color: "rose" },
  follow_up: { label: "Follow-up", color: "yellow" },
  different: { label: "Different", color: "gray" },
};

export default function Review({ loaderData, actionData }: Route.ComponentProps) {
  const { record, reference, values, outOfScope, mediaMismatches } = loaderData;
  const failure = actionData && !actionData.ok ? actionData : undefined;
  const isOpen = record.status === "open";
  const escalated = record.attempts.length > 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="text-body-2-regular text-text-secondary">
          Review #{record.id} · read by {record.createdBy}
          {record.model ? ` · ${record.standIn ? "local stand-in" : record.model}` : ""}
        </span>
        <h1 className="text-display-4-semibold text-balance text-text-primary">{values?.headlineEn || record.title || "Read link"}</h1>
      </div>

      {!isOpen ? (
        <p role="status" className="rounded-2xl bg-background-secondary-default p-4 text-body-regular text-text-primary">
          {record.status === "discarded" ? "This review was discarded." : record.status === "saved" ? "Saved as an entry. " : "Added to an entry. "}
          {record.incidentId ? (
            <Link to={`/admin/entries/${record.incidentId}`} className="underline underline-offset-2">
              Open entry #{record.incidentId}
            </Link>
          ) : null}
        </p>
      ) : null}

      <Sources record={record} />

      <Checks
        standIn={record.standIn}
        noAnswer={record.result === null}
        outOfScope={outOfScope}
        problems={record.problems}
        mediaMismatches={mediaMismatches}
        unmatched={loaderData.unmatchedAgencies}
        pasted={record.textSource === "pasted"}
        attemptNote={
          escalated
            ? `Gemini needed ${record.attempts.length} tries${record.model ? `; this answer is from ${record.model}` : ""}.`
            : null
        }
      />

      {isOpen ? (
        <>
          <Duplicates candidates={record.duplicates} failureMessage={failure && !failure.errors ? failure.message : undefined} />

          <People people={loaderData.people} />

          <section aria-labelledby="entry-form-heading" className="flex flex-col gap-4">
            <h2 id="entry-form-heading" className="text-title-3-semibold text-text-primary">
              Save as a new entry
            </h2>
            <EntryForm
              reference={reference}
              values={values}
              errors={failure?.errors}
              message={failure?.errors ? failure.message : undefined}
              submitLabel="Save as new entry"
            />
          </section>

          <div className="flex flex-col items-start gap-2 border-t border-separator-border pt-6">
            <ConfirmAction
              buttonLabel="Discard this review"
              buttonVariant="secondary"
              title="Discard this review?"
              confirmLabel="Discard"
              confirmVariant="danger"
              intent="discard"
            >
              Nothing from this link is saved. You can read the link again later.
            </ConfirmAction>
          </div>
        </>
      ) : null}
    </div>
  );
}

type ReviewRecord = Route.ComponentProps["loaderData"]["record"];

function Sources({ record }: { record: ReviewRecord }) {
  return (
    <section aria-labelledby="sources-heading" className="flex flex-col gap-3 rounded-3xl border border-border-button-default p-5">
      <h2 id="sources-heading" className="text-headline-semibold text-text-primary">
        Sources
      </h2>
      <ul className="flex flex-col gap-3">
        <li className="flex flex-col gap-0.5">
          <span className="text-caption-1-regular text-text-secondary">
            {record.sourceType === "document" ? "Official document" : "News article"}
            {record.outlet ? ` · ${record.outlet}` : ""}
            {record.publishedDate ? ` · ${record.publishedDate}` : ""}
            {record.textSource === "pasted" ? " · read from pasted text" : ""}
          </span>
          <ExternalLink href={record.sourceUrl}>{record.title || record.sourceUrl}</ExternalLink>
        </li>
        {record.youtube ? (
          <li className="flex flex-col gap-0.5">
            <span className="text-caption-1-regular text-text-secondary">
              YouTube video (supporting){record.youtube.channel ? ` · ${record.youtube.channel}` : ""}
            </span>
            <ExternalLink href={record.youtube.url}>{record.youtube.title || record.youtube.url}</ExternalLink>
          </li>
        ) : null}
        {record.poster ? (
          <li className="flex flex-wrap items-start gap-4">
            <img
              src={`/admin/files/${record.poster.key}`}
              alt="Poster sent with this link"
              width={record.poster.width || undefined}
              height={record.poster.height || undefined}
              className="h-auto w-32 rounded-xl border border-border-button-default"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-caption-1-regular text-text-secondary">
                Poster (supporting){record.poster.outlet ? ` · ${record.poster.outlet}` : ""}
              </span>
              <ExternalLink href={record.poster.url}>Where it was published</ExternalLink>
            </span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      dir="auto"
      className="rounded-sm break-words text-body-regular text-text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
    >
      {children}
    </a>
  );
}

function Checks({
  standIn,
  noAnswer,
  outOfScope,
  problems,
  mediaMismatches,
  unmatched,
  pasted,
  attemptNote,
}: {
  standIn: boolean;
  noAnswer: boolean;
  outOfScope: boolean;
  problems: { field: string; message: string }[];
  mediaMismatches: { media: "poster" | "video"; reason: string }[];
  unmatched: string[];
  pasted: boolean;
  attemptNote: string | null;
}) {
  const items: ReactNode[] = [];
  if (standIn) items.push("Local stand-in answer: placeholders copied from the page, not a real reading. Check every field.");
  if (noAnswer) items.push("Gemini gave no usable answer. Fill in the entry by hand, or discard this review.");
  if (outOfScope)
    items.push("Gemini judged that no state department failed here, so this may be outside the log's scope. Check the inclusion rules before saving.");
  for (const check of mediaMismatches) {
    items.push(
      <>
        The {check.media === "poster" ? "poster" : "video"} may not be about this incident: <span dir="auto">{check.reason}</span>
      </>,
    );
  }
  if (unmatched.length > 0) {
    items.push(
      <>
        Agencies the article blames that aren&apos;t in the list, so they were left out: <span dir="auto">{unmatched.join(", ")}</span>
      </>,
    );
  }
  if (pasted) items.push("Read from pasted text: check it against the page before saving.");
  if (attemptNote) items.push(attemptNote);

  if (items.length === 0 && problems.length === 0) return null;

  return (
    <section aria-labelledby="checks-heading" className="flex flex-col gap-3 rounded-3xl border border-border-button-default p-5">
      <h2 id="checks-heading" className="text-headline-semibold text-text-primary">
        Check before saving
      </h2>
      {items.length > 0 ? (
        <ul className="flex list-disc flex-col gap-1 ps-5 text-body-regular text-text-primary">
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : null}
      {problems.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-body-regular text-text-secondary">These values failed a check and were left blank in the form:</p>
          <ul className="flex list-disc flex-col gap-1 ps-5 text-body-regular text-text-primary">
            {problems.map((problem, index) => (
              <li key={index}>
                <code className="text-body-2-regular">{problem.field}</code>: {problem.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** The people Gemini found, saved with the entry (or added to the entry it merges into) and editable there. */
function People({ people }: { people: PersonRecord[] }) {
  if (people.length === 0) return null;
  return (
    <section aria-labelledby="people-heading" className="flex flex-col gap-3 rounded-3xl border border-border-button-default p-5">
      <div className="flex flex-col gap-1">
        <h2 id="people-heading" className="text-headline-semibold text-text-primary">
          People
        </h2>
        <p className="text-body-2-regular text-text-secondary">
          Saved with the entry, names encrypted; check and change them on the entry page. Adding this link to an existing entry adds only
          the named people that entry doesn&apos;t already have, and anyone marked protected here becomes protected there too.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {people.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center gap-2 text-body-regular text-text-primary">
            <Chip variant="caption" color={person.isProtected ? "rose" : person.visibility === "public" ? "lime" : "neutral"}>
              {person.isProtected ? "Protected" : person.visibility === "public" ? "Name shown" : person.hasName ? "Name hidden" : "Not named"}
            </Chip>
            {person.name ? <bdi className="text-body-medium">{person.name}</bdi> : null}
            <span className="text-text-secondary">
              <bdi>{person.role}</bdi>
              {person.age !== null ? `, ${person.age}` : ""}
              {person.isMinor ? ", under 18" : ""}
              {person.sexualOffence ? ", sexual-offence victim" : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Duplicates({ candidates, failureMessage }: { candidates: DuplicateCandidate[]; failureMessage?: string }) {
  return (
    <section aria-labelledby="duplicates-heading" className="flex flex-col gap-3">
      <h2 id="duplicates-heading" className="text-title-3-semibold text-text-primary">
        Possible duplicates
      </h2>
      {failureMessage ? (
        <p role="alert" className="text-body-regular text-text-error-primary">
          {failureMessage}
        </p>
      ) : null}
      {candidates.length === 0 ? (
        <p className="text-body-regular text-text-secondary">No entry in the same district and category from that week.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {candidates.map((candidate) => (
            <DuplicateCard key={candidate.incidentId} candidate={candidate} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DuplicateCard({ candidate }: { candidate: DuplicateCandidate }) {
  const verdict = candidate.verdict ? VERDICTS[candidate.verdict] : null;
  const details = [candidate.incidentDate, candidate.place, candidate.districts].filter(Boolean).join(" · ");
  const headingId = useId();

  return (
    <li aria-labelledby={headingId} className="flex flex-col gap-3 rounded-3xl border border-border-button-default p-5">
      <div className="flex flex-wrap items-center gap-2">
        {verdict ? <Chip color={verdict.color}>{verdict.label}</Chip> : null}
        {candidate.identityMatch ? <Chip color="rose">Same order or document number</Chip> : null}
        {candidate.nameMatch ? <Chip color="rose">Names the same person</Chip> : null}
        <StatusChip status={candidate.status as WorkflowStatus} />
        <span className="text-caption-1-regular tabular-nums text-text-secondary">
          {Math.round(candidate.similarity * 100)}% similar{candidate.method === "words" ? " (by words)" : ""}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <Link
          id={headingId}
          to={`/admin/entries/${candidate.incidentId}`}
          target="_blank"
          className="rounded-sm text-body-semibold text-text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          #{candidate.incidentId} {candidate.headline}
        </Link>
        {details ? <span className="text-body-2-regular text-text-secondary">{details}</span> : null}
        {candidate.summary ? <p className="text-body-2-regular text-text-secondary">{candidate.summary}</p> : null}
        {candidate.reason ? (
          <p className="text-body-2-regular text-text-primary">
            Gemini: <span dir="auto">{candidate.reason}</span>
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <ConfirmAction
          buttonLabel="Add as evidence"
          title={`Add this link to entry #${candidate.incidentId}?`}
          confirmLabel="Add as evidence"
          intent="merge_evidence"
          targetId={candidate.incidentId}
        >
          Its sources are added to “{candidate.headline}” as more evidence for the same incident. No new entry is made.
        </ConfirmAction>
        <ConfirmAction
          buttonLabel="Save as update"
          title={`Add this link to entry #${candidate.incidentId} as an update?`}
          confirmLabel="Save as update"
          intent="merge_update"
          targetId={candidate.incidentId}
        >
          A dated follow-up with this link&apos;s summary goes on the timeline of “{candidate.headline}”, and its sources are added to
          that entry. No new entry is made.
        </ConfirmAction>
      </div>
    </li>
  );
}

/**
 * A button that asks before it acts, in a native modal dialog (focus moves in
 * and back, Escape closes it). The form inside sends the intent.
 */
function ConfirmAction({
  buttonLabel,
  buttonVariant = "secondary",
  title,
  confirmLabel,
  confirmVariant = "primary",
  intent,
  targetId,
  children,
}: {
  buttonLabel: string;
  buttonVariant?: "primary" | "secondary";
  title: string;
  confirmLabel: string;
  confirmVariant?: "primary" | "danger";
  intent: string;
  targetId?: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const navigation = useNavigation();
  const isPending =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === intent &&
    (targetId === undefined || navigation.formData?.get("target_id") === String(targetId));

  return (
    <>
      <Button type="button" variant={buttonVariant} size="small" disabled={isPending} onClick={() => dialog.current?.showModal()}>
        {isPending ? "Saving…" : buttonLabel}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-full max-w-md rounded-3xl border border-border-button-default bg-background-primary-default p-6 text-text-primary backdrop:bg-background-full/70"
      >
        <Form method="post" className="flex flex-col gap-4" onSubmit={() => dialog.current?.close()}>
          <input type="hidden" name="intent" value={intent} />
          {targetId !== undefined ? <input type="hidden" name="target_id" value={targetId} /> : null}
          <h2 id={titleId} className="text-headline-semibold text-balance">
            {title}
          </h2>
          <p className="text-body-regular text-text-secondary">{children}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button type="submit" variant={confirmVariant}>
              {confirmLabel}
            </Button>
          </div>
        </Form>
      </dialog>
    </>
  );
}
