import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import {
  ARCHIVER_ACTOR,
  enqueueArchiving,
  processArchiveMessage,
  retryIndicatorSourceArchive,
  runArchiveCron,
  type ArchiveMessage,
  type ArchiveQueue,
} from "./archive.server";
import { deleteFileIfUnused } from "./evidence-files.server";
import {
  addIndicator,
  addReading,
  IndicatorError,
  indicatorSlug,
  listIndicators,
  parseReadingForm,
  publicStateFinanceFigures,
  removeReading,
  type ReadingInput,
} from "./indicators.server";
import { isPublicFile } from "./public-queries.server";
import type { Spn2Client } from "./spn2.server";

const db = env.DB;
const files = env.FILES;
const ADMIN = "admin@example.com";

async function indicatorId(slug: string): Promise<number> {
  const found = (await listIndicators(db)).find((indicator) => indicator.slug === slug);
  if (!found) throw new Error(`No indicator ${slug}`);
  return found.id;
}

let docCounter = 0;
async function reading(overrides: Partial<ReadingInput> = {}): Promise<ReadingInput> {
  docCounter += 1;
  return {
    indicatorId: await indicatorId("outstanding-debt"),
    asOf: "2026-03-31",
    periodLabel: "2025-26",
    value: 450_000,
    publisher: "Finance Department",
    sourceUrl: `https://finance.kerala.gov.in/documents/budget-${docCounter}.pdf`,
    sourceTitle: "Budget in Brief",
    note: null,
    ...overrides,
  };
}

async function archiveSource(sourceId: number): Promise<void> {
  await db
    .prepare(`UPDATE indicator_sources SET archive_status = 'archived', archive_url = 'https://web.archive.org/web/2026/doc' WHERE id = ?`)
    .bind(sourceId)
    .run();
}

async function sourceRow(id: number) {
  return db
    .prepare(`SELECT archive_status, archive_job_id, archive_url, archive_attempts, file_key FROM indicator_sources WHERE id = ?`)
    .bind(id)
    .first<{ archive_status: string; archive_job_id: string | null; archive_url: string | null; archive_attempts: number; file_key: string | null }>();
}

function recordingQueue() {
  const sent: ArchiveMessage[] = [];
  const queue: ArchiveQueue = {
    async sendBatch(messages) {
      for (const message of messages) sent.push(message.body);
    },
  };
  return { queue, sent };
}

const spn2: Spn2Client = {
  live: true,
  async save() {
    return { kind: "started", jobId: "job-figure" };
  },
  async status() {
    return { kind: "archived", snapshotUrl: "https://web.archive.org/web/20261207000000/https://finance.kerala.gov.in/doc.pdf" };
  },
};

describe("official figures", () => {
  it("shows two publishers' debt figures for the same date side by side, once each document is archived", async () => {
    const fromBudget = await addReading(db, await reading({ asOf: "2026-03-31", value: 450_000, publisher: "Finance Department" }), ADMIN);
    const fromCag = await addReading(db, await reading({ asOf: "2026-03-31", value: 468_500, publisher: "CAG" }), ADMIN);
    expect(fromBudget.sourceIsNew).toBe(true);

    // Not archived yet: nothing public.
    expect((await publicStateFinanceFigures(db)).find((figure) => figure.slug === "outstanding-debt")).toBeUndefined();

    await archiveSource(fromBudget.sourceId);
    await archiveSource(fromCag.sourceId);
    const debt = (await publicStateFinanceFigures(db)).find((figure) => figure.slug === "outstanding-debt")!;
    const row = debt.rows.find((candidate) => candidate.asOf === "2026-03-31")!;
    expect(row.publishersDiffer).toBe(true);
    expect(row.readings.map((item) => [item.publisher, item.text])).toEqual([
      // Publishers first seen on the same date come in name order.
      ["CAG", "₹4.69 lakh crore"],
      ["Finance Department", "₹4.5 lakh crore"],
    ]);
    expect(row.readings[0].archiveUrl).toContain("web.archive.org");
  });

  it("keeps a reading private while its document is not archived, even beside public ones", async () => {
    const id = await indicatorId("interest-paid");
    const shown = await addReading(db, await reading({ indicatorId: id, asOf: "2025-03-31", value: 27_000 }), ADMIN);
    await archiveSource(shown.sourceId);
    await addReading(db, await reading({ indicatorId: id, asOf: "2025-03-31", value: 27_500, publisher: "RBI" }), ADMIN);
    const interest = (await publicStateFinanceFigures(db)).find((figure) => figure.slug === "interest-paid")!;
    expect(interest.publishers).toEqual(["Finance Department"]);
    expect(interest.rows[0].publishersDiffer).toBe(false);
  });

  it("stores a document once however many figures cite it, and refuses the same reading twice", async () => {
    const shared = await reading({ asOf: "2024-03-31" });
    const first = await addReading(db, shared, ADMIN);
    const second = await addReading(db, { ...shared, indicatorId: await indicatorId("debt-to-gsdp"), value: 37.8 }, ADMIN);
    expect(second).toEqual({ sourceId: first.sourceId, sourceIsNew: false });
    await expect(addReading(db, shared, ADMIN)).rejects.toBeInstanceOf(IndicatorError);
  });

  it("logs every reading added and removed", async () => {
    const { sourceId } = await addReading(db, await reading({ asOf: "2023-03-31" }), ADMIN);
    const row = await db.prepare(`SELECT id FROM indicator_values WHERE source_id = ? AND as_of = '2023-03-31'`).bind(sourceId).first<{ id: number }>();
    await removeReading(db, row!.id, ADMIN);
    const audit = await db
      .prepare(`SELECT action FROM audit_log WHERE entity = 'indicator_value' AND entity_id = ? ORDER BY id`)
      .bind(row!.id)
      .all<{ action: string }>();
    expect(audit.results.map((item) => item.action)).toEqual(["add", "remove"]);
  });

  it("adds a new kind of figure with a slug from its name", async () => {
    await addIndicator(db, { nameEn: "Pension arrears (DA)", nameMl: null, topic: "state_finances", unit: "rupees_crore", description: null }, ADMIN);
    expect((await listIndicators(db)).map((indicator) => indicator.slug)).toContain(indicatorSlug("Pension arrears (DA)"));
  });

  it("refuses projections and readings without a document link", () => {
    const form = new FormData();
    form.set("indicator_id", "1");
    form.set("as_of", "2027-03-31");
    form.set("value", "4,80,000");
    form.set("publisher", "Finance Department");
    form.set("source_url", "not a link");
    expect(Object.keys(parseReadingForm(form, "2026-12-07").errors).sort()).toEqual(["as_of", "source_url"]);
  });
});

