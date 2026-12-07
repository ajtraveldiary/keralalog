/**
 * Resource route for an entry's people (fetcher posts from the people panel):
 * add a person, hide or show a name, mark someone a minor or a sexual-offence
 * victim (one-way), edit details, or remove them. The visibility rules apply
 * here and again in the database, so a direct POST can't publish a protected
 * name. Names are encrypted before storage and never logged.
 */
import { data, redirect } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-people";
import { GENDER_VALUES, PERSON_KIND_VALUES, type Gender, type PersonKind } from "@/lib/entry-vocabulary";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { formFailure } from "@/lib/server/form-errors.server";
import { nameCipherFromEnv, NameCipherError } from "@/lib/server/name-cipher.server";
import { VisibilityError } from "@/lib/server/name-visibility.server";
import {
  addPerson,
  markProtected,
  PersonError,
  PersonNotFoundError,
  removePerson,
  setVisibility,
  updatePerson,
  type PersonInput,
} from "@/lib/server/private/people.server";

function entryId(params: { id: string }): number {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw data(null, { status: 404 });
  return id;
}

/** No page here: a visit goes to the entry. */
export function loader({ params }: Route.LoaderArgs) {
  return redirect(`/admin/entries/${entryId(params)}`);
}

function text(form: FormData, name: string, max: number): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function checked(form: FormData, name: string): boolean {
  return form.get(name) === "on" || form.get(name) === "true";
}

/** The details every person has; errors keyed by field name. */
function parseDetails(form: FormData) {
  const errors: Record<string, string> = {};
  const role = text(form, "role", 100);
  if (!role) errors.role = "Say how the source describes them (patient, student, accused…).";
  const kind = text(form, "kind", 20) as PersonKind | null;
  if (!kind || !PERSON_KIND_VALUES.includes(kind)) errors.kind = "Choose who they are in this entry.";
  const gender = (text(form, "gender", 10) ?? "unknown") as Gender;
  if (!GENDER_VALUES.includes(gender)) errors.gender = "Choose a gender, or Not stated.";
  const ageText = text(form, "age", 10);
  let age: number | null = null;
  if (ageText !== null) {
    age = Number(ageText.replace(/[^\d.-]/g, ""));
    if (!Number.isInteger(age) || age < 0 || age > 120) errors.age = "Give the age in whole years, or leave it blank.";
  }
  return {
    errors,
    details: { role: role ?? "", kind: kind ?? "affected", gender, age, sourceOutlet: text(form, "source_outlet", 200) },
  };
}

function personId(form: FormData): number | null {
  const id = Number(form.get("person_id"));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const id = entryId(params);
  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "add") {
      const { errors, details } = parseDetails(form);
      const name = text(form, "name", 400);
      const nameEnglish = text(form, "name_english", 400);
      if (name && !/[a-z]/i.test(nameEnglish ?? name)) {
        errors.name_english = "Give the name in English spelling too, so it matches other reports of the same person.";
      }
      if (Object.keys(errors).length > 0) return formFailure({ message: "The person wasn't added. Fix the fields marked below.", errors });
      const input: PersonInput = {
        ...details,
        name,
        nameEnglish,
        namedInSource: name !== null,
        isMinor: checked(form, "is_minor"),
        sexualOffence: checked(form, "sexual_offence"),
      };
      await addPerson(env.DB, await nameCipherFromEnv(env, import.meta.env.DEV), id, input, user.email);
      return { ok: true as const, toast: "Person added" };
    }

    const person = personId(form);
    if (person === null) return formFailure({ message: "Unknown person." });

    if (intent === "hide_name") {
      const reason = form.get("reason") === "removal_request" ? "removal_request" : "admin";
      await setVisibility(env.DB, id, person, "private", user.email, { reason, details: text(form, "details", 1000) });
      return { ok: true as const, toast: reason === "removal_request" ? "Name hidden and request logged" : "Name hidden" };
    }
    if (intent === "show_name") {
      await setVisibility(env.DB, id, person, "public", user.email);
      return { ok: true as const, toast: "Name will show on the public entry" };
    }
    if (intent === "mark_minor" || intent === "mark_sexual_offence") {
      await markProtected(env.DB, id, person, intent === "mark_minor" ? "minor" : "sexual_offence", user.email);
      return { ok: true as const, toast: "Marked protected: the name is never shown" };
    }
    if (intent === "update") {
      const { errors, details } = parseDetails(form);
      if (Object.keys(errors).length > 0) return formFailure({ message: "Not saved. Fix the fields marked below.", errors });
      await updatePerson(env.DB, id, person, details, user.email);
      return { ok: true as const, toast: "Saved" };
    }
    if (intent === "remove") {
      await removePerson(env.DB, id, person, user.email);
      return { ok: true as const, toast: "Person removed" };
    }
  } catch (error) {
    if (error instanceof PersonNotFoundError) throw data(null, { status: 404 });
    if (error instanceof VisibilityError) return formFailure({ message: error.message });
    if (error instanceof PersonError) return formFailure({ message: error.message, errors: error.field ? { [error.field]: error.message } : undefined });
    if (error instanceof NameCipherError) return formFailure({ message: error.message });
    throw error;
  }

  return formFailure({ message: "Unknown action." });
}
