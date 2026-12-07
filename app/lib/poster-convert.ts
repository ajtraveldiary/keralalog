/**
 * Browser side of a poster upload (project plan, poster uploads): redraws
 * the image on a canvas and encodes it as WebP, which drops every bit of
 * metadata (camera, location, editing history), shrinks it to at most
 * POSTER_MAX_SIDE pixels, and hashes the result so the Worker can check
 * nothing changed on the way. Where the browser can't write WebP it falls
 * back to JPEG, which also carries no metadata from a canvas.
 *
 * The Worker checks all of this again (lib/server/poster-image.server.ts).
 */

/** Longest side after conversion. The Worker accepts up to 4096. */
export const POSTER_MAX_SIDE = 2048;
/** Matches POSTER_MAX_BYTES on the Worker. */
export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
/** Accepted before conversion: anything the browser can decode, within reason. */
export const POSTER_SOURCE_MAX_BYTES = 40 * 1024 * 1024;
export const POSTER_SOURCE_EXTENSIONS = ["webp", "jpg", "jpeg", "png", "gif", "avif", "heic", "heif", "bmp"] as const;

export interface ConvertedPoster {
  file: File;
  sha256: string;
  width: number;
  height: number;
}

export class PosterConvertError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PosterConvertError";
  }
}

async function encode(canvas: OffscreenCanvas, type: "image/webp" | "image/jpeg", quality: number): Promise<Blob> {
  return canvas.convertToBlob({ type, quality });
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function convertPoster(source: File): Promise<ConvertedPoster> {
  if (source.type && !source.type.startsWith("image/")) {
    throw new PosterConvertError("This isn't an image. Add the poster as a picture file.");
  }

  let bitmap: ImageBitmap;
  try {
    // Applies the camera's rotation before the metadata that records it is dropped.
    bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  } catch {
    throw new PosterConvertError("This browser can't open that image. Save it as JPEG or PNG and try again.");
  }

  const scale = Math.min(1, POSTER_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new PosterConvertError("This browser can't convert images. Try another browser.");
  // A white ground, so transparent areas don't turn black in JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let blob: Blob | null = null;
  for (const quality of [0.86, 0.72, 0.6]) {
    blob = await encode(canvas, "image/webp", quality);
    // Browsers that can't write WebP return PNG instead.
    if (blob.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality + 0.04);
    if (blob.size <= POSTER_MAX_BYTES) break;
  }
  if (!blob || blob.size > POSTER_MAX_BYTES) {
    throw new PosterConvertError("The image is still larger than 5 MB after compression. Crop it and try again.");
  }

  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  const sha256 = await sha256Hex(await blob.arrayBuffer());
  return { file: new File([blob], `poster.${extension}`, { type: blob.type }), sha256, width, height };
}