describe("archiving figure documents", () => {
  it("archives a figure's document through the same queue and cron as entry sources, storing its PDF", async () => {
    const { sourceId } = await addReading(db, await reading({ asOf: "2022-03-31" }), ADMIN);
    expect((await sourceRow(sourceId))!.archive_status).toBe("queued");

    const { queue, sent } = recordingQueue();
    await enqueueArchiving(db, queue, [sourceId], "indicator_source");
    expect(sent).toEqual([{ indicatorSourceId: sourceId }]);

    const pdf = new TextEncoder().encode("%PDF-1.7\n% budget in brief\n%%EOF");
    const fetcher = (async () => new Response(pdf, { headers: { "Content-Type": "application/pdf" } })) as typeof fetch;
    expect(await processArchiveMessage(db, files, spn2, { indicatorSourceId: sourceId }, fetcher)).toEqual({ action: "ack", calledWayback: true });
    const pending = await sourceRow(sourceId);
    expect(pending).toMatchObject({ archive_status: "pending", archive_job_id: "job-figure" });
    expect(pending!.file_key).toMatch(/^documents\/[0-9a-f]{64}\.pdf$/);
    // The stored PDF is public only once the document is archived and a reading cites it.
    expect(await isPublicFile(db, pending!.file_key!)).toBe(false);

    await runArchiveCron(db, spn2, queue, { limit: 100 });
    expect((await sourceRow(sourceId))!.archive_status).toBe("archived");
    expect(await isPublicFile(db, pending!.file_key!)).toBe(true);
    // A file still cited by a figure isn't deleted with an entry's source.
    await deleteFileIfUnused(db, files, pending!.file_key!);
    expect(await files.head(pending!.file_key!)).not.toBeNull();

    const logged = await db
      .prepare(`SELECT actor FROM audit_log WHERE entity = 'indicator_source' AND entity_id = ? AND action = 'archived'`)
      .bind(sourceId)
      .first<{ actor: string }>();
    expect(logged?.actor).toBe(ARCHIVER_ACTOR);
  });

  it("lets an admin try a failed document again", async () => {
    const { sourceId } = await addReading(db, await reading({ asOf: "2021-03-31" }), ADMIN);
    const blocked: Spn2Client = { ...spn2, save: async () => ({ kind: "failed", reason: "Blocked." }) };
    const html = (async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } })) as typeof fetch;
    await processArchiveMessage(db, files, blocked, { indicatorSourceId: sourceId }, html);
    expect((await sourceRow(sourceId))!.archive_status).toBe("failed");

    const { queue, sent } = recordingQueue();
    await retryIndicatorSourceArchive(db, queue, sourceId, ADMIN);
    expect(await sourceRow(sourceId)).toMatchObject({ archive_status: "queued", archive_attempts: 0 });
    expect(sent).toEqual([{ indicatorSourceId: sourceId }]);
  });
});
