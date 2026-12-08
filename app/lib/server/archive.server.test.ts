import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import {
  ARCHIVER_ACTOR,
  enqueueQueuedFor,
  MAX_ARCHIVE_ATTEMPTS,
  processArchiveMessage,
  retryArchive,
  runArchiveCron,
  type ArchiveMessage,
  type ArchiveQueue,
} from "./archive.server";
import { addEvidence, changeStatus, createEntry, getEntry } from "./entries.server";
import { isPublicFile, VERIFIED_ENTRY_SQL } from "./public-queries.server";
import type { JobStatus, SaveResult, Spn2Client } from "./spn2.server";
import { article, entryInput } from "./test-helpers";

const db = env.DB;
const files = env.FILES;
const ADMIN = "admin@example.com";

function recordingQueue() {
  const sent: number[] = [];
  const queue: ArchiveQueue = {
    async sendBatch(messages: Iterable<MessageSendRequest<ArchiveMessage>>) {
      for (const message of messages) if ("evidenceId" in message.body) sent.push(message.body.evidenceId);
    },
  };
  return { queue, sent };
}

function fakeSpn2(options: { save?: (url: string) => SaveResult; status?: (jobId: string) => JobStatus } = {}) {
  const saved: string[] = [];
  const spn2: Spn2Client = {
    live: true,
    async save(url) {
      saved.push(url);
      return options.save?.(url) ?? { kind: "started", jobId: `job-${saved.length}` };
    },
    async status(jobId) {
      return options.status?.(jobId) ?? { kind: "archived", snapshotUrl: `https://web.archive.org/web/20261207000000/https://example.com/${jobId}` };
    },
  };
  return { spn2, saved };
}

async function evidenceRow(id: number) {
  return db
    .prepare(`SELECT archive_status, archive_job_id, archive_url, archive_attempts, archive_error, file_key FROM evidence WHERE id = ?`)
    .bind(id)
    .first<{
      archive_status: string;
      archive_job_id: string | null;
      archive_url: string | null;
      archive_attempts: number;
      archive_error: string | null;
      file_key: string | null;
    }>();
}

/** A complete entry with one article; returns the entry and evidence ids. */
async function entryWithArticle(link = article()) {
  const id = await createEntry(db, entryInput(), [link], ADMIN);
  const evidenceId = (await getEntry(db, id)).evidence[0].id;
  return { id, evidenceId };
}

