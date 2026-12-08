/**
 * The Worker's checks on Gemini's answer (project plan, "How reliability is
 * reached"): real dates, districts, departments and categories from the
 * fixed lists, numeric harm figures, every name present in the article,
 * Malayalam script in summary_ml, no protected names in the summaries, and
 * the responsibility rule. Any problem sends the answer back for one retry,
 * then to the fallback model (extract-entry.server.ts).
 *
 * Also maps an accepted answer onto the entry form's fields.
 */
import { AFFECTED_GROUPS, entryTypeDefinition, HARM_NUMBER_FIELDS, type HarmNumberKey } from "@/lib/entry-vocabulary";
import { isIsoDate, parseFieldValues, type FieldValues } from "@/lib/fields";
import type { EntryInput } from "@/lib/server/entry-form.server";
import { extractionSchema, type Extraction } from "@/lib/server/extraction-schema.server";
import type { ReferenceData } from "@/lib/server/reference.server";

export interface Problem {
  field: string;
  message: string;
}

export interface CheckContext {
  articleText: string;
  reference: ReferenceData;
  /** ISO date; nothing can have happened after it. */
  today: string;
  hasPoster: boolean;
  hasVideo: boolean;
}

export interface CheckResult {
  extraction: Extraction | null;
  problems: Problem[];
  /** Gemini judged the state not responsible: the link is out of scope unless a reviewer decides otherwise. */
  outOfScope: boolean;
}

/* ------------------------------------------------------------------ text */

