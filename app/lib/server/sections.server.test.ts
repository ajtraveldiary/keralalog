/**
 * The category section views and the fiscal-stress list (build plan step 6).
 * Each test uses its own category, so the counts below are exact within this file.
 */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { CORRUPTION_SLUG, FAVOURITISM_SLUG, WASTEFUL_SPENDING_SLUG } from "@/lib/entry-vocabulary";
import type { FieldValues } from "@/lib/fields";

import { changeStatus, createEntry } from "./entries.server";
import type { EntryInput } from "./entry-form.server";
import { categorySection, fiscalStressEntries, listPublicEntries } from "./public-queries.server";
import { article, categoryId, entryInput } from "./test-helpers";
import { addUpdate } from "./updates.server";

const db = env.DB;
const ADMIN = "admin@example.com";

async function publicEntry(overrides: Partial<EntryInput>, archived = true): Promise<number> {
  const id = await createEntry(db, entryInput(overrides), [article()], ADMIN);
  await changeStatus(db, id, "submit", ADMIN);
  await changeStatus(db, id, "approve", ADMIN);
  if (archived) {
    await db.prepare(`UPDATE evidence SET archive_status = 'archived', archive_url = 'https://web.archive.org/web/2026/x' WHERE incident_id = ?`).bind(id).run();
  }
  return id;
}

async function inCategory(slug: string, fields: FieldValues, overrides: Partial<EntryInput> = {}, archived = true) {
  const id = await categoryId(db, slug);
  return publicEntry({ categoryIds: [id], primaryCategoryId: id, categoryFields: { [slug]: fields }, ...overrides }, archived);
}

describe("category sections", () => {
  it("counts corruption cases at their current stage, leaving out retracted and unverified ones", async () => {
    await inCategory(CORRUPTION_SLUG, { case_stage: "allegation", rupees_involved: 50_000_000 });
    const moved = await inCategory(CORRUPTION_SLUG, { case_stage: "allegation" });
    await addUpdate(
      db,
      moved,
      {
        date: "2026-12-01",
        kind: "case_stage",
        caseStage: "fir",
        summaryEn: "Vigilance registered an FIR.",
        summaryMl: null,
        sourceUrl: "https://news.example.com/kerala/fir-registered",
        sourceType: "article",
        outlet: null,
      },
      ADMIN,
    );
    await inCategory(CORRUPTION_SLUG, { case_stage: "acquitted", rupees_involved: 10_000_000 });
    await inCategory(CORRUPTION_SLUG, { case_stage: "fir", rupees_involved: 900_000_000 }, { accuracy: "retracted" });
    await inCategory(CORRUPTION_SLUG, { case_stage: "fir" }, {}, false);

    const section = await categorySection(db, CORRUPTION_SLUG);
    expect(section).toMatchObject({ kind: "corruption", cases: 3, rupeesInvolved: 60_000_000, amountsReported: 2 });
    if (section?.kind !== "corruption") throw new Error("wrong section");
    expect(section.byStep.map((bar) => bar.value)).toEqual([1, 0, 1, 0, 1]);
  });

  it("tells alleged favours from confirmed ones, by type and by link", async () => {
    await inCategory(FAVOURITISM_SLUG, { favour_type: "job_appointment", beneficiary_link: "relative" });
    await inCategory(FAVOURITISM_SLUG, { favour_type: "job_appointment", beneficiary_link: "party_office_bearer", confirmed_by: "court_order" });
    await inCategory(FAVOURITISM_SLUG, { favour_type: "contract", rupees_value: 25_000_000 });

    const section = await categorySection(db, FAVOURITISM_SLUG);
    if (section?.kind !== "favouritism") throw new Error("wrong section");
    expect(section).toMatchObject({ favours: 3, confirmed: 1, rupeesValue: 25_000_000 });
    expect(section.byType.map((bar) => [bar.key, bar.value])).toEqual([
      ["job_appointment", 2],
      ["contract", 1],
    ]);
    expect(section.byLink.map((bar) => [bar.label, bar.value])).toEqual([
      ["Relative of a minister or leader", 1],
      ["Party office-bearer", 1],
      ["Not reported", 1],
    ]);
  });

  it("sums wasteful spending by item and office, and lists each item's sanction order", async () => {
    await inCategory(WASTEFUL_SPENDING_SLUG, {
      item: "helicopter_hire",
      rupees_spent: 80_000_000,
      beneficiary_office: "cm",
      sanction_order_number: "GO(Rt) 123/2026/GAD",
      sanction_order_date: "2026-10-02",
    });
    await inCategory(WASTEFUL_SPENDING_SLUG, { item: "new_vehicles", rupees_spent: 20_000_000, beneficiary_office: "minister" });

    const section = await categorySection(db, WASTEFUL_SPENDING_SLUG);
    if (section?.kind !== "wasteful") throw new Error("wrong section");
    expect(section).toMatchObject({ items: 2, rupeesSpent: 100_000_000 });
    expect(section.byItem.map((bar) => bar.label)).toEqual(["Helicopter hire", "New vehicles"]);
    expect(section.byOffice.map((bar) => bar.key)).toEqual(["cm", "minister"]);
    expect(section.rows.map((row) => row.sanctionOrder)).toEqual([null, "GO(Rt) 123/2026/GAD, 2 Oct 2026"]);
  });

  it("has no section view for other categories", async () => {
    expect(await categorySection(db, "health")).toBeNull();
  });
});

describe("fiscal stress", () => {
  it("lists counted entries tagged fiscal stress, and filters search by the tag", async () => {
    const tagged = await publicEntry({ fiscalStress: true, headlineEn: "Pension arrears unpaid for five months" });
    await publicEntry({ fiscalStress: true, accuracy: "retracted" });
    const untagged = await publicEntry({});

    const result = await fiscalStressEntries(db);
    expect(result.total).toBe(1);
    expect(result.latest.map((entry) => [entry.id, entry.fiscalStress])).toEqual([[tagged, true]]);

    const searched = (await listPublicEntries(db, { fiscalStress: true }, 1)).entries.map((entry) => entry.id);
    expect(searched).toContain(tagged);
    expect(searched).not.toContain(untagged);
  });
});
