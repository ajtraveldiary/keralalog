/**
 * Reference lists for the entry form and its validation: categories (with
 * their extra-field definitions), departments, districts, agencies and the
 * inclusion rules.
 */
import { fieldDefinitionsSchema, type FieldDefinition } from "@/lib/fields";

export interface CategoryRef {
  id: number;
  slug: string;
  nameEn: string;
  nameMl: string | null;
  colorToken: string;
  icon: string;
  extraFields: FieldDefinition[];
}

export interface DepartmentRef {
  id: number;
  slug: string;
  nameEn: string;
  groupName: string;
}

export interface DistrictRef {
  id: number;
  slug: string;
  nameEn: string;
  nameMl: string;
}

export interface AgencyRef {
  id: number;
  nameEn: string;
  shortName: string | null;
  departmentId: number;
}

export interface InclusionRuleRef {
  key: string;
  titleEn: string;
  descriptionEn: string;
}

export interface ReferenceData {
  categories: CategoryRef[];
  departments: DepartmentRef[];
  districts: DistrictRef[];
  agencies: AgencyRef[];
  inclusionRules: InclusionRuleRef[];
}

/** Parses a category's stored field definitions; a broken definition fails loudly, not silently. */
export function parseExtraFields(slug: string, json: string): FieldDefinition[] {
  const parsed = fieldDefinitionsSchema.safeParse(JSON.parse(json));
  if (!parsed.success) {
    throw new Error(`Category "${slug}" has invalid extra_fields: ${parsed.error.message}`);
  }
  return parsed.data;
}

export async function loadReferenceData(db: D1Database): Promise<ReferenceData> {
  const [categories, departments, districts, agencies, rules] = await db.batch([
    db.prepare(
      `SELECT id, slug, name_en, name_ml, color_token, icon, extra_fields
       FROM categories WHERE active = 1 ORDER BY sort_order`,
    ),
    db.prepare(
      `SELECT d.id, d.slug, d.name_en, g.name_en AS group_name
       FROM departments d JOIN department_groups g ON g.id = d.group_id
       ORDER BY g.sort_order, d.sort_order`,
    ),
    db.prepare(`SELECT id, slug, name_en, name_ml FROM districts ORDER BY sort_order`),
    db.prepare(`SELECT id, name_en, short_name, department_id FROM agencies ORDER BY name_en`),
    db.prepare(`SELECT key, title_en, description_en FROM inclusion_rules ORDER BY sort_order`),
  ]);

  type Row = Record<string, unknown>;
  const rows = (result: D1Result) => result.results as Row[];

  return {
    categories: rows(categories).map((row) => ({
      id: row.id as number,
      slug: row.slug as string,
      nameEn: row.name_en as string,
      nameMl: (row.name_ml as string | null) ?? null,
      colorToken: row.color_token as string,
      icon: row.icon as string,
      extraFields: parseExtraFields(row.slug as string, row.extra_fields as string),
    })),
    departments: rows(departments).map((row) => ({
      id: row.id as number,
      slug: row.slug as string,
      nameEn: row.name_en as string,
      groupName: row.group_name as string,
    })),
    districts: rows(districts).map((row) => ({
      id: row.id as number,
      slug: row.slug as string,
      nameEn: row.name_en as string,
      nameMl: row.name_ml as string,
    })),
    agencies: rows(agencies).map((row) => ({
      id: row.id as number,
      nameEn: row.name_en as string,
      shortName: (row.short_name as string | null) ?? null,
      departmentId: row.department_id as number,
    })),
    inclusionRules: rows(rules).map((row) => ({
      key: row.key as string,
      titleEn: row.title_en as string,
      descriptionEn: row.description_en as string,
    })),
  };
}
