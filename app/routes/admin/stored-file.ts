/**
 * Admin copies of stored evidence files (/admin/files/posters/<sha256>.webp,
 * /admin/files/documents/<sha256>.pdf), for entries that aren't public yet.
 * Behind requireAdmin like the rest of /admin, and never cached by shared caches.
 */
import { data } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/stored-file";
import { storedFileKey, storedFileResponse } from "@/lib/server/evidence-files.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const key = storedFileKey(params.kind, params.file);
  if (!key) throw data("Not found", { status: 404 });
  return storedFileResponse(request, env.FILES, key, "private, max-age=3600");
}
