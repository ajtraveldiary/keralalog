/**
 * Resource route for adding and removing an entry's sources (fetcher posts
 * from the evidence panel). The evidence rules apply here, so a direct POST
 * of a video without an article is refused just as the form refuses it.
 */
import { data, redirect } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-evidence";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { addEvidence, EntryNotFoundError, removeEvidence } from "@/lib/server/entries.server";
import { parseEvidenceForm } from "@/lib/server/evidence-form.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";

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
      const { items, errors } = parseEvidenceForm(form, { required: true });
      if (Object.keys(errors).length > 0) {
        return formFailure({ message: "The source wasn't added. Fix the fields marked below.", errors });
      }
      await addEvidence(env.DB, id, items, user.email);
      return { ok: true as const, toast: items.length > 1 ? "Video and article added" : "Source added" };
    }

    if (intent === "remove") {
      const evidenceId = Number(form.get("evidence_id"));
      if (!Number.isInteger(evidenceId) || evidenceId <= 0) return formFailure({ message: "Unknown source." });
      await removeEvidence(env.DB, id, evidenceId, user.email);
      return { ok: true as const, toast: "Source removed" };
    }
  } catch (error) {
    if (error instanceof EntryNotFoundError) throw data(null, { status: 404 });
    return handleWriteError(error, "supporting_article_url");
  }

  return formFailure({ message: "Unknown action." });
}
