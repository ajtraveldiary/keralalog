import { createRequestHandler } from "react-router";

import { processArchiveMessage, runArchiveCron, type ArchiveMessage } from "../app/lib/server/archive.server";
import { spn2FromEnv } from "../app/lib/server/spn2.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

/**
 * SPN2 allows roughly 6 authenticated captures a minute. The consumer runs
 * one message at a time (max_concurrency 1, max_batch_size 1), so waiting
 * this long after each capture request keeps it under the limit.
 */
const WAYBACK_SPACING_MS = 10_000;

export default {
  async fetch(request) {
    return requestHandler(request);
  },

  /** wayback-archive queue: one link per message (app/lib/server/archive.server.ts). */
  async queue(batch, env) {
    const spn2 = spn2FromEnv(env, import.meta.env.DEV);
    for (const message of batch.messages) {
      try {
        const outcome = await processArchiveMessage(env.DB, env.FILES, spn2, message.body);
        if (outcome.action === "retry") message.retry({ delaySeconds: outcome.delaySeconds });
        else message.ack();
        if (outcome.calledWayback && spn2?.live) await new Promise((resolve) => setTimeout(resolve, WAYBACK_SPACING_MS));
      } catch (error) {
        console.error("Archive message failed; it will be retried.", error);
        message.retry({ delaySeconds: 300 });
      }
    }
  },

  /** Every 30 minutes: fill in snapshot links and re-send waiting links. */
  async scheduled(_controller, env) {
    const summary = await runArchiveCron(env.DB, spn2FromEnv(env, import.meta.env.DEV), env.ARCHIVE_QUEUE);
    console.log("Wayback cron", JSON.stringify(summary));
  },
} satisfies ExportedHandler<Env, ArchiveMessage>;
