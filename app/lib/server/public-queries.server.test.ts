import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { changeStatus, createEntry } from "./entries.server";
import type { EntryInput } from "./entry-form.server";
import { findPublicPlace, getPublicEntry, latestPublicEntries, listPublicEntries } from "./public-queries.server";
import { article, categoryId, entryInput, HEALTH_DEPARTMENT, KOLLAM, POWER_DEPARTMENT } from "./test-helpers";

const db = env.DB;
const ADMIN = "admin@example.com";

/** An entry that is approved and whose article is archived: public. */
async function publicEntry(overrides: Partial<EntryInput> = {}): Promise<number> {
  const id = await reviewedEntry(overrides);
  await archiveArticles(id);
  return id;
}

/** Approved, but its article isn't archived yet: not public. */
async function reviewedEntry(overrides: Partial<EntryInput> = {}): Promise<number> {
  const id = await createEntry(db, entryInput(overrides), [article()], ADMIN);
  await changeStatus(db, id, "submit", ADMIN);
  await changeStatus(db, id, "approve", ADMIN);
  return id;
}

async function archiveArticles(id: number): Promise<void> {
  await db
    .prepare(
      `UPDATE evidence SET archive_status = 'archived', archive_url = 'https://web.archive.org/web/2026/https://news.example.com/x'
       WHERE incident_id = ?`,
    )
    .bind(id)
    .run();
}

async function ids(filter: Parameters<typeof listPublicEntries>[1]): Promise<number[]> {
  return (await listPublicEntries(db, filter, 1)).entries.map((entry) => entry.id);
}

describe("public entries", () => {
  it("shows only Verified entries: drafts, pending and unarchived entries are not found", async () => {
    const draft = await createEntry(db, entryInput(), [article()], ADMIN);
    const pending = await createEntry(db, entryInput(), [article()], ADMIN);
    await changeStatus(db, pending, "submit", ADMIN);
    const unarchived = await reviewedEntry();
    const shown = await publicEntry();

    for (const id of [draft, pending, unarchived]) expect(await getPublicEntry(db, id, null)).toBeNull();
    expect((await getPublicEntry(db, shown, null))?.id).toBe(shown);

    const listed = await ids({});
    expect(listed).toContain(shown);
    for (const id of [draft, pending, unarchived]) expect(listed).not.toContain(id);
  });

  it("hides an entry again when it is sent back from approval", async () => {
    const id = await publicEntry();
    await changeStatus(db, id, "return", ADMIN);
    expect(await getPublicEntry(db, id, null)).toBeNull();
    expect(await ids({})).not.toContain(id);
  });

  it("lists an entry on each category, department and district it is tagged with", async () => {
    const health = await categoryId(db, "health");
    const education = await categoryId(db, "education");
    const id = await publicEntry({
      categoryIds: [health, education],
      primaryCategoryId: health,
      departmentIds: [HEALTH_DEPARTMENT, POWER_DEPARTMENT],
      districtIds: [KOLLAM],
    });
    expect(await ids({ categoryId: health })).toContain(id);
    expect(await ids({ categoryId: education })).toContain(id);
    expect(await ids({ departmentId: POWER_DEPARTMENT })).toContain(id);
    expect(await ids({ districtId: KOLLAM })).toContain(id);
    expect(await ids({ districtId: 1 })).not.toContain(id);
    expect(await ids({ entryType: "broken_promise" })).not.toContain(id);
  });

  it("finds entries by headline and summary, in English and Malayalam, with Kerala and Keralam alike", async () => {
    const english = await publicEntry({ headlineEn: "Ambulance strike leaves Keralam villages stranded" });
    const malayalam = await publicEntry({
      headlineEn: "Ration shop shortage",
      summaryMl: "കേരളത്തിലെ റേഷൻ കടകളിൽ അരി ഇല്ല",
    });

    expect(await ids({ query: "kerala ambulance" })).toContain(english);
    expect(await ids({ query: "ambulances" })).toEqual([]);
    expect(await ids({ query: "ambul" })).toContain(english);
    expect(await ids({ query: "റേഷൻ" })).toContain(malayalam);
    expect(await ids({ query: "കേരളം" })).toContain(malayalam);
    // FTS5 syntax typed by a reader is treated as words, not as a query.
    expect(await ids({ query: '"ration* (' })).toContain(malayalam);
  });

  it("keeps a retracted entry readable, marked", async () => {
    const id = await publicEntry({ accuracy: "retracted", accuracyNote: "The outlet withdrew the report." });
    const entry = await getPublicEntry(db, id, null);
    expect(entry?.accuracyLabel).toBe("Retracted");
    expect(entry?.accuracyNote).toBe("The outlet withdrew the report.");
    expect((await listPublicEntries(db, {}, 1)).entries.find((card) => card.id === id)?.accuracy).toBe("retracted");
  });

  it("gives the entry page its sources in order, archived links only, and no admin details", async () => {
    const id = await publicEntry({ harm: { ...entryInput().harm, deaths: 2, rupees_lost: 21_00_000 } });
    const entry = (await getPublicEntry(db, id, null))!;
    expect(entry.path).toBe(`/entries/${id}-patient-dies-after-treatment-delay-at-taluk-hospital`);
    expect(entry.evidence.map((item) => item.type)).toEqual(["article"]);
    expect(entry.evidence[0].archiveUrl).toMatch(/^https:\/\/web\.archive\.org\/web\//);
    expect(entry.harm).toEqual([
      { label: "Deaths", text: "2" },
      { label: "Lost or misused", text: "₹21 lakh" },
    ]);
    expect(JSON.stringify(entry)).not.toContain(ADMIN);
  });

  it("puts the newest approvals first on the dashboard list", async () => {
    const older = await publicEntry();
    const newer = await publicEntry();
    await db.prepare(`UPDATE incidents SET approved_at = '2026-01-01T00:00:00.000Z' WHERE id = ?`).bind(older).run();
    const latest = (await latestPublicEntries(db, 50)).map((card) => card.id);
    expect(latest.indexOf(newer)).toBeLessThan(latest.indexOf(older));
  });

  it("finds categories, departments and districts by slug", async () => {
    expect((await findPublicPlace(db, "district", "kollam"))?.id).toBe(KOLLAM);
    expect(await findPublicPlace(db, "category", "no-such-category")).toBeNull();
  });
});
