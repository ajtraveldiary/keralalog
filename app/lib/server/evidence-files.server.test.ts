import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { addEvidence, createEntry, EntryValidationError, getEntry, removeEvidence, type NewEvidence } from "./entries.server";
import { EvidenceRuleError } from "./evidence-rules.server";
import { deleteFileIfUnused, preparePoster, storedFileKey, withStoredPoster } from "./evidence-files.server";
import { sha256Hex } from "./poster-image.server";
import { article, entryInput, webpBytes } from "./test-helpers";

const db = env.DB;
const files = env.FILES;
const ADMIN = "admin@example.com";

let seed = 0;
function posterFile(bytes = webpBytes(1080, 1350, [], ++seed)): File {
  return new File([bytes], "poster.webp", { type: "image/webp" });
}

function posterItem(): NewEvidence {
  return {
    type: "poster",
    url: "https://www.instagram.com/p/example/",
    outlet: "Example News",
    title: null,
    publishedDate: null,
    description: null,
  };
}

/** Uploads a poster to an entry the way the evidence route does. */
async function uploadPoster(incidentId: number, file: File, claimedHash: string | null = null) {
  const poster = await preparePoster(file, claimedHash);
  await withStoredPoster(db, files, poster, () =>
    addEvidence(db, incidentId, [{ ...posterItem(), poster: poster.ref }], ADMIN),
  );
  return poster;
}

describe("poster uploads", () => {
  it("stores the image in R2 under its hash and records it on the entry", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    const file = posterFile();
    const poster = await uploadPoster(id, file);

    const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
    expect(poster.ref.key).toBe(`posters/${hash}.webp`);
    expect(await files.head(poster.ref.key)).not.toBeNull();

    const stored = (await getEntry(db, id)).evidence.find((item) => item.type === "poster")!;
    expect(stored).toMatchObject({ fileKey: poster.ref.key, imageWidth: 1080, imageHeight: 1350, archiveStatus: "none" });
  });

  it("refuses the same poster twice, naming the entry that has it", async () => {
    const first = await createEntry(db, entryInput(), [article()], ADMIN);
    const second = await createEntry(db, entryInput(), [article()], ADMIN);
    const bytes = webpBytes(1080, 1350, [], ++seed);
    await uploadPoster(first, posterFile(bytes));

    const attempt = uploadPoster(second, posterFile(bytes));
    await expect(attempt).rejects.toThrow(EntryValidationError);
    await expect(attempt).rejects.toMatchObject({ errors: { poster_file: `This poster is already stored, on entry #${first}.` } });
    expect((await getEntry(db, second)).evidence.some((item) => item.type === "poster")).toBe(false);
  });

  it("refuses a poster on an entry with no article, and removes the stored image again", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    const file = posterFile();
    const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
    await expect(uploadPoster(id, file)).rejects.toThrow(EvidenceRuleError);
    expect(await files.head(`posters/${hash}.webp`)).toBeNull();
  });

  it("refuses an image whose hash doesn't match what the browser sent", async () => {
    await expect(preparePoster(posterFile(), "0".repeat(64))).rejects.toMatchObject({
      errors: { poster_file: "The image changed on the way. Add it again." },
    });
  });

  it("refuses a file that isn't a clean poster image", async () => {
    const svg = new File(["<svg/>"], "poster.webp", { type: "image/webp" });
    await expect(preparePoster(svg, null)).rejects.toThrow(EntryValidationError);
  });

  it("deletes the stored image when the poster is removed", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    const poster = await uploadPoster(id, posterFile());
    const posterId = (await getEntry(db, id)).evidence.find((item) => item.type === "poster")!.id;

    const removed = await removeEvidence(db, id, posterId, ADMIN);
    await deleteFileIfUnused(db, files, removed.fileKey);
    expect(await files.head(poster.ref.key)).toBeNull();
  });
});

describe("storedFileKey", () => {
  it("accepts only hash-named files of the right kind", () => {
    const hash = "b".repeat(64);
    expect(storedFileKey("posters", `${hash}.webp`)).toBe(`posters/${hash}.webp`);
    expect(storedFileKey("posters", `${hash}.jpg`)).toBe(`posters/${hash}.jpg`);
    expect(storedFileKey("documents", `${hash}.pdf`)).toBe(`documents/${hash}.pdf`);
    expect(storedFileKey("documents", `${hash}.webp`)).toBeNull();
    expect(storedFileKey("posters", "../secrets.webp")).toBeNull();
    expect(storedFileKey("other", `${hash}.pdf`)).toBeNull();
  });
});
