import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { CASE_STAGE_VALUES, CORRUPTION_SLUG } from "@/lib/entry-vocabulary";

import { changeStatus, createEntry, EntryValidationError, getEntry } from "./entries.server";
import { getPublicEntry } from "./public-queries.server";
import { article, categoryId, entryInput } from "./test-helpers";
import { addUpdate, listUpdates, parseUpdateForm, removeUpdate, type UpdateInput } from "./updates.server";

const db = env.DB;
const ADMIN = "admin@example.com";
let linkCounter = 0;

function update(overrides: Partial<UpdateInput> = {}): UpdateInput {
  linkCounter += 1;
  return {
    date: "2026-11-25",
    kind: "follow_up",
    caseStage: null,
    summaryEn: "Vigilance registered a case.",
    summaryMl: null,
    sourceUrl: `https://news.example.com/kerala/follow-up-${linkCounter}`,
    sourceType: "article",
    outlet: "Example News",
    ...overrides,
  };
}

/** A public corruption entry first reported as an allegation. */
async function corruptionEntry(): Promise<number> {
  const corruption = await categoryId(db, CORRUPTION_SLUG);
  const id = await createEntry(
    db,
    entryInput({
      entryType: "incident",
      inclusionRule: "money_lost",
      headlineEn: "Vigilance complaint over road contract",
      categoryIds: [corruption],
      primaryCategoryId: corruption,
      categoryFields: { [CORRUPTION_SLUG]: { case_stage: "allegation", rupees_involved: 120_000_000 } },
    }),
    [article()],
    ADMIN,
  );
  await changeStatus(db, id, "submit", ADMIN);
  await changeStatus(db, id, "approve", ADMIN);
  await db.prepare(`UPDATE evidence SET archive_status = 'archived', archive_url = 'https://web.archive.org/web/2026/x' WHERE incident_id = ?`).bind(id).run();
  return id;
}

async function publicStage(id: number) {
  const entry = await getPublicEntry(db, id, null);
  return { stage: entry?.caseStage, flags: entry?.standing };
}

describe("corruption case stages", () => {
  it("offers exactly the stages the code knows, in the seeded Corruption fields", async () => {
    const row = await db.prepare(`SELECT extra_fields FROM categories WHERE slug = ?`).bind(CORRUPTION_SLUG).first<{ extra_fields: string }>();
    const fields = JSON.parse(row!.extra_fields) as { key: string; options?: { value: string }[] }[];
    expect(fields.find((field) => field.key === "case_stage")?.options?.map((option) => option.value)).toEqual([...CASE_STAGE_VALUES]);
  });

  it("moves an entry through its stages with updates, each logged and its source added", async () => {
    const id = await corruptionEntry();
    expect((await publicStage(id)).stage).toBe("allegation");

    for (const [date, stage] of [
      ["2026-11-20", "inquiry"],
      ["2026-11-27", "fir"],
      ["2026-12-03", "chargesheet"],
    ] as const) {
      const result = await addUpdate(db, id, update({ date, kind: "case_stage", caseStage: stage }), ADMIN);
      expect(result.sourceAdded).toBe(true);
      expect((await publicStage(id)).stage).toBe(stage);
    }

    // A follow-up without a stage leaves the stage where it was.
    await addUpdate(db, id, update({ date: "2026-12-04" }), ADMIN);
    expect((await publicStage(id)).stage).toBe("chargesheet");

    const entry = await getPublicEntry(db, id, null);
    expect(entry?.updates.map((row) => [row.kindLabel, row.caseStageLabel])).toEqual([
      ["Case stage change", "Complaint or Vigilance inquiry"],
      ["Case stage change", "FIR registered"],
      ["Case stage change", "Chargesheet filed"],
      ["Follow-up report", null],
    ]);

    // Every update's link is now a source, queued for archiving like any other.
    const sources = (await getEntry(db, id)).evidence;
    expect(sources).toHaveLength(5);
    expect(sources.slice(1).every((source) => source.archiveStatus === "queued")).toBe(true);

    const audit = await db
      .prepare(`SELECT count(*) AS n FROM audit_log WHERE incident_id = ? AND entity = 'update' AND action = 'add'`)
      .bind(id)
      .first<{ n: number }>();
    expect(audit?.n).toBe(4);
  });

  it("goes back to the earlier stage when the latest stage update is removed", async () => {
    const id = await corruptionEntry();
    await addUpdate(db, id, update({ date: "2026-11-20", kind: "case_stage", caseStage: "fir" }), ADMIN);
    await addUpdate(db, id, update({ date: "2026-12-01", kind: "case_stage", caseStage: "convicted" }), ADMIN);
    expect(await publicStage(id)).toEqual({ stage: "convicted", flags: [{ label: "Convicted", tone: "decided" }] });

    const latest = (await listUpdates(db, id)).at(-1)!;
    await removeUpdate(db, id, latest.id, ADMIN);
    expect((await publicStage(id)).stage).toBe("fir");
    const logged = await db
      .prepare(`SELECT 1 FROM audit_log WHERE entity = 'update' AND action = 'remove' AND entity_id = ?`)
      .bind(latest.id)
      .first();
    expect(logged).not.toBeNull();
  });

  it("refuses a case stage on an entry without the Corruption category", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    await expect(addUpdate(db, id, update({ kind: "case_stage", caseStage: "fir" }), ADMIN)).rejects.toBeInstanceOf(EntryValidationError);
    expect(await listUpdates(db, id)).toEqual([]);
  });

  it("refuses a link that is already a source of another entry", async () => {
    const other = article();
    await createEntry(db, entryInput(), [other], ADMIN);
    const id = await corruptionEntry();
    await expect(addUpdate(db, id, update({ sourceUrl: other.url }), ADMIN)).rejects.toMatchObject({
      errors: { source_url: expect.stringContaining("is a source of entry") },
    });
  });

  it("reuses a link the entry already has instead of adding it twice", async () => {
    const link = article();
    const id = await createEntry(db, entryInput(), [link], ADMIN);
    expect((await addUpdate(db, id, update({ sourceUrl: link.url }), ADMIN)).sourceAdded).toBe(false);
    expect((await getEntry(db, id)).evidence).toHaveLength(1);
  });
});

describe("parseUpdateForm", () => {
  function form(values: Record<string, string>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  }

  it("needs a stage for a case-stage update, a past date, a summary and a source link", () => {
    const { input, errors } = parseUpdateForm(form({ update_date: "2027-01-01", kind: "case_stage", summary_en: "", source_url: "ftp://x" }), "2026-12-07");
    expect(input).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(["case_stage", "source_url", "summary_en", "update_date"]);
  });

  it("reads a complete form", () => {
    const { input } = parseUpdateForm(
      form({
        update_date: "2026-12-01",
        kind: "case_stage",
        case_stage: "fir",
        summary_en: "Vigilance registered an FIR.",
        source_url: "https://news.example.com/kerala/fir",
        source_type: "document",
      }),
      "2026-12-07",
    );
    expect(input).toMatchObject({ kind: "case_stage", caseStage: "fir", sourceType: "document" });
  });
});
