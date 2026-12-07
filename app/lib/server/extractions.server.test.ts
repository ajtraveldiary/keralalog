import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import type { Embedder } from "./embeddings.server";
import { createEntry, getEntry } from "./entries.server";
import {
  discardExtraction,
  entryCorrections,
  getExtraction,
  mergeExtraction,
  readLink,
  ReadLinkError,
  runExtraction,
  saveExtraction,
  todayInKerala,
  type ReadLinkDeps,
} from "./extractions.server";
import { GeminiError, liveGemini, type GeminiClient, type GeminiSettings } from "./gemini.server";
import { loadReferenceData, type ReferenceData } from "./reference.server";
import { article, ARTICLE_TEXT, entryInput, geminiResponse, goodAnswer } from "./test-helpers";
import { toEntryInput } from "./validate-extraction.server";

let reference: ReferenceData;
beforeAll(async () => {
  reference = await loadReferenceData(env.DB);
});

const TODAY = "2026-12-07";
const BAD_ML = { summary_ml: "Not Malayalam at all, just English." };

/** A Gemini client answering from a list, recording each request body. */
function scriptedGemini(answers: (Record<string, unknown> | number)[]) {
  const requests: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
    const next = answers.shift() ?? goodAnswer();
    return typeof next === "number" ? geminiResponse(null, next) : geminiResponse(next);
  }) as typeof fetch;
  const settings: GeminiSettings = {
    client: liveGemini({ apiKey: "test-key", fetcher }),
    model: "gemini-3.8-flash",
    fallbackModel: "gemini-4-carbon",
    standIn: false,
  };
  return { settings, requests };
}

const source = { url: "https://news.example.com/story", outlet: "Example News", title: "Patient dies", publishedDate: "2026-11-19", text: ARTICLE_TEXT, video: null, poster: null };

describe("runExtraction", () => {
  it("keeps a first answer that passes, with one call", async () => {
    const { settings, requests } = scriptedGemini([goodAnswer()]);
    const run = await runExtraction(settings, reference, TODAY, source);
    expect(run.model).toBe("gemini-3.8-flash");
    expect(run.attempts).toHaveLength(1);
    expect(run.best?.problems).toEqual([]);

    const [request] = requests;
    expect(request.url).toContain("/models/gemini-3.8-flash:generateContent");
    expect(request.headers.get("x-goog-api-key")).toBe("test-key");
    const config = request.body.generationConfig as Record<string, unknown>;
    expect(config.responseMimeType).toBe("application/json");
    expect(config.responseJsonSchema).toBeTypeOf("object");
    expect(config).not.toHaveProperty("temperature");
    // The article goes in the user turn, never in the system instruction.
    expect(JSON.stringify(request.body.systemInstruction)).not.toContain("Rajan");
  });

  it("retries once with the problems, then escalates to the fallback model", async () => {
    const { settings, requests } = scriptedGemini([goodAnswer(BAD_ML), goodAnswer(BAD_ML), goodAnswer()]);
    const run = await runExtraction(settings, reference, TODAY, source);
    expect(requests.map((request) => request.url.match(/models\/([^:]+)/)?.[1])).toEqual([
      "gemini-3.8-flash",
      "gemini-3.8-flash",
      "gemini-4-carbon",
    ]);
    expect(JSON.stringify(requests[1].body.contents)).toContain("summary_ml");
    expect(run.model).toBe("gemini-4-carbon");
    expect(run.best?.problems).toEqual([]);
    expect(run.attempts.map((attempt) => attempt.problems.length > 0)).toEqual([true, true, false]);
  });

  it("keeps the answer with the fewest problems when every attempt fails a check", async () => {
    const { settings } = scriptedGemini([goodAnswer({ ...BAD_ML, districts: ["Trivandrum"] }), goodAnswer(BAD_ML), goodAnswer({ ...BAD_ML, districts: ["Nowhere"] })]);
    const run = await runExtraction(settings, reference, TODAY, source);
    expect(run.best?.problems).toHaveLength(1);
    expect(run.model).toBe("gemini-3.8-flash");
  });

  it("moves on after an overloaded model, and stops at a refused key", async () => {
    const overloaded = scriptedGemini([503, 503, goodAnswer()]);
    const run = await runExtraction(overloaded.settings, reference, TODAY, source);
    expect(run.model).toBe("gemini-4-carbon");
    expect(run.attempts[0].error).toContain("Simulated failure");

    const refused = scriptedGemini([403]);
    const failed = await runExtraction(refused.settings, reference, TODAY, source);
    expect(failed.best).toBeNull();
    expect(failed.attempts).toHaveLength(1);
    expect(failed.failure).toContain("refused");
  });

  it("refuses a model id that isn't one", async () => {
    const client = liveGemini({ apiKey: "k", fetcher: (async () => geminiResponse(goodAnswer())) as typeof fetch });
    await expect(client.generateJson({ model: "../evil", system: "", parts: [], schema: {} })).rejects.toBeInstanceOf(GeminiError);
  });
});