async function isPublic(incidentId: number): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 FROM incidents i WHERE i.id = ? AND ${VERIFIED_ENTRY_SQL}`).bind(incidentId).first();
  return row !== null;
}

describe("queueing links", () => {
  it("queues every saved article, document and video link, and sends it", async () => {
    const { id, evidenceId } = await entryWithArticle();
    expect((await getEntry(db, id)).evidence[0].archiveStatus).toBe("queued");

    const { queue, sent } = recordingQueue();
    await enqueueQueuedFor(db, queue, id);
    expect(sent).toEqual([evidenceId]);
  });

  it("doesn't let a queue outage stop the save", async () => {
    const { id } = await entryWithArticle();
    const broken: ArchiveQueue = {
      async sendBatch() {
        throw new Error("queue down");
      },
    };
    await expect(enqueueQueuedFor(db, broken, id)).resolves.toBeUndefined();
  });
});

describe("queue consumer", () => {
  it("starts a capture and records the job", async () => {
    const { evidenceId } = await entryWithArticle(article({ url: "https://news.example.com/kerala/archive-me" }));
    const { spn2, saved } = fakeSpn2();

    const outcome = await processArchiveMessage(db, files, spn2, { evidenceId });
    expect(outcome).toEqual({ action: "ack", calledWayback: true });
    expect(saved).toEqual(["https://news.example.com/kerala/archive-me"]);
    expect(await evidenceRow(evidenceId)).toMatchObject({ archive_status: "pending", archive_job_id: "job-1", archive_attempts: 1 });
  });

  it("ignores duplicate, stale and malformed messages", async () => {
    const { evidenceId } = await entryWithArticle();
    const { spn2, saved } = fakeSpn2();
    await processArchiveMessage(db, files, spn2, { evidenceId });
    expect(await processArchiveMessage(db, files, spn2, { evidenceId })).toEqual({ action: "ack", calledWayback: false });
    expect(await processArchiveMessage(db, files, spn2, { evidenceId: 999_999 })).toEqual({ action: "ack", calledWayback: false });
    expect(await processArchiveMessage(db, files, spn2, { evidenceId: "1; DROP TABLE" })).toEqual({ action: "ack", calledWayback: false });
    expect(saved).toHaveLength(1);
  });

  it("leaves links queued when production has no archive.org keys yet", async () => {
    const { evidenceId } = await entryWithArticle();
    expect(await processArchiveMessage(db, files, null, { evidenceId })).toEqual({ action: "ack", calledWayback: false });
    expect((await evidenceRow(evidenceId))!.archive_status).toBe("queued");
  });

  it("retries rate limits without counting them, and gives up after repeated errors", async () => {
    const { evidenceId } = await entryWithArticle();
    const limited = fakeSpn2({ save: () => ({ kind: "retry", reason: "slow down", delaySeconds: 120, counts: false }) });
    expect(await processArchiveMessage(db, files, limited.spn2, { evidenceId })).toEqual({
      action: "retry",
      delaySeconds: 120,
      calledWayback: true,
    });
    expect(await evidenceRow(evidenceId)).toMatchObject({ archive_status: "queued", archive_attempts: 0 });

    const broken = fakeSpn2({ save: () => ({ kind: "retry", reason: "Wayback down", delaySeconds: 600, counts: true }) });
    for (let attempt = 1; attempt < MAX_ARCHIVE_ATTEMPTS; attempt += 1) {
      expect((await processArchiveMessage(db, files, broken.spn2, { evidenceId })).action).toBe("retry");
    }
    expect(await processArchiveMessage(db, files, broken.spn2, { evidenceId })).toEqual({ action: "ack", calledWayback: true });
    expect(await evidenceRow(evidenceId)).toMatchObject({
      archive_status: "failed",
      archive_attempts: MAX_ARCHIVE_ATTEMPTS,
      archive_error: "Wayback down",
    });
  });

  it("marks a link failed at once when retrying won't help, and an admin can try again", async () => {
    const { id, evidenceId } = await entryWithArticle();
    const blocked = fakeSpn2({ save: () => ({ kind: "failed", reason: "The website blocked the Wayback Machine." }) });
    await processArchiveMessage(db, files, blocked.spn2, { evidenceId });
    expect((await evidenceRow(evidenceId))!.archive_status).toBe("failed");

    const { queue, sent } = recordingQueue();
    await retryArchive(db, queue, id, evidenceId, ADMIN);
    expect(await evidenceRow(evidenceId)).toMatchObject({ archive_status: "queued", archive_attempts: 0, archive_error: null });
    expect(sent).toEqual([evidenceId]);

    const audit = await db
      .prepare(`SELECT actor, action FROM audit_log WHERE entity = 'evidence' AND entity_id = ? ORDER BY id`)
      .bind(evidenceId)
      .all<{ actor: string; action: string }>();
    // The link itself was logged with the entry's "create" row.
    expect(audit.results.map((row) => [row.actor, row.action])).toEqual([
      [ARCHIVER_ACTOR, "archive_failed"],
      [ADMIN, "archive_retry"],
    ]);
  });

  it("stores an official document's PDF in R2", async () => {
    const id = await createEntry(db, entryInput(), [], ADMIN);
    await addEvidence(db, id, [article({ type: "document", url: "https://kerala.gov.in/orders/go-123.pdf" })], ADMIN);
    const evidenceId = (await getEntry(db, id)).evidence[0].id;
    const pdf = new TextEncoder().encode("%PDF-1.7\n% test order\n%%EOF");
    const fetcher = (async () => new Response(pdf, { headers: { "Content-Type": "application/pdf" } })) as typeof fetch;

    await processArchiveMessage(db, files, fakeSpn2().spn2, { evidenceId }, fetcher);
    const row = await evidenceRow(evidenceId);
    expect(row!.file_key).toMatch(/^documents\/[0-9a-f]{64}\.pdf$/);
    const stored = await files.get(row!.file_key!);
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(pdf);
    expect(row!.archive_status).toBe("pending");
  });

  it("stores nothing for a document link that isn't a PDF, and archives it anyway", async () => {
    const id = await createEntry(db, entryInput(), [article({ type: "document", url: "https://kerala.gov.in/orders/page" })], ADMIN);
    const evidenceId = (await getEntry(db, id)).evidence[0].id;
    const fetcher = (async () => new Response("<html>Order</html>", { headers: { "Content-Type": "text/html" } })) as typeof fetch;
    await processArchiveMessage(db, files, fakeSpn2().spn2, { evidenceId }, fetcher);
    expect(await evidenceRow(evidenceId)).toMatchObject({ file_key: null, archive_status: "pending" });
  });
});

describe("cron", () => {
  it("fills in the snapshot link of a finished job and logs it", async () => {
    const { evidenceId } = await entryWithArticle();
    const { spn2 } = fakeSpn2({
      status: () => ({ kind: "archived", snapshotUrl: "https://web.archive.org/web/20261207000000/https://example.com/x" }),
    });
    await processArchiveMessage(db, files, spn2, { evidenceId });

    // Storage is shared within this file, so other tests' pending jobs may be checked too.
    const summary = await runArchiveCron(db, spn2, recordingQueue().queue, { limit: 100 });
    expect(summary.archived).toBeGreaterThanOrEqual(1);
    expect(await evidenceRow(evidenceId)).toMatchObject({
      archive_status: "archived",
      archive_url: "https://web.archive.org/web/20261207000000/https://example.com/x",
    });
    const logged = await db
      .prepare(`SELECT actor FROM audit_log WHERE entity_id = ? AND action = 'archived'`)
      .bind(evidenceId)
      .first<{ actor: string }>();
    expect(logged?.actor).toBe(ARCHIVER_ACTOR);
  });

  it("leaves pending jobs alone until they finish, then re-sends ones stuck for a day", async () => {
    const { evidenceId } = await entryWithArticle();
    const { spn2 } = fakeSpn2({ status: () => ({ kind: "pending" }) });
    await processArchiveMessage(db, files, spn2, { evidenceId });

    const { queue, sent } = recordingQueue();
    await runArchiveCron(db, spn2, queue);
    expect((await evidenceRow(evidenceId))!.archive_status).toBe("pending");
    expect(sent).toEqual([]);

    await db.prepare(`UPDATE evidence SET archive_updated_at = '2026-01-01T00:00:00.000Z' WHERE id = ?`).bind(evidenceId).run();
    await runArchiveCron(db, spn2, queue);
    expect((await evidenceRow(evidenceId))!.archive_status).toBe("queued");
    expect(sent).toContain(evidenceId);
  });

  it("re-sends links left queued for over an hour, such as while the keys weren't set", async () => {
    const { evidenceId } = await entryWithArticle();
    await db.prepare(`UPDATE evidence SET archive_updated_at = '2026-01-01T00:00:00.000Z' WHERE id = ?`).bind(evidenceId).run();
    const { queue, sent } = recordingQueue();
    await runArchiveCron(db, fakeSpn2().spn2, queue);
    expect(sent).toContain(evidenceId);
  });

  it("does nothing without a Wayback client", async () => {
    expect(await runArchiveCron(db, null, recordingQueue().queue)).toEqual({ checked: 0, archived: 0, resent: 0, failed: 0 });
  });
});

describe("Verified rule", () => {
  async function approvedEntry() {
    const { id, evidenceId } = await entryWithArticle();
    await changeStatus(db, id, "submit", ADMIN);
    await changeStatus(db, id, "approve", ADMIN);
    return { id, evidenceId };
  }

  it("keeps an approved entry private until its article is archived", async () => {
    const { id, evidenceId } = await approvedEntry();
    expect(await isPublic(id)).toBe(false);

    const { spn2 } = fakeSpn2();
    await processArchiveMessage(db, files, spn2, { evidenceId });
    expect(await isPublic(id)).toBe(false);
    await runArchiveCron(db, spn2, recordingQueue().queue);
    expect(await isPublic(id)).toBe(true);
  });

  it("never makes an archived entry public before a person approves it", async () => {
    const { id, evidenceId } = await entryWithArticle();
    const { spn2 } = fakeSpn2();
    await processArchiveMessage(db, files, spn2, { evidenceId });
    await runArchiveCron(db, spn2, recordingQueue().queue);
    expect((await evidenceRow(evidenceId))!.archive_status).toBe("archived");
    expect(await isPublic(id)).toBe(false);
  });

  it("doesn't count an archived video or poster: only articles and documents verify", async () => {
    const { id } = await approvedEntry();
    await db
      .prepare(
        `INSERT INTO evidence (incident_id, type, url, normalized_url, added_by, archive_status, archive_url)
         VALUES (?, 'youtube', 'https://youtube.com/watch?v=vid1', 'https://youtube.com/watch?v=vid1', ?, 'archived',
                 'https://web.archive.org/web/20261207000000/https://youtube.com/watch?v=vid1')`,
      )
      .bind(id, ADMIN)
      .run();
    expect(await isPublic(id)).toBe(false);
  });

  it("serves a stored file publicly only while its entry is Verified", async () => {
    const { id, evidenceId } = await approvedEntry();
    const key = `documents/${"a".repeat(64)}.pdf`;
    await db.prepare(`UPDATE evidence SET file_key = ? WHERE id = ?`).bind(key, evidenceId).run();
    expect(await isPublicFile(db, key)).toBe(false);

    const { spn2 } = fakeSpn2();
    await processArchiveMessage(db, files, spn2, { evidenceId });
    await runArchiveCron(db, spn2, recordingQueue().queue);
    expect(await isPublicFile(db, key)).toBe(true);

    await changeStatus(db, id, "return", ADMIN);
    expect(await isPublicFile(db, key)).toBe(false);
  });
});
