/**
 * An entry's people: who the sources name or describe, and whether the public
 * entry may show each name. Names appear here for admins only; the public
 * site shows a name only when the visibility rules allow it, and never for a
 * minor or a sexual-offence victim. Every change goes through fetchers to
 * /admin/entries/:id/people, which applies the same rules.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import { CheckboxField, ErrorSummary, NumberInput, RadioChoice, SelectChoice, TextArea, TextInput } from "@/components/admin/form-fields";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { toast } from "@/components/base/toast/toast";
import { GENDERS, PERSON_KINDS } from "@/lib/entry-vocabulary";
import type { PersonRecord } from "@/lib/server/private/people.server";

interface PeopleActionData {
  ok: boolean;
  toast?: string;
  message?: string;
  errors?: Record<string, string>;
}

const KIND_OPTIONS = PERSON_KINDS.map((kind) => ({ value: kind.value, label: kind.label, description: kind.description }));
const GENDER_OPTIONS = GENDERS.map((gender) => ({ value: gender.value, label: gender.label }));

function visibilityChip(person: PersonRecord): { label: string; color: ChipColor; note: string | null } {
  if (person.isProtected) {
    const why = person.isMinor
      ? "a minor"
      : person.sexualOffence
        ? "a sexual-offence victim"
        : person.age !== null && person.age < 18
          ? "under 18"
          : "the same name as a protected person";
    return { label: "Protected", color: "rose", note: `Never shown: ${why}.` };
  }
  if (person.visibility === "public") return { label: "Name shown", color: "lime", note: null };
  if (!person.hasName) return { label: "Not named", color: "neutral", note: "Described by role, age and place." };
  if (person.hiddenReason === "removal_request") return { label: "Hidden on request", color: "neutral", note: "Hidden at the person's or family's request." };
  return { label: "Name hidden", color: "neutral", note: null };
}

export function PeoplePanel({
  entryId,
  people,
  namesOff,
  standIn,
  namedInText,
}: {
  entryId: number;
  people: PersonRecord[];
  /** The name keys aren't set: names can't be stored or read. */
  namesOff: boolean;
  standIn: boolean;
  /** People whose name appears in the headline or summaries. */
  namedInText: PersonRecord[];
}) {
  const action = `/admin/entries/${entryId}/people`;
  const adder = useFetcher<PeopleActionData>({ key: `add-person-${entryId}` });
  const [formKey, setFormKey] = useState(0);
  const isAdding = adder.state !== "idle";

  useEffect(() => {
    if (adder.state === "idle" && adder.data?.ok) {
      setFormKey((key) => key + 1);
      toast(adder.data.toast ?? "Person added", { status: "success" });
    }
  }, [adder.state, adder.data]);

  return (
    <section aria-labelledby="people-heading" className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-full p-5">
      <div className="flex flex-col gap-1">
        <h2 id="people-heading" className="text-headline-semibold text-text-primary">
          People
        </h2>
        <p className="text-body-2-regular text-text-secondary">
          Names are stored encrypted. The public entry shows a name only for an adult the outlet named, with “as reported by”;
          minors and sexual-offence victims are never named.
        </p>
      </div>

      {namesOff ? (
        <p role="status" className="text-body-2-regular text-text-error-primary">
          Names can&apos;t be stored or read: the NAME_ENC_KEY and NAME_HMAC_KEY secrets aren&apos;t set.
        </p>
      ) : standIn ? (
        <p className="text-caption-1-regular text-text-secondary">Local stand-in keys: names here are encrypted with public development keys.</p>
      ) : null}

      {namedInText.length > 0 ? (
        <p role="alert" className="text-body-2-regular text-text-error-primary">
          The headline, a summary or an update names {namedInText.map((person) => person.role).join(", ")}. Names belong here only: describe people in
          the entry text by role, age and place.
        </p>
      ) : null}

      {people.length === 0 ? (
        <p className="text-body-regular text-text-secondary">No people recorded.</p>
      ) : (
        <ul className="flex flex-col">
          {people.map((person) => (
            <PersonItem key={person.id} person={person} action={action} />
          ))}
        </ul>
      )}

      <details className="rounded-2xl border border-border-button-default">
        <summary className="cursor-pointer rounded-2xl px-4 py-3 text-body-medium text-text-primary outline-none hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring">
          Add a person
        </summary>
        <adder.Form key={formKey} method="post" action={action} className="flex flex-col gap-4 px-4 pt-2 pb-4">
          <input type="hidden" name="intent" value="add" />
          {adder.data && !adder.data.ok ? <ErrorSummary message={adder.data.message} errors={adder.data.errors} /> : null}
          <DetailFields errors={adder.data?.ok ? undefined : adder.data?.errors} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              name="name"
              label="Name as printed"
              hint="Exactly as the source prints it, in its script. Leave blank if the source doesn't name them."
              error={adder.data?.ok ? undefined : adder.data?.errors?.name}
              maxLength={200}
            />
            <TextInput
              name="name_english"
              label="Name in English spelling"
              hint="For matching other reports of the same person. Not shown."
              error={adder.data?.ok ? undefined : adder.data?.errors?.name_english}
              maxLength={200}
            />
          </div>
          <div className="flex flex-col gap-2">
            <CheckboxField name="is_minor" label="Under 18" hint="Their name is never shown. This can't be undone." />
            <CheckboxField name="sexual_offence" label="Victim of a sexual offence" hint="Their name is never shown. This can't be undone." />
          </div>
          <div>
            <Button type="submit" disabled={isAdding}>
              {isAdding ? "Adding…" : "Add person"}
            </Button>
          </div>
        </adder.Form>
      </details>
    </section>
  );
}

