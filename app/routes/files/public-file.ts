/**
 * Public copies of stored evidence files: /posters/<sha256>.webp and
 * /documents/<sha256>.pdf. A file is served only while its entry is Verified
 * (nothing is public until a person approves it and its source is archived);
 * otherwise it is a 404, the same as a file that doesn't exist.
 *
 * The browser cache is kept to a day so a takedown takes effect soon; the
 * file itself never changes (its name is its hash).
 */
import { data } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/public-file";
import { storedFileKey, storedFileResponse } from "@/lib/server/evidence-files.server";
import { isPublicFile } from "@/lib/server/public-queries.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const kind = new URL(request.url).pathname.split("/")[1];
  const key = storedFileKey(kind, params.file);
  if (!key || !(await isPublicFile(env.DB, key))) throw data("Not found", { status: 404 });
  return storedFileResponse(request, env.FILES, key, "public, max-age=86400");
}
