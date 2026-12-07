import { describe, expect, it } from "vitest";

import { inspectPoster, POSTER_MAX_BYTES, PosterImageError, sha256Hex } from "./poster-image.server";
import { jpegBytes, vp8Chunk, webpBytes, webpChunk, webpWithChunks } from "./test-helpers";

describe("inspectPoster", () => {
  it("accepts a still WebP and reads its size", () => {
    expect(inspectPoster(webpBytes(1080, 1350))).toMatchObject({ format: "webp", width: 1080, height: 1350, extension: "webp" });
  });

  it("accepts a WebP with an extended header and colour profile, sized by the header", () => {
    const vp8x = webpChunk("VP8X", [0x20, 0, 0, 0, 0x37, 0x04, 0, 0x45, 0x05, 0]); // ICC flag, 1080 × 1350
    const bytes = webpWithChunks([vp8x, webpChunk("ICCP", [1, 2, 3, 4]), vp8Chunk(1080, 1350)]);
    expect(inspectPoster(bytes)).toMatchObject({ width: 1080, height: 1350 });
  });

  it("refuses a WebP that still carries EXIF or XMP metadata", () => {
    expect(() => inspectPoster(webpBytes(800, 800, [webpChunk("EXIF", [1, 2, 3, 4])]))).toThrow(/metadata/);
    expect(() => inspectPoster(webpBytes(800, 800, [webpChunk("XMP ", [1, 2])]))).toThrow(/metadata/);
    const flagged = webpChunk("VP8X", [0x08, 0, 0, 0, 0x1f, 0x03, 0, 0x1f, 0x03, 0]); // EXIF flag
    expect(() => inspectPoster(webpWithChunks([flagged, vp8Chunk(800, 800)]))).toThrow(/metadata/);
  });

  it("refuses animated WebP", () => {
    const animated = webpChunk("VP8X", [0x02, 0, 0, 0, 0x1f, 0x03, 0, 0x1f, 0x03, 0]);
    expect(() => inspectPoster(webpWithChunks([animated, vp8Chunk(800, 800)]))).toThrow(/Animated/);
  });

  it("refuses a WebP whose length doesn't match its header", () => {
    const bytes = webpBytes();
    expect(() => inspectPoster(bytes.subarray(0, bytes.length - 2))).toThrow(PosterImageError);
  });

  it("accepts a JPEG with only JFIF and colour segments", () => {
    expect(inspectPoster(jpegBytes(1200, 900))).toMatchObject({ format: "jpeg", width: 1200, height: 900, extension: "jpg" });
  });

  it("refuses a JPEG with EXIF (APP1), IPTC (APP13) or a comment", () => {
    const exif = [0xe1, ..."Exif\0\0".split("").map((char) => char.charCodeAt(0))];
    expect(() => inspectPoster(jpegBytes(800, 800, [exif]))).toThrow(/metadata/);
    expect(() => inspectPoster(jpegBytes(800, 800, [[0xed, 1, 2, 3]]))).toThrow(/metadata/);
    expect(() => inspectPoster(jpegBytes(800, 800, [[0xfe, 0x68, 0x69]]))).toThrow(/metadata/);
  });

  it("refuses other file types, oversized images and empty files", () => {
    expect(() => inspectPoster(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toThrow(PosterImageError);
    expect(() => inspectPoster(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toThrow(PosterImageError);
    expect(() => inspectPoster(webpBytes(5000, 800))).toThrow(/4096/);
    expect(() => inspectPoster(new Uint8Array(POSTER_MAX_BYTES + 1))).toThrow(/5 MB/);
    expect(() => inspectPoster(new Uint8Array())).toThrow(/empty/);
  });
});

describe("sha256Hex", () => {
  it("hashes bytes as lowercase hex", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
