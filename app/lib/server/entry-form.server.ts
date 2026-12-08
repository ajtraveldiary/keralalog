/**
 * Reads the entry form's submitted values into an `EntryInput`, checking
 * formats, the fixed lists and every id against the reference data. Field
 * names in the form match the keys of the returned `errors`, so the form can
 * show each error beside its field.
 *
 * This checks that values are well formed. Whether an entry is complete
 * enough to go to review is `checkReadiness` in entries.server.ts.
 */
import {
  ACCURACY,
  AFFECTED_GROUPS,
  ENTRY_TYPE_VALUES,
  HARM_NUMBER_FIELDS,
  OUTCOMES,
  SEASONS,
  entryTypeDefinition,
  type EntryType,
  type HarmNumberKey,
} from "@/lib/entry-vocabulary";
import { agencyRoleName, categoryFieldName, typeFieldName } from "@/lib/entry-form-names";
import { isIsoDate, parseFieldValues, type FieldValues } from "@/lib/fields";
import type { ReferenceData } from "@/lib/server/reference.server";

export interface EntryInput {
  entryType: EntryType;
  inclusionRule: string | null;
  headlineEn: string;
  summaryEn: string | null;
  summaryMl: string | null;
  backgroundNote: string | null;
  causeDate: string | null;
  incidentDate: string | null;
  reportedDate: string | null;
  statewide: boolean;
  place: string | null;
  institution: string | null;
  harm: Record<HarmNumberKey, number | null>;
  harmOther: string | null;
  serviceSuspended: string | null;
  serviceSuspendedSince: string | null;
  areasAffected: string | null;
  affectedGroups: string[];
  season: string | null;
  govtResponse: string | null;
  outcome: string;
  accuracy: string;
  accuracyNote: string | null;
  politicalAllegation: boolean;
  /** Effect of the state's finances on people (late salaries, arrears, unpaid contractors). */
  fiscalStress: boolean;
  stateResponsible: boolean;
  typeFields: FieldValues;
  /** Keyed by category slug; only selected categories are kept. */
  categoryFields: Record<string, FieldValues>;
  categoryIds: number[];
  primaryCategoryId: number | null;
  departmentIds: number[];
  districtIds: number[];
  agencies: { agencyId: number; role: string | null }[];
}

export type FieldErrors = Record<string, string>;

const MAX_TEXT = 4000;

function text(form: FormData, name: string, max = MAX_TEXT): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function ids(form: FormData, name: string): number[] {
  const values = form
    .getAll(name)
    .map((value) => (typeof value === "string" ? Number(value) : Number.NaN))
    .filter((value) => Number.isInteger(value) && value > 0);
  return [...new Set(values)];
}

function checkbox(form: FormData, name: string): boolean {
  const value = form.get(name);
  return value === "on" || value === "true" || value === "1";
}

