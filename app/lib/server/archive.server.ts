/**
 * Wayback archiving for every article, document and YouTube link
 * (build plan step 2).
 *
 *   saved link ──▶ archive_status 'queued' ──▶ wayback-archive queue
 *   queue consumer (one at a time, ≤ 6 a minute) ──▶ SPN2 /save ──▶ 'pending' + job id
 *   cron every 30 minutes ──▶ SPN2 /save/status ──▶ 'archived' + snapshot link
 *
 * Failures are retried up to MAX_ARCHIVE_ATTEMPTS times, then marked
 * 'failed' for an admin to try again. Rate limits don't count as attempts.
 * The database row is the source of truth: queue messages only carry an
 * evidence id, a duplicate or stale message does nothing, and the cron
 * re-sends links left 'queued' (for instance while the keys weren't set).
 *
 * Official-document PDFs are also stored in R2 the first time the consumer
 * sees them (the plan says they are "archived and stored").
 */
import { z } from "zod";

import { linkForArchiving } from "@/lib/server/normalise-url.server";
import { sha256Hex } from "@/lib/server/poster-image.server";
import type { Spn2Client } from "@/lib/server/spn2.server";

export const MAX_ARCHIVE_ATTEMPTS = 5;
/** Actor written to audit_log for changes the archiver makes. */
export const ARCHIVER_ACTOR = "system:wayback";
/** A job still pending after this long is sent again. */
const PENDING_GIVE_UP_HOURS = 24;
/** A link still 'queued' this long after it was last sent is sent again. */
const QUEUED_RESEND_MINUTES = 60;
const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

export const archiveMessageSchema = z.object({ evidenceId: z.number().int().positive() });
export type ArchiveMessage = z.infer<typeof archiveMessageSchema>;

/** The parts of a Queue binding this module uses (so tests can pass a recorder). */
export interface ArchiveQueue {
  sendBatch(messages: Iterable<MessageSendRequest<ArchiveMessage>>): Promise<unknown>;
}

interface ArchiveRow {
  id: number;
  incident_id: number;
  type: string;
  url: string | null;
  archive_status: string;
  archive_job_id: string | null;
  archive_attempts: number;
  file_key: string | null;
}

/* ---------------------------------------------------------------- sending */

/** Sends these evidence ids to the queue and notes when they were sent. */
export async function enqueueArchiving(db: D1Database, queue: ArchiveQueue, evidenceIds: readonly number[]): Promise<void> {
  if (evidenceIds.length === 0) return;
  for (let start = 0; start < evidenceIds.length; start += 100) {
    const chunk = evidenceIds.slice(start, start + 100);
    await queue.sendBatch(chunk.map((evidenceId) => ({ body: { evidenceId }, contentType: "json" as const })));
    const placeholders = chunk.map(() => "?").join(", ");
    await db
      .prepare(`UPDATE evidence SET archive_updated_at = ${NOW} WHERE archive_status = 'queued' AND id IN (${placeholders})`)
      .bind(...chunk)
      .run();
  }
}

/**
 * Sends an entry's links that are waiting for archiving. Called after an
 * entry or evidence is saved. A failure here only delays archiving (the cron
 * re-sends), so it is logged rather than shown to the person saving.
 */
export async function enqueueQueuedFor(db: D1Database, queue: ArchiveQueue, incidentId: number): Promise<void> {
  try {
    const { results } = await db
      .prepare(`SELECT id FROM evidence WHERE incident_id = ? AND archive_status = 'queued'`)
      .bind(incidentId)
      .all<{ id: number }>();
    await enqueueArchiving(
      db,
      queue,
      results.map((row) => row.id),
    );
  } catch (error) {
    console.error("Couldn't send links to the archive queue; the cron will retry.", error);
  }
}

/* --------------------------------------------------------------- consumer */

export type ArchiveOutcome =
  /** Nothing more to do for this message. `calledWayback` says whether SPN2 was asked to save. */
  | { action: "ack"; calledWayback: boolean }
  /** Put the message back on the queue after a delay. */
  | { action: "retry"; delaySeconds: number; calledWayback: boolean };

function auditStatement(db: D1Database, row: ArchiveRow, action: string, before: unknown, after: unknown, actor = ARCHIVER_ACTOR) {
  return db
    .prepare(
      `INSERT INTO audit_log (actor, action, entity, entity_id, incident_id, before, after)
       VALUES (?, ?, 'evidence', ?, ?, ?, ?)`,
    )
    .bind(actor, action, row.id, row.incident_id, JSON.stringify(before), JSON.stringify(after));
}

