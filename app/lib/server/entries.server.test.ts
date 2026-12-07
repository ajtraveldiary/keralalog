import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import {
  addEvidence,
  changeStatus,
  createEntry,
  EntryValidationError,
  getEntry,
  removeEvidence,
  updateEntry,
} from "./entries.server";
import { EvidenceRuleError } from "./evidence-rules.server";
import { article, categoryId, entryInput, youtube } from "./test-helpers";

const db = env.DB;
const ADMIN = "admin@example.com";

async function auditCount(incidentId: number): Promise<number> {
  const row = await db
    .prepare(`SELECT count(*) AS n FROM audit_log WHERE incident_id = ?`)
    .bind(incidentId)
    .first<{ n: number }>();
  return row!.n;
}

describe("evidence rules on entries", () => {
  it("refuses to create an entry whose only source is a YouTube video", async () => {
    await expect(createEntry(db, entryInput(), [youtube()], ADMIN)).rejects.toThrow(EvidenceRuleError);
    const { n } = (await db.prepare(`SELECT count(*) AS n FROM incidents`).first<{ n: number }>())!;
    expect(n).toBe(0);
  });

  it("saves an entry with no source as a draft that needs an article, and keeps it out of review", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    expect((await getEntry(db, id)).status).toBe("needs_article");

    await expect(changeStatus(db, id, "submit", ADMIN)).rejects.toThrow(EvidenceRuleError);
    expect((await getEntry(db, id)).status).toBe("needs_article");
  });

  it("refuses a YouTube video added to an entry with no article (direct POST path)", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    await expect(addEvidence(db, id, [youtube()], ADMIN)).rejects.toThrow(EvidenceRuleError);
    expect((await getEntry(db, id)).evidence).toHaveLength(0);
  });

  it("accepts a video sent with its supporting article, and the entry becomes a draft", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    await addEvidence(db, id, [article(), youtube()], ADMIN);
    const entry = await getEntry(db, id);
    expect(entry.status).toBe("draft");
    expect(entry.evidence.map((item) => item.type)).toEqual(["article", "youtube"]);
  });

  it("refuses removing the last article while a video remains", async () => {
    const id = await createEntry(db, entryInput(), [article(), youtube()], ADMIN);
    const articleId = (await getEntry(db, id)).evidence.find((item) => item.type === "article")!.id;
    await expect(removeEvidence(db, id, articleId, ADMIN)).rejects.toThrow(EvidenceRuleError);
  });

  it("refuses a link that is already stored, whatever its tracking parameters", async () => {
    const first = article({ url: "https://www.onmanorama.com/news/kerala/2026/11/22/water.html?utm_source=wa" });
    await createEntry(db, entryInput(), [first], ADMIN);
    const again = article({ url: "https://onmanorama.com/news/kerala/2026/11/22/water.html#top" });
    await expect(createEntry(db, entryInput(), [again], ADMIN)).rejects.toThrow(EntryValidationError);
  });
});

describe("review workflow", () => {
  it("submits and approves a complete entry with an article", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    expect(await changeStatus(db, id, "submit", ADMIN)).toBe("pending_review");
    expect(await changeStatus(db, id, "approve", "approver@example.com")).toBe("verified");
    const entry = await getEntry(db, id);
    expect(entry.approvedBy).toBe("approver@example.com");
  });

  it("refuses to submit an incomplete entry and says what is missing", async () => {
    const id = await createEntry(db, entryInput({ departmentIds: [], inclusionRule: null }), [article()], ADMIN);
    const error = await changeStatus(db, id, "submit", ADMIN).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EntryValidationError);
    expect(Object.keys((error as EntryValidationError).errors)).toEqual(
      expect.arrayContaining(["departments", "inclusion_rule"]),
    );
  });

  it("requires a Background note when the cause predates this government", async () => {
    const id = await createEntry(db, entryInput({ causeDate: "2025-06-01" }), [article()], ADMIN);
    const error = await changeStatus(db, id, "submit", ADMIN).catch((caught: unknown) => caught);
    expect((error as EntryValidationError).errors).toHaveProperty("background_note");
  });

  it("refuses entries the state government is not responsible for", async () => {
    const id = await createEntry(db, entryInput({ stateResponsible: false }), [article()], ADMIN);
    const error = await changeStatus(db, id, "submit", ADMIN).catch((caught: unknown) => caught);
    expect((error as EntryValidationError).errors).toHaveProperty("state_responsible");
  });

  it("won't let an edit leave an approved entry incomplete", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    await changeStatus(db, id, "submit", ADMIN);
    await expect(updateEntry(db, id, entryInput({ departmentIds: [] }), ADMIN)).rejects.toThrow(EntryValidationError);
  });

  it("refuses a save over a newer one", async () => {
    const id = await createEntry(db, entryInput(), [article()], ADMIN);
    await expect(updateEntry(db, id, entryInput(), ADMIN, "2000-01-01T00:00:00.000Z")).rejects.toThrow(
      EntryValidationError,
    );
  });
});

