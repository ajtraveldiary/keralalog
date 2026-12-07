/**
 * Field definitions for the extra fields an entry type or a category adds to
 * the entry form. Categories store theirs as JSON in `categories.extra_fields`
 * (so a new category needs no code); entry types keep theirs in
 * `entry-types.ts`. The form renders them and the Worker validates the values
 * against the same definitions.
 */
import { z } from "zod";

export const FIELD_TYPES = ["text", "textarea", "number", "rupees", "date", "select", "url"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

const fieldKey = z.string().regex(/^[a-z][a-z0-9_]*$/, "Field keys are snake_case");

export const fieldDefinitionSchema = z
  .object({
    key: fieldKey,
    label: z.string().min(1),
    type: z.enum(FIELD_TYPES),
    hint: z.string().optional(),
    options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).optional(),
    /** Show the field only while another field of the same group has this value. */
    showWhen: z.object({ field: fieldKey, equals: z.string() }).optional(),
  })
  .refine((field) => field.type !== "select" || (field.options?.length ?? 0) > 0, {
    message: "A select field needs options",
  });

export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>;

export const fieldDefinitionsSchema = z.array(fieldDefinitionSchema);

/** A group's stored values: strings for text, dates and selects; numbers for amounts. */
export type FieldValues = Record<string, string | number>;

/** Whether a field is shown, given the other values in its group. */
export function isFieldVisible(field: FieldDefinition, values: Record<string, unknown>): boolean {
  if (!field.showWhen) return true;
  return values[field.showWhen.field] === field.showWhen.equals;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in ISO form ("2026-02-30" is not). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Validates one group of submitted values against its definitions. Empty
 * values are dropped (every extra field is optional), hidden fields are
 * dropped, and unknown keys are ignored, so stale or forged keys never reach
 * the database.
 */
export function parseFieldValues(
  fields: FieldDefinition[],
  read: (key: string) => string | null | undefined,
): { values: FieldValues; errors: Record<string, string> } {
  const raw: Record<string, string> = {};
  for (const field of fields) {
    const value = read(field.key)?.trim();
    if (value) raw[field.key] = value;
  }

  const values: FieldValues = {};
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const value = raw[field.key];
    if (value === undefined || !isFieldVisible(field, raw)) continue;

    switch (field.type) {
      case "number":
      case "rupees": {
        const number = Number(value.replaceAll(",", ""));
        if (!Number.isFinite(number) || number < 0) {
          errors[field.key] = `${field.label} must be a number of zero or more.`;
        } else {
          values[field.key] = field.type === "rupees" ? Math.round(number) : number;
        }
        break;
      }
      case "date":
        if (isIsoDate(value)) values[field.key] = value;
        else errors[field.key] = `${field.label} must be a real date.`;
        break;
      case "url":
        if (isHttpUrl(value)) values[field.key] = value;
        else errors[field.key] = `${field.label} must be a web address starting with https://.`;
        break;
      case "select":
        if (field.options?.some((option) => option.value === value)) values[field.key] = value;
        else errors[field.key] = `Choose one of the listed options for ${field.label}.`;
        break;
      default:
        values[field.key] = value.slice(0, 4000);
    }
  }

  return { values, errors };
}