async function markFailed(db: D1Database, row: ArchiveRow, reason: string, attempts: number): Promise<void> {
  await db.batch([
    db
      .prepare(
        `UPDATE evidence SET archive_status = 'failed', archive_error = ?, archive_attempts = ?, archive_job_id = NULL,
                archive_updated_at = ${NOW}
         WHERE id = ?`,
      )
      .bind(reason, attempts, row.id),
    auditStatement(db, row, "archive_failed", { archiveStatus: row.archive_status }, { archiveStatus: "failed", reason }),
  ]);
}

/** Handles one queue message: asks SPN2 to save the link and records the job. */
export async function processArchiveMessage(
  db: D1Database,
  files: R2Bucket,
  spn2: Spn2Client | null,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<ArchiveOutcome> {
  const parsed = archiveMessageSchema.safeParse(body);
  if (!parsed.success) {
    console.error("Dropping a malformed archive message.", body);
    return { action: "ack", calledWayback: false };
  }

  const row = await db
    .prepare(
      `SELECT id, incident_id, type, url, archive_status, archive_job_id, archive_attempts, file_key
       FROM evidence WHERE id = ?`,
    )
    .bind(parsed.data.evidenceId)
    .first<ArchiveRow>();
  // Removed, already handled, or not a link: a stale or duplicate message.
  if (!row || row.archive_status !== "queued" || !row.url) return { action: "ack", calledWayback: false };

  if (!spn2) {
    // Production without archive.org keys: leave it queued; the cron re-sends once keys exist.
    console.warn("Wayback keys aren't set; link left in the queue.", row.id);
    return { action: "ack", calledWayback: false };
  }

  if (row.type === "document" && !row.file_key) await storeDocument(db, files, row, fetcher);

  const result = await spn2.save(linkForArchiving(row.url));
  switch (result.kind) {
    case "started":
      await db
        .prepare(
          `UPDATE evidence SET archive_status = 'pending', archive_job_id = ?, archive_attempts = archive_attempts + 1,
                  archive_error = NULL, archive_updated_at = ${NOW}
           WHERE id = ? AND archive_status = 'queued'`,
        )
        .bind(result.jobId, row.id)
        .run();
      return { action: "ack", calledWayback: true };

    case "failed":
      await markFailed(db, row, result.reason, row.archive_attempts + 1);
      return { action: "ack", calledWayback: true };

    case "retry": {
      const attempts = row.archive_attempts + (result.counts ? 1 : 0);
      if (attempts >= MAX_ARCHIVE_ATTEMPTS) {
        await markFailed(db, row, result.reason, attempts);
        return { action: "ack", calledWayback: true };
      }
      await db
        .prepare(`UPDATE evidence SET archive_error = ?, archive_attempts = ?, archive_updated_at = ${NOW} WHERE id = ?`)
        .bind(result.reason, attempts, row.id)
        .run();
      return { action: "retry", delaySeconds: result.delaySeconds, calledWayback: true };
    }
  }
}

/* ------------------------------------------------------------------- cron */

export interface CronSummary {
  checked: number;
  archived: number;
  resent: number;
  failed: number;
}

/**
 * Runs every 30 minutes: checks pending jobs, fills in snapshot links, and
 * re-sends links that are waiting.
 */
export async function runArchiveCron(
  db: D1Database,
  spn2: Spn2Client | null,
  queue: ArchiveQueue,
  { limit = 25 }: { limit?: number } = {},
): Promise<CronSummary> {
  const summary: CronSummary = { checked: 0, archived: 0, resent: 0, failed: 0 };
  if (!spn2) return summary;

  const { results: pending } = await db
    .prepare(
      `SELECT id, incident_id, type, url, archive_status, archive_job_id, archive_attempts, file_key,
              archive_updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${PENDING_GIVE_UP_HOURS} hours') AS stale
       FROM evidence WHERE archive_status = 'pending'
       ORDER BY archive_updated_at LIMIT ?`,
    )
    .bind(limit)
    .all<ArchiveRow & { stale: number }>();

  const resend: number[] = [];
  for (const row of pending) {
    summary.checked += 1;
    const status = row.archive_job_id
      ? await spn2.status(row.archive_job_id)
      : ({ kind: "retry", reason: "No job to check." } as const);

    if (status.kind === "archived") {
      await db.batch([
        db
          .prepare(
            `UPDATE evidence SET archive_status = 'archived', archive_url = ?, archived_at = ${NOW}, archive_error = NULL,
                    archive_updated_at = ${NOW}
             WHERE id = ? AND archive_status = 'pending'`,
          )
          .bind(status.snapshotUrl, row.id),
        auditStatement(db, row, "archived", { archiveStatus: "pending" }, { archiveStatus: "archived", archiveUrl: status.snapshotUrl }),
      ]);
      summary.archived += 1;
      continue;
    }

    if (status.kind === "failed") {
      await markFailed(db, row, status.reason, row.archive_attempts);
      summary.failed += 1;
      continue;
    }

    const reason = status.kind === "retry" ? status.reason : "The Wayback Machine didn't finish the capture.";
    if (status.kind === "pending" && !row.stale) continue;
    if (row.archive_attempts >= MAX_ARCHIVE_ATTEMPTS) {
      await markFailed(db, row, reason, row.archive_attempts);
      summary.failed += 1;
      continue;
    }
    await db
      .prepare(
        `UPDATE evidence SET archive_status = 'queued', archive_job_id = NULL, archive_error = ?, archive_updated_at = ${NOW}
         WHERE id = ? AND archive_status = 'pending'`,
      )
      .bind(reason, row.id)
      .run();
    resend.push(row.id);
  }

  const { results: waiting } = await db
    .prepare(
      `SELECT id FROM evidence
       WHERE archive_status = 'queued'
         AND (archive_updated_at IS NULL
              OR archive_updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${QUEUED_RESEND_MINUTES} minutes'))
       ORDER BY archive_updated_at LIMIT 50`,
    )
    .all<{ id: number }>();
  resend.push(...waiting.map((row) => row.id));

  await enqueueArchiving(db, queue, resend);
  summary.resent = resend.length;
  return summary;
}

/* ------------------------------------------------------------------ admin */

export class ArchiveRetryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchiveRetryError";
  }
}