describe("primary category", () => {
  it("stores exactly one primary among several categories", async () => {
    const corruption = await categoryId(db, "corruption");
    const health = await categoryId(db, "health");
    const id = await createEntry(
      db,
      entryInput({ categoryIds: [corruption, health], primaryCategoryId: health }),
      [article()],
      ADMIN,
    );
    const entry = await getEntry(db, id);
    expect(entry.input.categoryIds.sort()).toEqual([corruption, health].sort());
    expect(entry.input.primaryCategoryId).toBe(health);
  });

  it("is enforced by the database: a second primary is refused", async () => {
    const corruption = await categoryId(db, "corruption");
    const health = await categoryId(db, "health");
    const id = await createEntry(db, entryInput({ categoryIds: [health], primaryCategoryId: health }), [], ADMIN);
    await expect(
      db
        .prepare(`INSERT INTO incident_categories (incident_id, category_id, is_primary) VALUES (?, ?, 1)`)
        .bind(id, corruption)
        .run(),
    ).rejects.toThrow(/UNIQUE/);
  });

  it("must be marked before review when there are several categories", async () => {
    const corruption = await categoryId(db, "corruption");
    const health = await categoryId(db, "health");
    const id = await createEntry(
      db,
      entryInput({ categoryIds: [corruption, health], primaryCategoryId: null }),
      [article()],
      ADMIN,
    );
    const error = await changeStatus(db, id, "submit", ADMIN).catch((caught: unknown) => caught);
    expect((error as EntryValidationError).errors).toHaveProperty("primary_category");
  });
});

describe("audit log", () => {
  it("writes a row for every save, status change and evidence change", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    expect(await auditCount(id)).toBe(1);

    await updateEntry(db, id, entryInput({ place: "Kollam" }), ADMIN);
    expect(await auditCount(id)).toBe(2);

    await addEvidence(db, id, [article()], ADMIN);
    // The evidence row, plus needs_article → draft.
    expect(await auditCount(id)).toBe(4);

    await changeStatus(db, id, "submit", ADMIN);
    expect(await auditCount(id)).toBe(5);

    const last = await db
      .prepare(`SELECT actor, action, before, after FROM audit_log WHERE incident_id = ? ORDER BY id DESC LIMIT 1`)
      .bind(id)
      .first<{ actor: string; action: string; before: string; after: string }>();
    expect(last).toMatchObject({ actor: ADMIN, action: "submit" });
    expect(JSON.parse(last!.after)).toEqual({ status: "pending_review" });
  });

  it("records who made the change and the values before and after", async () => {
    const id = await createEntry(db, entryInput({ place: "Before" }), [], ADMIN);
    await updateEntry(db, id, entryInput({ place: "After" }), "editor@example.com");
    const row = await db
      .prepare(`SELECT actor, before, after FROM audit_log WHERE incident_id = ? AND action = 'update'`)
      .bind(id)
      .first<{ actor: string; before: string; after: string }>();
    expect(row!.actor).toBe("editor@example.com");
    expect(JSON.parse(row!.before).place).toBe("Before");
    expect(JSON.parse(row!.after).place).toBe("After");
  });
});
