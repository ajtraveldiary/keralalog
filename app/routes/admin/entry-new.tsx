import { redirect } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-new";
import { EntryForm } from "@/components/admin/entry-form";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { enqueueQueuedFor } from "@/lib/server/archive.server";
import { createEntry } from "@/lib/server/entries.server";
import { parseEntryForm } from "@/lib/server/entry-form.server";
import { parseEvidenceForm } from "@/lib/server/evidence-form.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { withYouTubeDetails } from "@/lib/server/youtube.server";
import { pageMeta } from "@/lib/site";

export function meta() {
  return pageMeta("Add entry");
}

export async function loader() {
  return { reference: await loadReferenceData(env.DB) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const form = await request.formData();
  const reference = await loadReferenceData(env.DB);

  const entry = parseEntryForm(form, reference);
  const evidence = parseEvidenceForm(form, { required: false });
  const errors = { ...entry.errors, ...evidence.errors };
  if (Object.keys(errors).length > 0) {
    return formFailure({ message: "The entry wasn't saved. Fix the fields marked below.", errors });
  }

  let id: number;
  try {
    // A video alone is refused here even if the form was bypassed.
    id = await createEntry(env.DB, entry.input, await withYouTubeDetails(evidence.items), user.email);
  } catch (error) {
    return handleWriteError(error, "supporting_article_url");
  }
  await enqueueQueuedFor(env.DB, env.ARCHIVE_QUEUE, id);
  return redirect(`/admin/entries/${id}?saved=created`);
}

export default function NewEntry({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-6">
      <h1 id="entry-form-heading" className="text-display-4-semibold text-text-primary">
        Add entry
      </h1>
      <EntryForm
        reference={loaderData.reference}
        errors={actionData?.errors}
        message={actionData?.message}
        submitLabel="Save draft"
        withEvidence
      />
    </div>
  );
}
