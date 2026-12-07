/**
 * Text embeddings for ranking duplicate candidates: Workers AI
 * `@cf/baai/bge-m3` (multilingual, so Malayalam and English summaries land
 * close together), stored in D1 as little-endian float32 blobs, with cosine
 * similarity worked out in the Worker. The candidate set is small (same
 * district and category, ±7 days), so no vector index is needed.
 *
 * When Workers AI can't be reached, ranking falls back to word overlap.
 */

export const EMBEDDING_MODEL = "@cf/baai/bge-m3";

export interface Embedder {
  model: string;
  embed(texts: string[]): Promise<number[][]>;
}

export function workersAiEmbedder(ai: Ai): Embedder {
  return {
    model: EMBEDDING_MODEL,
    async embed(texts) {
      if (texts.length === 0) return [];
      const output = (await ai.run(EMBEDDING_MODEL, { text: texts })) as { data?: number[][] };
      const data = output.data;
      if (!Array.isArray(data) || data.length !== texts.length) throw new Error("Workers AI returned no embeddings.");
      return data;
    },
  };
}

/** "Keralam" and "Kerala" are the same state; news now uses both. */
export function sameStateSpelling(text: string): string {
  return text.replace(/\bkeralam\b/gi, "Kerala");
}

/** The text an entry is compared by: what happened, where and when. */
export function embeddingText(parts: (string | null | undefined)[]): string {
  return sameStateSpelling(
    parts
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" | "),
  ).slice(0, 2000);
}

export function encodeVector(vector: readonly number[]): ArrayBuffer {
  return Float32Array.from(vector).buffer;
}

/** D1 returns blobs as number arrays (bytes); tests may hand back buffers. */
export function decodeVector(blob: ArrayBuffer | ArrayBufferView | number[]): Float32Array {
  const bytes =
    blob instanceof ArrayBuffer
      ? new Uint8Array(blob)
      : ArrayBuffer.isView(blob)
        ? new Uint8Array(blob.buffer, blob.byteOffset, blob.byteLength)
        : Uint8Array.from(blob);
  const copy = bytes.slice();
  return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4));
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index++) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

function words(text: string): Set<string> {
  return new Set(
    sameStateSpelling(text)
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter((word) => word.length > 2),
  );
}

/** Word overlap (Jaccard), the fallback when embeddings aren't available. */
export function lexicalSimilarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}

export async function textHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