/** Lowercase, no punctuation or joiners, single spaces: for "is this name in the article". */
export function normaliseForMatch(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[​-‍﻿]/g, "")
    .replace(/[.,;:'"’‘“”()[\]{}\-–—/\\|!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function appearsIn(name: string, normalisedText: string): boolean {
  const needle = normaliseForMatch(name);
  if (needle.length === 0) return false;
  // Malayalam inflects names by suffix (രാജീവ് → രാജീവിന്റെ), dropping a final virama: match the stem.
  if (/[ഀ-ൿ]/.test(needle)) return normalisedText.includes(needle.replace(/്$/, ""));
  return ` ${normalisedText} `.includes(` ${needle} `);
}

/** Share of letters in Malayalam script (U+0D00–U+0D7F). */
export function malayalamShare(text: string): number {
  const letters = text.match(/\p{L}|\p{M}/gu) ?? [];
  if (letters.length === 0) return 0;
  const malayalam = letters.filter((letter) => /[ഀ-ൿ]/.test(letter)).length;
  return malayalam / letters.length;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/* ---------------------------------------------------------------- checks */

export function checkExtraction(raw: unknown, context: CheckContext): CheckResult {
  const parsed = extractionSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      extraction: null,
      problems: [{ field: issue?.path.join(".") || "answer", message: `The answer doesn't match the schema: ${issue?.message ?? "unreadable"}.` }],
      outOfScope: false,
    };
  }
  const value = parsed.data;
  const { reference, today } = context;
  const problems: Problem[] = [];
  const add = (field: string, message: string) => problems.push({ field, message });

  // Summaries and headline.
  if (!value.headline_en.trim()) add("headline_en", "headline_en is empty.");
  else if (wordCount(value.headline_en) > 25) add("headline_en", "headline_en is longer than 25 words.");
  if (!value.summary_en.trim()) add("summary_en", "summary_en is empty.");
  else if (wordCount(value.summary_en) > 90) add("summary_en", `summary_en has ${wordCount(value.summary_en)} words; keep it to about 60.`);
  else if (malayalamShare(value.summary_en) > 0.2) add("summary_en", "summary_en must be in English.");
  const mlShare = malayalamShare(value.summary_ml);
  if (!value.summary_ml.trim()) add("summary_ml", "summary_ml is empty.");
  else if (mlShare < 0.6) add("summary_ml", "summary_ml must be written in Malayalam script.");

  // Dates.
  const dates: [string, string | null][] = [
    ["cause_date", value.cause_date],
    ["incident_date", value.incident_date],
    ["reported_date", value.reported_date],
    ["service.suspended_since", value.service.suspended_since],
  ];
  for (const [field, date] of dates) {
    if (date === null || date === "") continue;
    if (!isIsoDate(date)) add(field, `${field} "${date}" isn't a real date in YYYY-MM-DD form.`);
    else if (date > today) add(field, `${field} ${date} is in the future.`);
  }
  const real = (date: string | null) => (date && isIsoDate(date) ? date : null);
  const cause = real(value.cause_date);
  const incident = real(value.incident_date);
  const reported = real(value.reported_date);
  if (cause && incident && cause > incident) add("cause_date", "cause_date is after incident_date.");
  if (incident && reported && incident > reported) add("incident_date", "incident_date is after reported_date.");

  // Fixed lists.
  const districtNames = new Set(reference.districts.map((district) => district.nameEn));
  for (const district of value.districts) {
    if (!districtNames.has(district)) add("districts", `"${district}" isn't one of Kerala's 14 districts as listed.`);
  }
  const departmentNames = new Set(reference.departments.map((department) => department.nameEn));
  for (const department of value.departments) {
    if (!departmentNames.has(department)) add("departments", `"${department}" isn't in the departments list.`);
  }
  const categoryNames = new Set(reference.categories.map((category) => category.nameEn));
  for (const category of value.categories) {
    if (!categoryNames.has(category)) add("categories", `"${category}" isn't in the categories list.`);
  }
  if (value.primary_category !== null && !value.categories.includes(value.primary_category)) {
    add("primary_category", "primary_category must be one of the chosen categories.");
  }
  if (value.inclusion_rule !== null && !reference.inclusionRules.some((rule) => rule.key === value.inclusion_rule)) {
    add("inclusion_rule", `"${value.inclusion_rule}" isn't one of the inclusion rules.`);
  }
  const groups = new Set(AFFECTED_GROUPS.map((group) => group.value));
  for (const group of value.affected_groups) {
    if (!groups.has(group)) add("affected_groups", `"${group}" isn't one of the affected groups.`);
  }

  // Figures.
  const counts: [string, number | null][] = [
    ["harm.deaths", value.harm.deaths],
    ["harm.injuries", value.harm.injuries],
    ["harm.people_affected", value.harm.people_affected],
    ["harm.animals", value.harm.animals],
    ["harm.beneficiaries_affected", value.harm.beneficiaries_affected],
    ["harm.rupees_lost", value.harm.rupees_lost],
    ["harm.rupees_pending", value.harm.rupees_pending],
    ["harm.compensation_pending", value.harm.compensation_pending],
    ["service.posts_sanctioned", value.service.posts_sanctioned],
    ["service.posts_filled", value.service.posts_filled],
  ];
  for (const [field, number] of counts) {
    if (number !== null && (!Number.isInteger(number) || number < 0)) add(field, `${field} must be a whole number of zero or more.`);
  }
  const amounts: [string, number | null][] = [
    ["harm.months_delayed", value.harm.months_delayed],
    ["harm.area_hectares", value.harm.area_hectares],
    ["service.outage_hours", value.service.outage_hours],
  ];
  for (const [field, number] of amounts) {
    if (number !== null && (!Number.isFinite(number) || number < 0)) add(field, `${field} must be zero or more.`);
  }

  // Names: each must be printed in the article, and none reaches the headline or summaries
  // (names are stored encrypted, in people only; minors and sexual-offence victims are never named).
  const article = normaliseForMatch(context.articleText);
  const summaries = normaliseForMatch(`${value.headline_en} ${value.summary_en} ${value.summary_ml}`);
  for (const person of value.people) {
    if (person.age !== null && person.age < 18 && !person.is_minor) add("people", `A ${person.role} aged ${person.age} must be marked is_minor.`);
    const name = person.name_as_printed?.trim();
    if (!name) continue;
    if (!appearsIn(name, article)) {
      add("people", `A name given for a ${person.role} doesn't appear in the article; give it exactly as printed, or null.`);
    } else if (appearsIn(name, summaries)) {
      const who = person.is_minor ? "a minor" : person.sexual_offence ? "a sexual-offence victim" : `the ${person.role}`;
      add("summary_en", `The headline or a summary names ${who}; names go only in people. Describe them by role, age and place.`);
    }
  }
  for (const official of value.officials_named) {
    if (official.trim() && !appearsIn(official, article)) add("officials_named", "An official's name doesn't appear in the article exactly as printed.");
  }

  // Responsibility.
  let outOfScope = false;
  if (!value.state_responsible) {
    if (value.departments.length > 0) {
      add("state_responsible", "state_responsible is false but state departments are listed as failing; if a state department failed, the state is responsible.");
    } else {
      outOfScope = true;
    }
  } else if (value.departments.length === 0) {
    add("departments", "state_responsible is true, so name at least one state department.");
  }

  // Poster and video checks.
  const checked = new Set(value.media_checks.map((check) => check.media));
  if (context.hasPoster && !checked.has("poster")) add("media_checks", "A poster was sent: add a media_checks item for it.");
  if (context.hasVideo && !checked.has("video")) add("media_checks", "A video was sent: add a media_checks item for it.");

  return { extraction: value, problems: dedupeProblems(problems), outOfScope };
}

