/** Builders shared by the server tests. Not imported by app code. */
import { HARM_NUMBER_FIELDS } from "@/lib/entry-vocabulary";
import type { NewEvidence } from "@/lib/server/entries.server";
import type { EntryInput } from "@/lib/server/entry-form.server";
import { createNameCipher, type NameCipher } from "@/lib/server/name-cipher.server";

// Seed ids from migrations/0003_seed.sql.
export const HEALTH_DEPARTMENT = 7;
export const POWER_DEPARTMENT = 25;
export const KOLLAM = 2;

export async function categoryId(db: D1Database, slug: string): Promise<number> {
  const row = await db.prepare(`SELECT id FROM categories WHERE slug = ?`).bind(slug).first<{ id: number }>();
  if (!row) throw new Error(`No category ${slug}`);
  return row.id;
}

/** A complete entry that is ready for review once it has an article. */
export function entryInput(overrides: Partial<EntryInput> = {}): EntryInput {
  return {
    entryType: "incident",
    inclusionRule: "service_failed",
    headlineEn: "Patient dies after treatment delay at taluk hospital",
    summaryEn: "A 62-year-old patient died after waiting hours for treatment.",
    summaryMl: null,
    backgroundNote: null,
    causeDate: null,
    incidentDate: "2026-11-18",
    reportedDate: "2026-11-19",
    statewide: false,
    place: "Karunagappally",
    institution: "Taluk Hospital, Karunagappally",
    harm: Object.fromEntries(HARM_NUMBER_FIELDS.map(({ key }) => [key, null])) as EntryInput["harm"],
    harmOther: null,
    serviceSuspended: null,
    serviceSuspendedSince: null,
    areasAffected: null,
    affectedGroups: ["patients"],
    season: null,
    govtResponse: null,
    outcome: "open",
    accuracy: "reported",
    accuracyNote: null,
    politicalAllegation: false,
    fiscalStress: false,
    stateResponsible: true,
    typeFields: {},
    categoryFields: {},
    categoryIds: [5],
    primaryCategoryId: 5,
    departmentIds: [HEALTH_DEPARTMENT],
    districtIds: [KOLLAM],
    agencies: [],
    ...overrides,
  };
}

let linkCounter = 0;

export function article(overrides: Partial<NewEvidence> = {}): NewEvidence {
  linkCounter += 1;
  return {
    type: "article",
    url: `https://news.example.com/kerala/story-${linkCounter}`,
    outlet: "Example News",
    title: null,
    publishedDate: null,
    description: null,
    ...overrides,
  };
}

export function youtube(overrides: Partial<NewEvidence> = {}): NewEvidence {
  linkCounter += 1;
  return {
    type: "youtube",
    url: `https://www.youtube.com/watch?v=video${linkCounter}`,
    outlet: "Example TV",
    title: null,
    publishedDate: null,
    description: null,
    ...overrides,
  };
}

/* ------------------------------------------------------------ image bytes */

