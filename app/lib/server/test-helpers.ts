/** Builders shared by the server tests. Not imported by app code. */
import { HARM_NUMBER_FIELDS } from "@/lib/entry-vocabulary";
import type { NewEvidence } from "@/lib/server/entries.server";
import type { EntryInput } from "@/lib/server/entry-form.server";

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
