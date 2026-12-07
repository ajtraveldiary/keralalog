import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { loadReferenceData, type ReferenceData } from "./reference.server";
import { ARTICLE_TEXT, goodAnswer, HEALTH_DEPARTMENT, KOLLAM } from "./test-helpers";
import { appearsIn, checkExtraction, malayalamShare, normaliseForMatch, toEntryInput, withoutNames, type CheckContext } from "./validate-extraction.server";

let reference: ReferenceData;
let context: CheckContext;

beforeAll(async () => {
  reference = await loadReferenceData(env.DB);
  context = { articleText: ARTICLE_TEXT, reference, today: "2026-12-07", hasPoster: false, hasVideo: false };
});

const fields = (answer: Record<string, unknown>) => checkExtraction(answer, context).problems.map((problem) => problem.field);

describe("checkExtraction", () => {
  it("accepts an answer that passes every check", () => {
    const result = checkExtraction(goodAnswer(), context);
    expect(result.problems).toEqual([]);
    expect(result.outOfScope).toBe(false);
    expect(result.extraction?.headline_en).toContain("Karunagappally");
  });

  it("rejects a summary_ml that isn't in Malayalam script", () => {
    expect(fields(goodAnswer({ summary_ml: "A patient died at the taluk hospital after a long wait." }))).toContain("summary_ml");
    expect(fields(goodAnswer({ summary_ml: "Patient മരിച്ചു after waiting six hours at the hospital in Kollam" }))).toContain("summary_ml");
    expect(fields(goodAnswer({ summary_ml: "" }))).toContain("summary_ml");
  });

  it("rejects a name that doesn't appear in the article", () => {
    const answer = goodAnswer({
      people: [{ role: "patient", age: 62, gender: "M", named_in_source: true, is_minor: false, sexual_offence: false, name_as_printed: "Rajesh Kumar" }],
    });
    const result = checkExtraction(answer, context);
    expect(result.problems.map((problem) => problem.field)).toContain("people");
    // The problem never repeats the name.
    expect(JSON.stringify(result.problems)).not.toContain("Rajesh");
    expect(fields(goodAnswer({ officials_named: ["Collector Kollam"] }))).toContain("officials_named");
  });

  it("accepts a name printed with different punctuation or case", () => {
    expect(appearsIn("rajan k", normaliseForMatch(ARTICLE_TEXT))).toBe(true);
    expect(appearsIn("Raj", normaliseForMatch(ARTICLE_TEXT))).toBe(false);
  });

  it("matches a Malayalam name inside an inflected word", () => {
    expect(appearsIn("രാജീവ്", normaliseForMatch("രാജീവിന്റെ കുടുംബം പരാതി നൽകി"))).toBe(true);
  });

  it("rejects an unknown district, department or category", () => {
    expect(fields(goodAnswer({ districts: ["Trivandrum"] }))).toContain("districts");
    expect(fields(goodAnswer({ departments: ["Ministry of Health"] }))).toContain("departments");
    expect(fields(goodAnswer({ categories: ["Healthcare"], primary_category: "Healthcare" }))).toContain("categories");
    expect(fields(goodAnswer({ primary_category: "Education" }))).toContain("primary_category");
  });

  it("rejects dates that aren't real, are in the future or out of order", () => {
    expect(fields(goodAnswer({ incident_date: "2026-02-30" }))).toContain("incident_date");
    expect(fields(goodAnswer({ incident_date: "18/11/2026" }))).toContain("incident_date");
    expect(fields(goodAnswer({ reported_date: "2027-01-02" }))).toContain("reported_date");
    expect(fields(goodAnswer({ cause_date: "2026-11-20" }))).toContain("cause_date");
  });

  it("rejects negative and fractional counts", () => {
    expect(fields(goodAnswer({ harm: { ...(goodAnswer().harm as object), deaths: -1 } }))).toContain("harm.deaths");
    expect(fields(goodAnswer({ harm: { ...(goodAnswer().harm as object), injuries: 2.5 } }))).toContain("harm.injuries");
  });

  it("rejects a summary that names a minor or a sexual-offence victim", () => {
    const answer = goodAnswer({
      summary_en: "Rajan K., a 15-year-old student, died at the Taluk Hospital, Karunagappally after waiting six hours.",
      people: [{ role: "student", age: 15, gender: "M", named_in_source: true, is_minor: true, sexual_offence: false, name_as_printed: "Rajan K." }],
    });
    expect(fields(answer)).toContain("summary_en");
  });

  it("requires a minor's age to be marked", () => {
    const answer = goodAnswer({
      people: [{ role: "student", age: 15, gender: "M", named_in_source: false, is_minor: false, sexual_offence: false, name_as_printed: null }],
    });
    expect(fields(answer)).toContain("people");
  });

  it("puts a story the state isn't responsible for out of scope", () => {
    const result = checkExtraction(goodAnswer({ state_responsible: false, departments: [] }), context);
    expect(result.outOfScope).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it("refuses 'not responsible' alongside a failing state department", () => {
    const result = checkExtraction(goodAnswer({ state_responsible: false }), context);
    expect(result.outOfScope).toBe(false);
    expect(result.problems.map((problem) => problem.field)).toContain("state_responsible");
  });

  it("asks for a poster or video check when one was sent", () => {
    expect(checkExtraction(goodAnswer(), { ...context, hasPoster: true }).problems.map((problem) => problem.field)).toContain("media_checks");
  });

  it("reports an answer that doesn't match the schema", () => {
    const result = checkExtraction({ headline_en: "Only a headline" }, context);
    expect(result.extraction).toBeNull();
    expect(result.problems).toHaveLength(1);
  });
});

describe("malayalamShare", () => {
  it("measures the share of Malayalam letters", () => {
    expect(malayalamShare("കേരളം")).toBe(1);
    expect(malayalamShare("Kerala")).toBe(0);
  });
});

describe("withoutNames and toEntryInput", () => {
  it("removes every name before storage", () => {
    const stored = withoutNames(checkExtraction(goodAnswer(), context).extraction!);
    expect(JSON.stringify(stored)).not.toContain("Rajan");
    expect(stored.officials_named).toEqual([]);
    expect(stored.people[0]).toMatchObject({ role: "patient", age: 62, named_in_source: true, name_as_printed: null });
  });

  it("maps the answer onto the entry form", () => {
    const input = toEntryInput(checkExtraction(goodAnswer(), context).extraction!, reference);
    const health = reference.categories.find((category) => category.slug === "health")!;
    expect(input).toMatchObject({
      entryType: "incident",
      inclusionRule: "service_failed",
      incidentDate: "2026-11-18",
      reportedDate: "2026-11-19",
      districtIds: [KOLLAM],
      departmentIds: [HEALTH_DEPARTMENT],
      categoryIds: [health.id],
      primaryCategoryId: health.id,
      season: null,
      accuracy: "reported",
      stateResponsible: true,
    });
    expect(input.harm.deaths).toBe(1);
    expect(input.agencies).toHaveLength(1);
  });

  it("leaves out values that failed a check", () => {
    const extraction = checkExtraction(goodAnswer({ districts: ["Trivandrum", "Kollam"], incident_date: "2026-02-30" }), context).extraction!;
    const input = toEntryInput(extraction, reference);
    expect(input.districtIds).toEqual([KOLLAM]);
    expect(input.incidentDate).toBeNull();
  });
});