function riff(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const bytes = new Uint8Array(12 + body);
  const view = new DataView(bytes.buffer);
  bytes.set([..."RIFF"].map((char) => char.charCodeAt(0)), 0);
  view.setUint32(4, 4 + body, true);
  bytes.set([..."WEBP"].map((char) => char.charCodeAt(0)), 8);
  let offset = 12;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** One RIFF chunk, padded to an even length. */
export function webpChunk(fourcc: string, data: number[]): Uint8Array {
  const padded = data.length % 2 === 0 ? data : [...data, 0];
  const chunk = new Uint8Array(8 + padded.length);
  chunk.set([...fourcc].map((char) => char.charCodeAt(0)), 0);
  new DataView(chunk.buffer).setUint32(4, data.length, true);
  chunk.set(padded, 8);
  return chunk;
}

/** A lossy VP8 frame header of the given size (enough for the Worker's checks). */
export function vp8Chunk(width: number, height: number, seed = 0): Uint8Array {
  return webpChunk("VP8 ", [seed & 0xff, 0, 0, 0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8]);
}

/** A minimal still WebP; `seed` makes otherwise identical images differ. */
export function webpBytes(width = 1080, height = 1350, extra: Uint8Array[] = [], seed = 0): Uint8Array<ArrayBuffer> {
  return riff([...extra, vp8Chunk(width, height, seed)]);
}

export function webpWithChunks(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return riff(chunks);
}

/** A minimal JPEG header: SOI, the given APP segments, SOF0 and SOS. */
export function jpegBytes(width = 1080, height = 1350, appSegments: number[][] = [[0xe0, ..."JFIF\0".split("").map((c) => c.charCodeAt(0))]]): Uint8Array<ArrayBuffer> {
  const parts: number[] = [0xff, 0xd8];
  for (const [marker, ...data] of appSegments) {
    const length = data.length + 2;
    parts.push(0xff, marker, length >> 8, length & 0xff, ...data);
  }
  parts.push(0xff, 0xc0, 0, 11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0);
  parts.push(0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9);
  return new Uint8Array(parts);
}

/* ------------------------------------------------------ Gemini extraction */

/** An article as a page would give it (names here are made up). */
export const ARTICLE_TEXT = [
  "Kollam: A 62-year-old patient, Rajan K., died at the Taluk Hospital, Karunagappally on November 18 after waiting six hours for treatment, his family said.",
  "The hospital had no duty doctor in the casualty ward that night. DMO Kollam has ordered an inquiry into the death.",
  "Health and Family Welfare department officials said a doctor had been posted to the hospital in October but had not joined. The family has demanded compensation from the Keralam government.",
].join("\n\n");

/** An answer that passes every check against ARTICLE_TEXT. */
export function goodAnswer(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    summary_en:
      "A 62-year-old patient died at Taluk Hospital, Karunagappally after waiting six hours for treatment. No duty doctor was in the casualty ward. The DMO has ordered an inquiry.",
    summary_ml:
      "കരുനാഗപ്പള്ളി താലൂക്ക് ആശുപത്രിയിൽ ആറ് മണിക്കൂർ ചികിത്സയ്ക്കായി കാത്തിരുന്ന 62 വയസ്സുള്ള രോഗി മരിച്ചു. അത്യാഹിത വിഭാഗത്തിൽ ഡോക്ടർ ഉണ്ടായിരുന്നില്ല. ഡിഎംഒ അന്വേഷണത്തിന് ഉത്തരവിട്ടു.",
    headline_en: "Patient dies after six-hour wait at Karunagappally taluk hospital",
    language: "en",
    entry_type: "incident",
    inclusion_rule: "service_failed",
    state_responsible: true,
    agencies: [{ name: "Directorate of Health Services", role_in_failure: "No duty doctor posted" }],
    cause: "No duty doctor",
    institution_type: "hospital",
    scheme: null,
    court_case: null,
    affected_groups: ["patients"],
    service: { posts_sanctioned: null, posts_filled: null, suspended: null, suspended_since: null, outage_hours: null, areas_affected: [] },
    political_allegation_only: false,
    season: "none",
    cause_date: null,
    incident_date: "2026-11-18",
    reported_date: "2026-11-19",
    districts: ["Kollam"],
    statewide: false,
    place: "Karunagappally",
    institution: "Taluk Hospital, Karunagappally",
    categories: ["Health"],
    primary_category: "Health",
    departments: ["Health and Family Welfare"],
    incident_type: "treatment delay",
    harm: {
      deaths: 1,
      injuries: null,
      people_affected: 1,
      rupees_lost: null,
      rupees_pending: null,
      months_delayed: null,
      area_hectares: null,
      animals: null,
      beneficiaries_affected: null,
      compensation_pending: null,
      other: null,
    },
    people: [{ role: "patient", age: 62, gender: "M", named_in_source: true, is_minor: false, sexual_offence: false, name_as_printed: "Rajan K.", name_english: "Rajan K" }],
    officials_named: ["DMO Kollam"],
    govt_response: "Inquiry ordered",
    govt_disputes: false,
    type_fields: [],
    category_fields: [],
    media_checks: [],
    fingerprint: "kollam|karunagappally|taluk-hospital|treatment-delay|2026-11-18|1-death",
    ...overrides,
  };
}

/** A generateContent response carrying `answer` as its JSON text. */
export function geminiResponse(answer: unknown, status = 200): Response {
  const body =
    status === 200
      ? { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }
      : { error: { message: "Simulated failure", status: "UNAVAILABLE" } };
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/* ------------------------------------------------------------------ names */

/** 32 bytes, base64, made from a seed: test keys only. */
export function testKey(seed: number): string {
  return btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, index) => (index * 7 + seed) & 0xff)));
}

/** A name cipher with fixed test keys. */
export function testCipher(): Promise<NameCipher> {
  return createNameCipher(testKey(1), testKey(2));
}

/** Every user table, as text: for "no plaintext names in the database" checks. */
export async function databaseDump(db: D1Database): Promise<string> {
  const { results: tables } = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'`)
    .all<{ name: string }>();
  const parts: string[] = [];
  for (const { name } of tables) {
    const { results } = await db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all();
    parts.push(`${name}: ${JSON.stringify(results)}`);
  }
  return parts.join("\n");
}
