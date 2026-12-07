/**
 * The Gemini API (generateContent, structured JSON output). The key is the
 * Worker secret GEMINI_API_KEY and never leaves the Worker; model IDs are
 * vars, so a newer model can be swapped in without code changes.
 *
 * Gemini 3.6 and newer ignore temperature (Google's docs say to stop sending
 * it), so steadiness comes from the JSON schema, a low thinking level and the
 * Worker's checks (validate-extraction.server.ts) instead.
 */

import { DEV_GEMINI_MODEL, devGemini } from "@/lib/server/gemini-dev.server";

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export interface GeminiRequest {
  model: string;
  system: string;
  parts: GeminiPart[];
  /** JSON Schema for the answer (from zod's toJSONSchema). */
  schema: Record<string, unknown>;
}

export interface GeminiAnswer {
  model: string;
  /** The JSON text of the answer. */
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface GeminiClient {
  generateJson(request: GeminiRequest): Promise<GeminiAnswer>;
}

/**
 * `retryable` failures (rate limits, overload, timeouts, an empty or cut-off
 * answer) are worth another attempt or the fallback model; the others (a bad
 * key, a refused request) are not.
 */
export class GeminiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const TIMEOUT_MS = 30_000;
const MODEL_ID = /^[a-z0-9][a-z0-9.-]{1,63}$/;

interface GenerateContentResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { message?: string; status?: string };
}

/** JSON Schema keywords Gemini doesn't take; zod adds some of them. */
export function geminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _schema, ...rest } = schema;
  return rest;
}

export function liveGemini({ apiKey, fetcher = fetch }: { apiKey: string; fetcher?: typeof fetch }): GeminiClient {
  return {
    async generateJson({ model, system, parts, schema }) {
      if (!MODEL_ID.test(model)) throw new GeminiError(`"${model}" isn't a Gemini model ID.`, false);

      let response: Response;
      try {
        response = await fetcher(`${API_BASE}/models/${model}:generateContent`, {
          method: "POST",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: geminiSchema(schema),
              thinkingConfig: { thinkingLevel: "low" },
            },
          }),
        });
      } catch (error) {
        const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        throw new GeminiError(timedOut ? "Gemini took too long to answer." : "Gemini couldn't be reached.", true);
      }

      let body: GenerateContentResponse;
      try {
        body = (await response.json()) as GenerateContentResponse;
      } catch {
        throw new GeminiError(`Gemini sent an unreadable answer (status ${response.status}).`, response.status >= 500, response.status);
      }

      if (!response.ok) {
        // The error message names the problem (never the key); it is safe to show to an admin.
        const detail = body.error?.message?.slice(0, 300) ?? `status ${response.status}`;
        const retryable = response.status === 429 || response.status >= 500;
        throw new GeminiError(`Gemini refused the request: ${detail}`, retryable, response.status);
      }

      if (body.promptFeedback?.blockReason) {
        throw new GeminiError(`Gemini blocked the request (${body.promptFeedback.blockReason}).`, false);
      }
      const candidate = body.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .filter((part) => !part.thought && typeof part.text === "string")
        .map((part) => part.text)
        .join("");
      if (candidate?.finishReason && candidate.finishReason !== "STOP") {
        throw new GeminiError(`Gemini stopped early (${candidate.finishReason}).`, candidate.finishReason === "MAX_TOKENS" || candidate.finishReason === "OTHER");
      }
      if (!text) throw new GeminiError("Gemini sent an empty answer.", true);

      return {
        model,
        text,
        inputTokens: body.usageMetadata?.promptTokenCount ?? null,
        outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
      };
    },
  };
}

export interface GeminiSettings {
  client: GeminiClient;
  model: string;
  fallbackModel: string;
  /** True for the local stand-in used in `npm run dev` without a key. */
  standIn: boolean;
}

/**
 * The Gemini client and models from the Worker's settings. Without
 * GEMINI_API_KEY: the local stand-in in `npm run dev`, nothing in production.
 */
export function geminiFromEnv(env: Env, isDev: boolean): GeminiSettings | null {
  const apiKey = (env as Env & { GEMINI_API_KEY?: string }).GEMINI_API_KEY;
  if (apiKey) {
    return {
      client: liveGemini({ apiKey }),
      model: env.GEMINI_MODEL,
      fallbackModel: env.GEMINI_FALLBACK_MODEL || env.GEMINI_MODEL,
      standIn: false,
    };
  }
  if (!isDev) return null;
  return { client: devGemini(), model: DEV_GEMINI_MODEL, fallbackModel: DEV_GEMINI_MODEL, standIn: true };
}

/** Base64 for inline image parts. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}