/** Role, kind, age, gender and outlet: shared by the add and edit forms. */
function DetailFields({ person, errors }: { person?: PersonRecord; errors?: Record<string, string> }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput
          name="role"
          label="Role"
          hint="As the source describes them: patient, student, accused…"
          error={errors?.role}
          defaultValue={person?.role}
          maxLength={100}
          isRequired
        />
        <TextInput
          name="source_outlet"
          label="Outlet that printed it"
          hint="Shown as “as reported by …”."
          error={errors?.source_outlet}
          defaultValue={person?.sourceOutlet}
          maxLength={200}
        />
      </div>
      <RadioChoice
        name="kind"
        label="Who they are in this entry"
        options={KIND_OPTIONS}
        defaultValue={person?.kind ?? "affected"}
        error={errors?.kind}
        isRequired
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberInput name="age" label="Age" error={errors?.age} defaultValue={person?.age} />
        <SelectChoice name="gender" label="Gender" options={GENDER_OPTIONS} defaultValue={person?.gender ?? "unknown"} error={errors?.gender} />
      </div>
    </>
  );
}

function PersonItem({ person, action }: { person: PersonRecord; action: string }) {
  const fetcher = useFetcher<PeopleActionData>();
  const [editKey, setEditKey] = useState(0);
  const chip = visibilityChip(person);
  const kind = PERSON_KINDS.find((option) => option.value === person.kind)?.label ?? person.kind;
  const gender = person.gender !== "unknown" ? GENDERS.find((option) => option.value === person.gender)?.label : null;
  const pendingIntent = fetcher.state !== "idle" ? fetcher.formData?.get("intent") : null;
  const failure = fetcher.data && !fetcher.data.ok ? fetcher.data : undefined;
  const canShow = !person.isProtected && person.visibility === "private" && person.hasName && person.namedInSource && person.hiddenReason !== "removal_request";
  const label = person.name ?? person.role;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      toast(fetcher.data.toast ?? "Saved", { status: "success" });
      setEditKey((key) => key + 1);
    }
  }, [fetcher.state, fetcher.data]);

  const post = (intent: string, extra: ReactNode = null, children: ReactNode, variant: "primary" | "secondary" = "secondary") => (
    <fetcher.Form method="post" action={action}>
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="person_id" value={person.id} />
      {extra}
      <Button type="submit" variant={variant} size="small" disabled={fetcher.state !== "idle"}>
        {pendingIntent === intent ? "Working…" : children}
      </Button>
    </fetcher.Form>
  );

  return (
    <li className="flex flex-col gap-3 border-t border-separator-border py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip variant="caption" color={chip.color}>
              {chip.label}
            </Chip>
            <Chip variant="caption" color="gray">
              {kind}
            </Chip>
          </div>
          <p className="text-body-medium text-text-primary">
            {person.name ? (
              <bdi>{person.name}</bdi>
            ) : person.nameUnreadable ? (
              <span className="text-text-secondary">Name stored, can&apos;t be read with the current key</span>
            ) : (
              <span className="text-text-secondary">Not named</span>
            )}
            <span className="text-text-secondary">
              {" "}
              · <bdi>{person.role}</bdi>
              {person.age !== null ? `, ${person.age}` : ""}
              {gender ? `, ${gender.toLowerCase()}` : ""}
            </span>
          </p>
          {person.hasName && person.sourceOutlet ? (
            <p className="text-body-2-regular text-text-secondary">
              As reported by <bdi>{person.sourceOutlet}</bdi>
            </p>
          ) : null}
          {chip.note ? <p className="text-caption-1-regular text-text-secondary">{chip.note}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {person.visibility === "public" ? post("hide_name", <input type="hidden" name="reason" value="admin" />, "Hide name") : null}
          {canShow ? post("show_name", null, "Show name") : null}
        </div>
      </div>

      <details className="rounded-2xl border border-border-button-default">
        <summary className="cursor-pointer rounded-2xl px-4 py-2 text-body-2-medium text-text-primary outline-none hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring">
          More for <bdi>{label}</bdi>
        </summary>
        <div className="flex flex-col gap-5 px-4 pt-2 pb-4">
          <fetcher.Form key={editKey} method="post" action={action} className="flex flex-col gap-4">
            <input type="hidden" name="intent" value="update" />
            <input type="hidden" name="person_id" value={person.id} />
            <DetailFields person={person} errors={failure?.errors} />
            <div>
              <Button type="submit" variant="secondary" size="small" disabled={fetcher.state !== "idle"}>
                {pendingIntent === "update" ? "Saving…" : "Save details"}
              </Button>
            </div>
          </fetcher.Form>

          {person.hasName && person.hiddenReason !== "removal_request" ? (
            <fetcher.Form method="post" action={action} className="flex flex-col gap-3 border-t border-separator-border pt-4">
              <input type="hidden" name="intent" value="hide_name" />
              <input type="hidden" name="person_id" value={person.id} />
              <input type="hidden" name="reason" value="removal_request" />
              <TextArea
                name="details"
                label="Hide after a request"
                hint="For a request from the person or their family. The name stays hidden for good. Note when and how it arrived; don't type the name."
                rows={2}
              />
              <div>
                <Button type="submit" variant="secondary" size="small" disabled={fetcher.state !== "idle"}>
                  {pendingIntent === "hide_name" ? "Working…" : "Hide and log the request"}
                </Button>
              </div>
            </fetcher.Form>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-separator-border pt-4">
            <p className="text-body-2-regular text-text-secondary">Protection can&apos;t be undone: the name is then never shown anywhere.</p>
            <div className="flex flex-wrap gap-2">
              {!person.isMinor ? post("mark_minor", null, "Mark as under 18") : null}
              {!person.sexualOffence ? post("mark_sexual_offence", null, "Mark as sexual-offence victim") : null}
              {post("remove", null, "Remove person")}
            </div>
          </div>
        </div>
      </details>

      {failure && !failure.errors ? (
        <p role="alert" className="text-caption-1-medium text-text-error-primary">
          {failure.message}
        </p>
      ) : null}
    </li>
  );
}