/* ------------------------------------------------------------ read a link */

let storyCounter = 0;

function articleHtml(title: string, text = ARTICLE_TEXT) {
  return `<!doctype html><html lang="en"><head><title>${title}</title>
    <meta property="og:title" content="${title}"><meta property="og:site_name" content="Example News">
    <meta property="article:published_time" content="2026-11-19T08:30:00+05:30"></head>
    <body><nav><p>Home | Kerala | Sports and more menu items</p></nav><article>${text
      .split("\n\n")
      .map((paragraph) => `<p>${paragraph}</p>`)
      .join("")}</article><footer><p>Copyright notice for the site</p></footer></body></html>`;
}

function pageFetcher(html: string) {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("youtube.com/oembed")) {
      return Response.json({ title: "Patient dies at taluk hospital", author_name: "Example TV", thumbnail_url: "https://i.ytimg.com/vi/x/hq.jpg" });
    }
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }) as typeof fetch;
}

const fakeEmbedder: Embedder = {
  model: "test-embedder",
  async embed(texts) {
    // Vectors from word counts over a tiny vocabulary: enough to rank by overlap.
    const vocabulary = ["patient", "hospital", "karunagappally", "doctor", "power", "school", "kollam", "treatment"];
    return texts.map((text) => vocabulary.map((word) => text.toLowerCase().split(word).length - 1 + 0.01));
  },
};

function deps(gemini: GeminiClient | GeminiSettings | null, html = articleHtml("Patient dies after six-hour wait")): ReadLinkDeps {
  const settings =
    gemini && "generateJson" in gemini ? { client: gemini, model: "gemini-3.8-flash", fallbackModel: "gemini-4-carbon", standIn: false } : gemini;
  return { db: env.DB, files: env.FILES, gemini: settings, embedder: fakeEmbedder, reference, today: TODAY, fetcher: pageFetcher(html) };
}

function link() {
  storyCounter += 1;
  return `https://news.example.com/kerala/read-${storyCounter}?utm_source=whatsapp`;
}

