/**
 * Resource route for an entry's follow-ups (fetcher posts from the updates
 * panel): add one, with its source link and, for a corruption case, the
 * stage it reached; or remove one. A new source goes to the Wayback queue.
 */
import { data, redirect } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-updates";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { enqueueQueuedFor } from "@/lib/server/archive.server";
import { EntryNotFoundError, EntryValidationError } from "@/lib/server/entries.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { addUpdate, parseUpdateForm, removeUpdate } from "@/lib/server/updates.server";

function entryId(params: { id: string }): number {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw data(null, { status: 404 });
  return id;
}

/** No page here: a visit goes to the entry. */
export function loader({ params }: Route.LoaderArgs) {
  return redirect(`/admin/entries/${entryId(params)}`);
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const id = entryId(params);
  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "add") {
      const { input, errors } = parseUpdateForm(form, new Date().toISOString().slice(0, 10));
      if (!input) return formFailure({ message: "The update wasn't added. Fix the fields marked below.", errors });
      const { sourceAdded } = await addUpdate(env.DB, id, input, user.email);
      if (sourceAdded) await enqueueQueuedFor(env.DB, env.ARCHIVE_QUEUE, id);
      return { ok: true as const, toast: sourceAdded ? "Update added, and its link added to the sources" : "Update added" };
    }

    if (intent === "remove") {
      const updateId = Number(form.get("update_id"));
      if (!Number.isInteger(updateId) || updateId <= 0) return formFailure({ message: "Unknown update." });
      await removeUpdate(env.DB, id, updateId, user.email);
      return { ok: true as const, toast: "Update removed" };
    }
  } catch (error) {
    if (error instanceof EntryNotFoundError) throw data(null, { status: 404 });
    // The source link's errors belong beside this form's link field.
    if (error instanceof EntryValidationError && error.errors.evidence_url) {
      const { evidence_url, ...rest } = error.errors;
      return formFailure({ message: error.message, errors: { ...rest, source_url: evidence_url } });
    }
    return handleWriteError(error, "source_url");
  }

  return formFailure({ message: "Unknown action." });
}