export function parseEntryForm(
  form: FormData,
  reference: ReferenceData,
): { input: EntryInput; errors: FieldErrors } {
  const errors: FieldErrors = {};

  const entryTypeRaw = text(form, "entry_type");
  const entryType = ENTRY_TYPE_VALUES.find((value) => value === entryTypeRaw) ?? "incident";
  if (!entryTypeRaw || entryType !== entryTypeRaw) errors.entry_type = "Choose an entry type.";

  const inclusionRule = text(form, "inclusion_rule");
  if (inclusionRule && !reference.inclusionRules.some((rule) => rule.key === inclusionRule)) {
    errors.inclusion_rule = "Choose one of the seven inclusion rules.";
  }

  const headlineEn = text(form, "headline_en", 300) ?? "";
  if (!headlineEn) errors.headline_en = "Enter a headline.";

  const dates: Record<string, string | null> = {};
  for (const name of ["cause_date", "incident_date", "reported_date", "service_suspended_since"]) {
    const value = text(form, name);
    if (value && !isIsoDate(value)) errors[name] = "Enter a real date.";
    dates[name] = value && isIsoDate(value) ? value : null;
  }
  if (dates.cause_date && dates.incident_date && dates.cause_date > dates.incident_date) {
    errors.cause_date = "The cause date can't be after the incident date.";
  }

  const harm = {} as Record<HarmNumberKey, number | null>;
  for (const field of HARM_NUMBER_FIELDS) {
    const raw = text(form, field.key);
    if (raw === null) {
      harm[field.key] = null;
      continue;
    }
    const number = Number(raw.replaceAll(",", ""));
    const whole = field.kind !== "decimal";
    if (!Number.isFinite(number) || number < 0 || (whole && !Number.isInteger(number))) {
      errors[field.key] = whole ? `${field.label} must be a whole number of zero or more.` : `${field.label} must be zero or more.`;
      harm[field.key] = null;
    } else {
      harm[field.key] = number;
    }
  }

  const affectedGroups = form
    .getAll("affected_groups")
    .filter((value): value is string => typeof value === "string")
    .filter((value) => AFFECTED_GROUPS.some((group) => group.value === value));

  const season = text(form, "season");
  if (season && !SEASONS.some((option) => option.value === season)) errors.season = "Choose a season.";

  const outcome = text(form, "outcome") ?? "open";
  if (!OUTCOMES.some((option) => option.value === outcome)) errors.outcome = "Choose an outcome.";

  const accuracy = text(form, "accuracy") ?? "reported";
  if (!ACCURACY.some((option) => option.value === accuracy)) errors.accuracy = "Choose an accuracy status.";

  const accuracyNote = text(form, "accuracy_note");
  if (accuracy !== "reported" && !accuracyNote) {
    errors.accuracy_note = "Say what was disputed, corrected or retracted, and by whom.";
  }

  // Entry-type fields.
  const typeDefinition = entryTypeDefinition(entryType);
  const typeResult = parseFieldValues(typeDefinition?.fields ?? [], (key) => text(form, typeFieldName(key)));
  for (const [key, message] of Object.entries(typeResult.errors)) errors[typeFieldName(key)] = message;

  // Categories, primary category and their extra fields.
  const knownCategories = new Map(reference.categories.map((category) => [category.id, category]));
  const categoryIds = ids(form, "categories").filter((id) => knownCategories.has(id));
  const primaryRaw = text(form, "primary_category");
  // A single category is the primary one without being picked.
  const primaryCategoryId = primaryRaw ? Number(primaryRaw) : categoryIds.length === 1 ? categoryIds[0] : null;
  if (primaryCategoryId !== null && !categoryIds.includes(primaryCategoryId)) {
    errors.primary_category = "The primary category must be one of the entry's categories.";
  }

  const categoryFields: Record<string, FieldValues> = {};
  for (const id of categoryIds) {
    const category = knownCategories.get(id)!;
    const result = parseFieldValues(category.extraFields, (key) => text(form, categoryFieldName(category.slug, key)));
    if (Object.keys(result.values).length > 0) categoryFields[category.slug] = result.values;
    for (const [key, message] of Object.entries(result.errors)) {
      errors[categoryFieldName(category.slug, key)] = message;
    }
  }

  const knownDepartments = new Set(reference.departments.map((department) => department.id));
  const departmentIds = ids(form, "departments").filter((id) => knownDepartments.has(id));

  const knownDistricts = new Set(reference.districts.map((district) => district.id));
  const districtIds = ids(form, "districts").filter((id) => knownDistricts.has(id));
  const statewide = checkbox(form, "statewide");

  const knownAgencies = new Set(reference.agencies.map((agency) => agency.id));
  const agencies = ids(form, "agencies")
    .filter((id) => knownAgencies.has(id))
    .map((agencyId) => ({ agencyId, role: text(form, agencyRoleName(agencyId), 500) }));

  return {
    input: {
      entryType,
      inclusionRule: inclusionRule && !errors.inclusion_rule ? inclusionRule : null,
      headlineEn,
      summaryEn: text(form, "summary_en"),
      summaryMl: text(form, "summary_ml"),
      backgroundNote: text(form, "background_note"),
      causeDate: dates.cause_date,
      incidentDate: dates.incident_date,
      reportedDate: dates.reported_date,
      statewide,
      place: text(form, "place", 300),
      institution: text(form, "institution", 300),
      harm,
      harmOther: text(form, "harm_other"),
      serviceSuspended: text(form, "service_suspended", 500),
      serviceSuspendedSince: dates.service_suspended_since,
      areasAffected: text(form, "areas_affected", 1000),
      affectedGroups,
      season: season && !errors.season && season !== "none" ? season : null,
      govtResponse: text(form, "govt_response"),
      outcome: errors.outcome ? "open" : outcome,
      accuracy: errors.accuracy ? "reported" : accuracy,
      accuracyNote,
      politicalAllegation: checkbox(form, "political_allegation"),
      fiscalStress: checkbox(form, "fiscal_stress"),
      stateResponsible: checkbox(form, "state_responsible"),
      typeFields: typeResult.values,
      categoryFields,
      categoryIds,
      primaryCategoryId: errors.primary_category ? null : primaryCategoryId,
      departmentIds,
      districtIds,
      agencies,
    },
    errors,
  };
}
