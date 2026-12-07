import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { ENTRY_TYPES } from "./entry-vocabulary";
import { fieldDefinitionsSchema, isIsoDate, parseFieldValues, type FieldDefinition } from "./fields";
import { loadReferenceData } from "./server/reference.server";

const fields: FieldDefinition[] = [
  { key: "favour_type", label: "Favour type", type: "select", options: [{ value: "job_appointment", label: "Job" }, { value: "land", label: "Land" }] },
  { key: "amount", label: "Amount", type: "rupees" },
  { key: "order_date", label: "Order date", type: "date", showWhen: { field: "favour_type", equals: "job_appointment" } },
  { key: "source", label: "Source", type: "url" },
];

function read(values: Record<string, string>) {
  return (key: string) => values[key];
}

describe("parseFieldValues", () => {
  it("keeps valid values and drops empty ones", () => {
    const { values, errors } = parseFieldValues(fields, read({ favour_type: "land", amount: "1,50,000", source: "" }));
    expect(values).toEqual({ favour_type: "land", amount: 150000 });
    expect(errors).toEqual({});
  });

  it("drops a field hidden by showWhen", () => {
    const { values } = parseFieldValues(fields, read({ favour_type: "land", order_date: "2026-06-01" }));
    expect(values).not.toHaveProperty("order_date");
  });

  it("keeps a field shown by showWhen", () => {
    const { values } = parseFieldValues(fields, read({ favour_type: "job_appointment", order_date: "2026-06-01" }));
    expect(values.order_date).toBe("2026-06-01");
  });

  it("reports bad values per field", () => {
    const { errors } = parseFieldValues(
      fields,
      read({ favour_type: "bribe", amount: "-5", source: "javascript:alert(1)" }),
    );
    expect(Object.keys(errors).sort()).toEqual(["amount", "favour_type", "source"]);
  });
});

describe("isIsoDate", () => {
  it("rejects impossible dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("18/11/2026")).toBe(false);
  });
});

describe("field definitions", () => {
  it("every seeded category's extra fields are valid and names a Remix icon", async () => {
    // loadReferenceData throws if any category's extra_fields fail the schema.
    const { categories } = await loadReferenceData(env.DB);
    expect(categories).toHaveLength(19);
    for (const category of categories) {
      expect(category.icon, category.slug).toMatch(/^Ri[A-Z][A-Za-z0-9]*(Line|Fill)$/);
    }
  });

  it("every entry type's fields are valid", () => {
    for (const type of ENTRY_TYPES) {
      expect(fieldDefinitionsSchema.safeParse(type.fields).success, type.value).toBe(true);
    }
  });
});
