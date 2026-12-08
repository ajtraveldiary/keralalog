/**
 * Evidence files in R2 (binding FILES): outlet posters at
 * posters/<sha256>.<webp|jpg> and official-document PDFs at
 * documents/<sha256>.pdf. Keys are content hashes, so the same image can't be
 * stored twice and a stored file never changes.
 */
import { EntryValidationError, findPosterHolder, type StoredPosterRef } from "@/lib/server/entries.server";
import { inspectPoster, PosterImageError, sha256Hex, type PosterImage } from "@/lib/server/poster-image.server";

export interface PreparedPoster {
  bytes: Uint8Array;
  image: PosterImage;
  ref: StoredPosterRef;
}

const HASH = /^[0-9a-f]{64}$/;

/**
 * Checks an uploaded poster and works out where it will be stored. The hash
 * the browser sent must match the bytes that arrived.
 */
export async function preparePoster(file: File, claimedHash: string | null): Promise<PreparedPoster> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let image: PosterImage;
  try {
    image = inspectPoster(bytes);
  } catch (error) {
    if (error instanceof PosterImageError) {
      throw new EntryValidationError("The poster wasn't added.", { poster_file: error.message });
    }
    throw error;
  }

  const hash = await sha256Hex(bytes);
  if (claimedHash && claimedHash.toLowerCase() !== hash) {
    throw new EntryValidationError("The poster wasn't added.", {
      poster_file: "The image changed on the way. Add it again.",
    });
  }
  return {
    bytes,
    image,
    ref: { key: `posters/${hash}.${image.extension}`, hash, width: image.width, height: image.height },
  };
}

/**
 * Stores the poster, runs `save` (the database write), and removes the stored
 * image again if the save fails and nothing else uses it.
 */
export async function withStoredPoster<T>(
  db: D1Database,
  files: R2Bucket,
  poster: PreparedPoster,
  save: () => Promise<T>,
): Promise<T> {
  const holder = await findPosterHolder(db, poster.ref.hash);
  if (holder !== null) {
    throw new EntryValidationError("Not saved: this poster is already stored.", {
      poster_file: `This poster is already stored, on entry #${holder}.`,
    });
  }

  await files.put(poster.ref.key, poster.bytes, {
    httpMetadata: { contentType: poster.image.contentType },
    sha256: poster.ref.hash,
  });
  try {
    return await save();
  } catch (error) {
    await deleteFileIfUnused(db, files, poster.ref.key);
    throw error;
  }
}

/** Deletes a stored file unless an evidence row or an official figure's source still points at it. */
export async function deleteFileIfUnused(db: D1Database, files: R2Bucket, key: string | null): Promise<void> {
  if (!key) return;
  const user = await db
    .prepare(`SELECT 1 FROM evidence WHERE file_key = ?1 UNION ALL SELECT 1 FROM indicator_sources WHERE file_key = ?1 LIMIT 1`)
    .bind(key)
    .first();
  if (!user) await files.delete(key);
}

/* ---------------------------------------------------------------- serving */

export type StoredFileKind = "posters" | "documents";

const FILE_NAME: Record<StoredFileKind, RegExp> = {
  posters: /^([0-9a-f]{64})\.(webp|jpg)$/,
  documents: /^([0-9a-f]{64})\.pdf$/,
};

/** The R2 key for a requested file name, or null if the name can't be one of ours. */
export function storedFileKey(kind: string, fileName: string): string | null {
  if (kind !== "posters" && kind !== "documents") return null;
  const match = FILE_NAME[kind].exec(fileName);
  return match && HASH.test(match[1]) ? `${kind}/${fileName}` : null;
}

/**
 * Serves a stored file. `cacheControl` differs for public and admin copies;
 * the hash in the name doubles as the ETag.
 */
export async function storedFileResponse(
  request: Request,
  files: R2Bucket,
  key: string,
  cacheControl: string,
): Promise<Response> {
  const etag = `"${key.split("/")[1].split(".")[0]}"`;
  const headers = new Headers({
    "Cache-Control": cacheControl,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });

  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });

  const object = await files.get(key);
  if (!object) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const isPdf = key.endsWith(".pdf");
  headers.set("Content-Type", isPdf ? "application/pdf" : key.endsWith(".webp") ? "image/webp" : "image/jpeg");
  headers.set("Content-Length", String(object.size));
  headers.set("Content-Disposition", "inline");
  // Images never run anything; PDFs are left to the browser's viewer.
  if (!isPdf) headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  return new Response(request.method === "HEAD" ? null : object.body, { headers });
}
