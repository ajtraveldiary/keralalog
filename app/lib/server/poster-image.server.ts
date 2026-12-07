/**
 * Checks an uploaded poster before it is stored. The browser re-encodes every
 * poster on a canvas (WebP, or JPEG where the browser can't write WebP), which
 * drops the camera and location metadata; the Worker doesn't trust that and
 * refuses any image that still carries metadata, isn't a still WebP or JPEG,
 * or is too large. It also reads the image's size.
 */

export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
export const POSTER_MAX_SIDE = 4096;

export type PosterFormat = "webp" | "jpeg";

export interface PosterImage {
  format: PosterFormat;
  contentType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
  width: number;
  height: number;
}

export class PosterImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PosterImageError";
  }
}

const METADATA_MESSAGE =
  "This image still carries metadata (such as camera or location details). Add it again through the form, which removes it.";

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function readWebp(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(4, true) + 8 !== bytes.length) {
    throw new PosterImageError("The image file is damaged. Try adding it again.");
  }

  let size: { width: number; height: number } | null = null;
  let offset = 12;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new PosterImageError("The image file is damaged. Try adding it again.");
    const fourcc = ascii(bytes, offset, 4);
    const length = view.getUint32(offset + 4, true);
    const data = offset + 8;
    if (data + length > bytes.length) throw new PosterImageError("The image file is damaged. Try adding it again.");

    switch (fourcc) {
      case "VP8X":
        if (length < 10) throw new PosterImageError("The image file is damaged. Try adding it again.");
        if (bytes[data] & 0x02) throw new PosterImageError("Animated images can't be added as posters.");
        if (bytes[data] & 0x0c) throw new PosterImageError(METADATA_MESSAGE);
        size = {
          width: 1 + (bytes[data + 4] | (bytes[data + 5] << 8) | (bytes[data + 6] << 16)),
          height: 1 + (bytes[data + 7] | (bytes[data + 8] << 8) | (bytes[data + 9] << 16)),
        };
        break;
      case "VP8 ":
        if (length < 10 || bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) {
          throw new PosterImageError("The image file is damaged. Try adding it again.");
        }
        size ??= { width: view.getUint16(data + 6, true) & 0x3fff, height: view.getUint16(data + 8, true) & 0x3fff };
        break;
      case "VP8L": {
        if (length < 5 || bytes[data] !== 0x2f) throw new PosterImageError("The image file is damaged. Try adding it again.");
        const bits = view.getUint32(data + 1, true);
        size ??= { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
        break;
      }
      case "ALPH":
      case "ICCP":
        break;
      case "EXIF":
      case "XMP ":
        throw new PosterImageError(METADATA_MESSAGE);
      case "ANIM":
      case "ANMF":
        throw new PosterImageError("Animated images can't be added as posters.");
      default:
        throw new PosterImageError("This image has parts a poster can't carry. Add it again through the form.");
    }
    offset = data + length + (length % 2);
  }

  if (!size) throw new PosterImageError("The image file is damaged. Try adding it again.");
  return size;
}

/** JPEG markers that start a frame and carry its size (SOF0–SOF15, not DHT/JPG/DAC). */
const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
/** APP0 (JFIF), APP2 (ICC colour profile) and APP14 (Adobe colour transform) hold no personal data. */
const ALLOWED_APP_MARKERS = new Set([0xe0, 0xe2, 0xee]);

function readJpeg(bytes: Uint8Array): { width: number; height: number } {
  let size: { width: number; height: number } | null = null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) throw new PosterImageError("The image file is damaged. Try adding it again.");
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) break; // end of image
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) {
      throw new PosterImageError("The image file is damaged. Try adding it again.");
    }
    if ((marker >= 0xe0 && marker <= 0xef && !ALLOWED_APP_MARKERS.has(marker)) || marker === 0xfe) {
      throw new PosterImageError(METADATA_MESSAGE);
    }
    if (SOF_MARKERS.has(marker) && length >= 7) {
      size = {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }
    if (marker === 0xda) break; // start of scan: only image data follows
    offset += 2 + length;
  }
  if (!size || size.width === 0 || size.height === 0) {
    throw new PosterImageError("The image file is damaged. Try adding it again.");
  }
  return size;
}

export function inspectPoster(bytes: Uint8Array): PosterImage {
  if (bytes.length === 0) throw new PosterImageError("The image is empty.");
  if (bytes.length > POSTER_MAX_BYTES) {
    throw new PosterImageError("The image is larger than 5 MB after compression. Crop it or use a smaller copy.");
  }

  let poster: PosterImage;
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    poster = { format: "webp", contentType: "image/webp", extension: "webp", ...readWebp(bytes) };
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    poster = { format: "jpeg", contentType: "image/jpeg", extension: "jpg", ...readJpeg(bytes) };
  } else {
    throw new PosterImageError("Only images converted by the form can be added. Pick the image again.");
  }

  if (poster.width > POSTER_MAX_SIDE || poster.height > POSTER_MAX_SIDE) {
    throw new PosterImageError(`The image is larger than ${POSTER_MAX_SIDE} pixels on a side. Add it again through the form.`);
  }
  return poster;
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer> | ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