describe("readLink", () => {
  it("reads a page, stores the answer without names, and offers no duplicates for a new story", async () => {
    const { settings } = scriptedGemini([goodAnswer({ incident_date: "2026-06-02", reported_date: "2026-06-03" })]);
    const id = await readLink(deps(settings), { url: link(), sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "admin@example.com");
    const record = await getExtraction(env.DB, id);

    expect(record).toMatchObject({ status: "open", outlet: "Example News", publishedDate: "2026-11-19", textSource: "fetched", model: "gemini-3.8-flash" });
    expect(record.result?.headline_en).toContain("Karunagappally");
    const row = await env.DB.prepare(`SELECT result, attempts FROM extractions WHERE id = ?`).bind(id).first<{ result: string; attempts: string }>();
    expect(row?.result).not.toContain("Rajan");
    expect(row?.result).not.toContain("DMO Kollam");
    expect(record.duplicates).toEqual([]);
  });

  it("refuses a link that is already stored or already waiting for review", async () => {
    const url = link();
    const stored = await createEntry(env.DB, entryInput(), [article({ url: url.replace("?utm_source=whatsapp", "") })], "admin@example.com");
    const { settings } = scriptedGemini([]);
    const error = await readLink(deps(settings), { url, sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "admin@example.com").catch((failure) => failure);
    expect(error).toBeInstanceOf(ReadLinkError);
    expect(error.existing.incidentId).toBe(stored);

    const second = link();
    const first = scriptedGemini([goodAnswer({ incident_date: "2026-07-01", reported_date: "2026-07-02" })]);
    const id = await readLink(deps(first.settings), { url: second, sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "admin@example.com");
    const again = await readLink(deps(first.settings), { url: second, sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "admin@example.com").catch((failure) => failure);
    expect(again.existing.extractionId).toBe(id);
  });

  it("asks for pasted text when the page can't be read, and uses it when given", async () => {
    const blocked = (async () => new Response("Forbidden", { status: 403 })) as typeof fetch;
    const { settings } = scriptedGemini([goodAnswer({ incident_date: "2026-08-01", reported_date: "2026-08-02" })]);
    const base = { ...deps(settings), fetcher: blocked };
    const url = link();
    const error = await readLink(base, { url, sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "a").catch((failure) => failure);
    expect(error).toBeInstanceOf(ReadLinkError);
    expect(error.field).toBe("article_text");

    const id = await readLink(base, { url, sourceType: "article", pastedText: ARTICLE_TEXT, youtubeUrl: null, poster: null }, "a");
    expect((await getExtraction(env.DB, id)).textSource).toBe("pasted");
  });

  it("says so when Gemini isn't set up", async () => {
    await expect(readLink(deps(null), { url: link(), sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "a")).rejects.toThrow(
      /GEMINI_API_KEY/,
    );
  });

  it("offers a repeat of a known story as a merge, with Gemini's verdict", async () => {
    const known = await createEntry(
      env.DB,
      entryInput({ headlineEn: "Patient dies after treatment delay at Karunagappally taluk hospital", incidentDate: "2026-11-18" }),
      [article()],
      "admin@example.com",
    );
    const elsewhere = await createEntry(
      env.DB,
      entryInput({ headlineEn: "School roof collapses on reopening day", summaryEn: "A school roof fell in Kollam.", incidentDate: "2026-11-20" }),
      [article()],
      "admin@example.com",
    );
    const { settings, requests } = scriptedGemini([
      goodAnswer(),
      { judgments: [{ candidate_id: known, verdict: "same_incident", reason: "Same patient, hospital and date." }] },
    ]);
    const id = await readLink(deps(settings), { url: link(), sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "a");
    const record = await getExtraction(env.DB, id);

    expect(record.duplicates[0]).toMatchObject({ incidentId: known, verdict: "same_incident", method: "embedding" });
    expect(record.duplicates.map((candidate) => candidate.incidentId)).toContain(elsewhere);
    // The judgment call names candidates, never the article's people.
    expect(JSON.stringify(requests[1].body)).not.toContain("Rajan");

    // Stored vectors are reused next time.
    const vectors = await env.DB.prepare(`SELECT count(*) AS n FROM embeddings WHERE incident_id IN (?, ?)`).bind(known, elsewhere).first<{ n: number }>();
    expect(vectors?.n).toBe(2);

    // Adding it to the known entry, as a follow-up.
    await mergeExtraction(env.DB, record, known, "update", TODAY, "reviewer@example.com");
    const entry = await getEntry(env.DB, known);
    expect(entry.evidence.map((item) => item.type)).toEqual(["article", "article"]);
    const update = await env.DB.prepare(`SELECT kind, update_date, source_url FROM updates WHERE incident_id = ?`).bind(known).first();
    expect(update).toMatchObject({ kind: "follow_up", update_date: "2026-11-18", source_url: record.sourceUrl });
    expect((await getExtraction(env.DB, id)).status).toBe("merged");
    await expect(mergeExtraction(env.DB, await getExtraction(env.DB, id), known, "evidence", TODAY, "r")).rejects.toThrow(/already/);
  });

  it("leaves retracted entries and other weeks out of the candidates", async () => {
    await createEntry(env.DB, entryInput({ incidentDate: "2026-09-01", accuracy: "retracted", accuracyNote: "Outlet retracted it." }), [article()], "a");
    await createEntry(env.DB, entryInput({ incidentDate: "2026-09-20" }), [article()], "a");
    const { settings } = scriptedGemini([goodAnswer({ incident_date: "2026-09-02", reported_date: "2026-09-03" }), { judgments: [] }]);
    const id = await readLink(deps(settings), { url: link(), sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "a");
    expect((await getExtraction(env.DB, id)).duplicates).toEqual([]);
  });
});

describe("saving and discarding a review", () => {
  it("saves a new draft with its sources and logs the reviewer's corrections", async () => {
    const { settings } = scriptedGemini([
      goodAnswer({ incident_date: "2026-10-05", reported_date: "2026-10-06", media_checks: [{ media: "video", matches_article: false, reason: "Different hospital." }] }),
    ]);
    const id = await readLink(
      deps(settings),
      { url: link(), sourceType: "article", pastedText: null, youtubeUrl: "https://youtu.be/abcdefghijk", poster: null },
      "a",
    );
    const record = await getExtraction(env.DB, id);
    expect(record.youtube).toMatchObject({ title: "Patient dies at taluk hospital", channel: "Example TV" });

    const modelValues = toEntryInput(record.result!, reference);
    const reviewed = { ...modelValues, headlineEn: "Patient dies after six-hour wait at taluk hospital", harm: { ...modelValues.harm, injuries: 2 } };
    const incidentId = await saveExtraction(env.DB, record, reviewed, reference, "reviewer@example.com");

    const entry = await getEntry(env.DB, incidentId);
    expect(entry.status).toBe("draft");
    expect(entry.evidence.map((item) => item.type)).toEqual(["article", "youtube"]);
    const { results } = await env.DB.prepare(`SELECT field, model, actor FROM review_corrections WHERE extraction_id = ? ORDER BY field`).bind(id).all();
    expect(results).toEqual([
      { field: "harm.injuries", model: "gemini-3.8-flash", actor: "reviewer@example.com" },
      { field: "headlineEn", model: "gemini-3.8-flash", actor: "reviewer@example.com" },
    ]);
    expect((await getExtraction(env.DB, id)).status).toBe("saved");
  });

  it("discards a review", async () => {
    const { settings } = scriptedGemini([goodAnswer({ incident_date: "2026-10-15", reported_date: "2026-10-16" })]);
    const id = await readLink(deps(settings), { url: link(), sourceType: "article", pastedText: null, youtubeUrl: null, poster: null }, "a");
    await discardExtraction(env.DB, env.FILES, await getExtraction(env.DB, id), "a");
    expect((await getExtraction(env.DB, id)).status).toBe("discarded");
  });
});

describe("entryCorrections", () => {
  it("ignores order and empty values", () => {
    const base = entryInput({ districtIds: [1, 2], typeFields: {} });
    expect(entryCorrections(base, { ...base, districtIds: [2, 1] })).toEqual([]);
    expect(entryCorrections(base, { ...base, place: "Kollam town" }).map((correction) => correction.field)).toEqual(["place"]);
  });
});

describe("todayInKerala", () => {
  it("uses Indian time", () => {
    expect(todayInKerala(Date.parse("2026-12-06T19:00:00Z"))).toBe("2026-12-07");
    expect(todayInKerala(Date.parse("2026-12-06T18:00:00Z"))).toBe("2026-12-06");
  });
});