function dedupeProblems(problems: Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter((problem) => {
    const key = `${problem.field}|${problem.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ------------------------------------------------------- stored, no names */

/**
 * The answer as stored: names removed (they are stored encrypted in
 * people_private, never in plain text), everything else kept for the review
 * screen and the quality log.
 */
export function withoutNames(extraction: Extraction): Extraction {
  return {
    ...extraction,
    people: extraction.people.map((person) => ({ ...person, name_as_printed: null, name_english: null })),
    officials_named: [],
  };
}

/* ------------------------------------------------------- entry form values */

const HARM_SOURCE: Record<HarmNumberKey, (value: Extraction) => number | null> = {
  deaths: (value) => value.harm.deaths,
  injuries: (value) => value.harm.injuries,
  people_affected: (value) => value.harm.people_affected,
  rupees_lost: (value) => value.harm.rupees_lost,
  rupees_pending: (value) => value.harm.rupees_pending,
  months_delayed: (value) => value.harm.months_delayed,
  area_hectares: (value) => value.harm.area_hectares,
  animals_lost: (value) => value.harm.animals,
  posts_sanctioned: (value) => value.service.posts_sanctioned,
  posts_filled: (value) => value.service.posts_filled,
  outage_hours: (value) => value.service.outage_hours,
  beneficiaries_affected: (value) => value.harm.beneficiaries_affected,
  compensation_pending: (value) => value.harm.compensation_pending,
};

function matchAgency(name: string, reference: ReferenceData) {
  const wanted = normaliseForMatch(name);
  return reference.agencies.find((agency) => {
    const full = normaliseForMatch(agency.nameEn);
    const short = agency.shortName ? normaliseForMatch(agency.shortName) : null;
    return wanted === full || wanted === short || (short !== null && wanted.split(" ").includes(short)) || wanted.includes(full);
  });
}

/** Agencies Gemini named that aren't in the agencies list (shown to the reviewer). */
export function unmatchedAgencies(extraction: Extraction, reference: ReferenceData): string[] {
  return extraction.agencies.filter((agency) => !matchAgency(agency.name, reference)).map((agency) => agency.name);
}

/**
 * Gemini's answer as entry form values. Values that failed a check (an
 * unknown district, a bad date, a negative figure) are left out, so the
 * reviewer fills them in rather than inheriting them.
 */
export function toEntryInput(extraction: Extraction, reference: ReferenceData): EntryInput {
  const realDate = (date: string | null) => (date && isIsoDate(date) ? date : null);
  const number = (value: number | null, whole: boolean) =>
    value !== null && Number.isFinite(value) && value >= 0 && (!whole || Number.isInteger(value)) ? value : null;

  const harm = {} as Record<HarmNumberKey, number | null>;
  for (const field of HARM_NUMBER_FIELDS) harm[field.key] = number(HARM_SOURCE[field.key](extraction), field.kind !== "decimal");

  const categories = reference.categories.filter((category) => extraction.categories.includes(category.nameEn));
  const categoryIds = categories.map((category) => category.id);
  const primary = categories.find((category) => category.nameEn === extraction.primary_category);

  const typeDefinition = entryTypeDefinition(extraction.entry_type);
  const typeValues = new Map(extraction.type_fields.map((field) => [field.key, field.value]));
  const typeFields = parseFieldValues(typeDefinition?.fields ?? [], (key) => typeValues.get(key)).values;

  const categoryFields: Record<string, FieldValues> = {};
  for (const category of categories) {
    const values = new Map(
      extraction.category_fields.filter((field) => field.category === category.slug).map((field) => [field.key, field.value]),
    );
    const parsed = parseFieldValues(category.extraFields, (key) => values.get(key)).values;
    if (Object.keys(parsed).length > 0) categoryFields[category.slug] = parsed;
  }

  const agencies = new Map<number, string | null>();
  for (const agency of extraction.agencies) {
    const match = matchAgency(agency.name, reference);
    if (match && !agencies.has(match.id)) agencies.set(match.id, agency.role_in_failure.trim().slice(0, 500) || null);
  }

  const groups = new Set(AFFECTED_GROUPS.map((group) => group.value));
  const disputes = extraction.govt_disputes;

  return {
    entryType: extraction.entry_type,
    inclusionRule: reference.inclusionRules.some((rule) => rule.key === extraction.inclusion_rule) ? extraction.inclusion_rule : null,
    headlineEn: extraction.headline_en.trim().slice(0, 300),
    summaryEn: extraction.summary_en.trim() || null,
    summaryMl: extraction.summary_ml.trim() || null,
    backgroundNote: null,
    causeDate: realDate(extraction.cause_date),
    incidentDate: realDate(extraction.incident_date),
    reportedDate: realDate(extraction.reported_date),
    statewide: extraction.statewide,
    place: extraction.place?.trim().slice(0, 300) || null,
    institution: extraction.institution?.trim().slice(0, 300) || null,
    harm,
    harmOther: extraction.harm.other?.trim() || null,
    serviceSuspended: extraction.service.suspended?.trim().slice(0, 500) || null,
    serviceSuspendedSince: realDate(extraction.service.suspended_since),
    areasAffected: extraction.service.areas_affected.join(", ").slice(0, 1000) || null,
    affectedGroups: extraction.affected_groups.filter((group) => groups.has(group)),
    season: extraction.season === "none" ? null : extraction.season,
    govtResponse: extraction.govt_response?.trim() || null,
    outcome: "open",
    accuracy: disputes ? "disputed" : "reported",
    accuracyNote: disputes ? `The government disputes the report${extraction.govt_response ? `: ${extraction.govt_response.trim()}` : "."}` : null,
    politicalAllegation: extraction.political_allegation_only,
    fiscalStress: false,
    stateResponsible: extraction.state_responsible,
    typeFields,
    categoryFields,
    categoryIds,
    primaryCategoryId: primary?.id ?? (categoryIds.length === 1 ? categoryIds[0] : null),
    departmentIds: reference.departments.filter((department) => extraction.departments.includes(department.nameEn)).map((department) => department.id),
    districtIds: reference.districts.filter((district) => extraction.districts.includes(district.nameEn)).map((district) => district.id),
    agencies: [...agencies].map(([agencyId, role]) => ({ agencyId, role })),
  };
}
