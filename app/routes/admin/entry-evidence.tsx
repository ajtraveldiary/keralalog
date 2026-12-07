/**
 * Resource route for an entry's sources (fetcher posts from the evidence
 * panel): add a link or poster, remove one, or retry a link whose archiving
 * failed. The evidence rules apply here, so a direct POST of a video or
 * poster without an article is refused just as the form refuses it. Saved
 * links go to the Wayback queue.
 */
import { data, redirect } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/entry-evidence";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { ArchiveRetryError, enqueueQueuedFor, retryArchive } from "@/lib/server/archive.server";
import { addEvidence, EntryNotFoundError, removeEvidence } from "@/lib/server/entries.server";
import { deleteFileIfUnused, preparePoster, withStoredPoster } from "@/lib/server/evidence-files.server";
import { parseEvidenceForm } from "@/lib/server/evidence-form.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { POSTER_MAX_BYTES } from "@/lib/server/poster-image.server";
import { withYouTubeDetails } from "@/lib/server/youtube.server";

/** The largest request this route reads: one poster plus the text fields. */
const MAX_REQUEST_BYTES = POSTER_MAX_BYTES + 256 * 1024;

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

  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return formFailure({ message: "The poster wasn't added.", errors: { poster_file: "The image is larger than 5 MB." } });
  }
  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "add") {
      const parsed = parseEvidenceForm(form, { required: true, allowPoster: true });
      if (Object.keys(parsed.errors).length > 0) {
        return formFailure({ message: "The source wasn't added. Fix the fields marked below.", errors: parsed.errors });
      }
      const items = await withYouTubeDetails(parsed.items);

      if (parsed.poster) {
        const poster = await preparePoster(parsed.poster.file, parsed.poster.claimedHash);
        const withPoster = items.map((item) => (item.type === "poster" ? { ...item, poster: poster.ref } : item));
        await withStoredPoster(env.DB, env.FILES, poster, () => addEvidence(env.DB, id, withPoster, user.email));
      } else {
        await addEvidence(env.DB, id, items, user.email);
      }
      await enqueueQueuedFor(env.DB, env.ARCHIVE_QUEUE, id);

      const kind = parsed.poster ? "Poster" : items.at(-1)?.type === "youtube" ? "Video" : "Source";
      return { ok: true as const, toast: items.length > 1 ? `${kind} and article added` : `${kind} added` };
    }

    if (intent === "remove") {
      const evidenceId = Number(form.get("evidence_id"));
      if (!Number.isInteger(evidenceId) || evidenceId <= 0) return formFailure({ message: "Unknown source." });
      const removed = await removeEvidence(env.DB, id, evidenceId, user.email);
      await deleteFileIfUnused(env.DB, env.FILES, removed.fileKey);
      return { ok: true as const, toast: "Source removed" };
    }

    if (intent === "retry_archive") {
      const evidenceId = Number(form.get("evidence_id"));
      if (!Number.isInteger(evidenceId) || evidenceId <= 0) return formFailure({ message: "Unknown source." });
      await retryArchive(env.DB, env.ARCHIVE_QUEUE, id, evidenceId, user.email);
      return { ok: true as const, toast: "Sent to the Wayback Machine again" };
    }
  } catch (error) {
    if (error instanceof EntryNotFoundError) throw data(null, { status: 404 });
    if (error instanceof ArchiveRetryError) return formFailure({ message: error.message });
    return handleWriteError(error, "supporting_article_url");
  }

  return formFailure({ message: "Unknown action." });
}