/** An admin's "Try again" on a link whose archiving failed. */
export async function retryArchive(
  db: D1Database,
  queue: ArchiveQueue,
  incidentId: number,
  evidenceId: number,
  actor: string,
): Promise<void> {
  const row = await db
    .prepare(
      `SELECT id, incident_id, type, url, archive_status, archive_job_id, archive_attempts, file_key
       FROM evidence WHERE id = ? AND incident_id = ?`,
    )
    .bind(evidenceId, incidentId)
    .first<ArchiveRow>();
  if (!row || row.type === "poster") throw new ArchiveRetryError("Unknown source.");
  if (row.archive_status !== "failed") throw new ArchiveRetryError("This link isn't waiting for a retry.");

  await db.batch([
    db
      .prepare(
        `UPDATE evidence SET archive_status = 'queued', archive_attempts = 0, archive_error = NULL, archive_job_id = NULL,
                archive_updated_at = ${NOW}
         WHERE id = ? AND archive_status = 'failed'`,
      )
      .bind(row.id),
    auditStatement(db, row, "archive_retry", { archiveStatus: "failed" }, { archiveStatus: "queued" }, actor),
  ]);
  await enqueueArchiving(db, queue, [row.id]);
}

/* -------------------------------------------------------------- documents */

async function readLimited(response: Response, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!response.body) return null;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function isPdf(bytes: Uint8Array): boolean {
  // "%PDF-" may follow a little leading junk; the spec allows it within the first 1 KB.
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

/**
 * Stores an official document's PDF in R2 at documents/<sha256>.pdf. A link
 * that isn't a PDF (a web page) is left to the Wayback copy alone. Never
 * throws: archiving goes ahead either way.
 */
export async function storeDocument(
  db: D1Database,
  files: R2Bucket,
  row: { id: number; url: string | null },
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  if (!row.url) return null;
  try {
    const response = await fetcher(row.url, {
      redirect: "follow",
      headers: { Accept: "application/pdf,*/*;q=0.5", "User-Agent": "KeralaLog-Archiver/1.0" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return null;
    const bytes = await readLimited(response, DOCUMENT_MAX_BYTES);
    if (!bytes || !isPdf(bytes)) return null;

    const hash = await sha256Hex(bytes);
    const key = `documents/${hash}.pdf`;
    await files.put(key, bytes, { httpMetadata: { contentType: "application/pdf" }, sha256: hash });
    await db.prepare(`UPDATE evidence SET file_key = ?, file_hash = ? WHERE id = ?`).bind(key, hash, row.id).run();
    return key;
  } catch (error) {
    console.warn("Couldn't store the document's PDF; archiving goes ahead.", row.id, error);
    return null;
  }
}
