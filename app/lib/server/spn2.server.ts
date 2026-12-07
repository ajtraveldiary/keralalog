/**
 * Wayback Machine Save Page Now 2 (SPN2): asks for a capture and checks on
 * it. Authenticated with an archive.org account's S3-style keys, kept only as
 * Worker secrets (WAYBACK_ACCESS_KEY, WAYBACK_SECRET_KEY).
 *
 * API: POST {base}/save with `url=…` returns `{ job_id }`; GET
 * {base}/save/status/{job_id} returns `{ status: "pending" | "success" |
 * "error", timestamp, original_url, status_ext }`.
 *
 * Without keys, `npm run dev` uses `devSpn2()`, which "archives" instantly so
 * the queue and cron can be tried locally. Production without keys archives
 * nothing: links wait in the queue until the keys are set.
 */

export type SaveResult =
  | { kind: "started"; jobId: string }
  /** Try again later. `counts` is false for rate limits, which aren't the link's fault. */
  | { kind: "retry"; reason: string; delaySeconds: number; counts: boolean }
  | { kind: "failed"; reason: string };

export type JobStatus =
  | { kind: "pending" }
  | { kind: "archived"; snapshotUrl: string }
  | { kind: "retry"; reason: string }
  | { kind: "failed"; reason: string };

export interface Spn2Client {
  /** True when this talks to the real Wayback Machine (and must respect its rate limit). */
  readonly live: boolean;
  save(url: string): Promise<SaveResult>;
  status(jobId: string): Promise<JobStatus>;
}

/** status_ext values that won't change by trying again. */
const PERMANENT_ERRORS = new Set([
  "error:invalid-url-syntax",
  "error:invalid-host-resolution",
  "error:blocked-url",
  "error:blocked",
  "error:not-found",
  "error:no-access",
  "error:unauthorized",
  "error:filesize-limit",
  "error:method-not-allowed",
  "error:ftp-access-denied",
]);

/** status_ext values that mean "slow down", not "this link is bad". */
const RATE_LIMIT_ERRORS: Record<string, number> = {
  "error:too-many-daily-captures": 6 * 3600,
  "error:user-session-limit": 120,
  "error:too-many-requests": 120,
  "error:too-many-captures": 120,
};

const ERROR_TEXT: Record<string, string> = {
  "error:invalid-url-syntax": "The Wayback Machine says the link isn't a valid address.",
  "error:invalid-host-resolution": "The Wayback Machine couldn't find the website.",
  "error:blocked-url": "The website doesn't allow the Wayback Machine to save it.",
  "error:blocked": "The website blocked the Wayback Machine.",
  "error:not-found": "The page wasn't found (404) when the Wayback Machine tried to save it.",
  "error:no-access": "The page needs a sign-in, so the Wayback Machine couldn't save it.",
  "error:unauthorized": "The page needs a sign-in, so the Wayback Machine couldn't save it.",
  "error:filesize-limit": "The file is too large for the Wayback Machine.",
  "error:too-many-daily-captures": "Today's Wayback capture limit is used up.",
};

function describe(statusExt: string | undefined, message: string | undefined): string {
  if (statusExt && ERROR_TEXT[statusExt]) return ERROR_TEXT[statusExt];
  const text = (message ?? statusExt ?? "Unknown error").toString().slice(0, 300);
  return `Wayback Machine: ${text}`;
}

const TIMESTAMP = /^\d{14}$/;

export function snapshotUrl(timestamp: string, originalUrl: string): string {
  return `https://web.archive.org/web/${timestamp}/${originalUrl}`;
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const body = (await response.json()) as unknown;
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function liveSpn2(options: {
  base: string;
  accessKey: string;
  secretKey: string;
  fetcher?: typeof fetch;
}): Spn2Client {
  const fetcher = options.fetcher ?? fetch;
  const base = options.base.replace(/\/+$/, "");
  const headers = {
    Accept: "application/json",
    Authorization: `LOW ${options.accessKey}:${options.secretKey}`,
  };

  return {
    live: true,

    async save(url) {
      let response: Response;
      try {
        response = await fetcher(`${base}/save`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ url, skip_first_archive: "1" }),
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        return { kind: "retry", reason: "Couldn't reach the Wayback Machine.", delaySeconds: 300, counts: true };
      }

      if (response.status === 429) {
        return { kind: "retry", reason: "The Wayback Machine asked us to slow down.", delaySeconds: 120, counts: false };
      }
      if (response.status === 401 || response.status === 403) {
        return { kind: "retry", reason: "The Wayback Machine refused the archive.org keys.", delaySeconds: 3600, counts: false };
      }
      if (response.status >= 500) {
        return { kind: "retry", reason: `The Wayback Machine is having trouble (${response.status}).`, delaySeconds: 600, counts: true };
      }

      const body = await readJson(response);
      if (body && typeof body.job_id === "string" && body.job_id) return { kind: "started", jobId: body.job_id };

      const statusExt = typeof body?.status_ext === "string" ? body.status_ext : undefined;
      const message = typeof body?.message === "string" ? body.message : undefined;
      if (statusExt && statusExt in RATE_LIMIT_ERRORS) {
        return { kind: "retry", reason: describe(statusExt, message), delaySeconds: RATE_LIMIT_ERRORS[statusExt], counts: false };
      }
      if (statusExt && PERMANENT_ERRORS.has(statusExt)) return { kind: "failed", reason: describe(statusExt, message) };
      return { kind: "retry", reason: describe(statusExt, message ?? `HTTP ${response.status}`), delaySeconds: 600, counts: true };
    },

    async status(jobId) {
      let response: Response;
      try {
        response = await fetcher(`${base}/save/status/${encodeURIComponent(jobId)}`, {
          headers,
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        return { kind: "pending" };
      }
      if (!response.ok) return { kind: "pending" };

      const body = await readJson(response);
      if (!body) return { kind: "pending" };

      if (body.status === "success") {
        const timestamp = typeof body.timestamp === "string" ? body.timestamp : "";
        const original = typeof body.original_url === "string" ? body.original_url : "";
        if (TIMESTAMP.test(timestamp) && /^https?:\/\//.test(original)) {
          return { kind: "archived", snapshotUrl: snapshotUrl(timestamp, original) };
        }
        return { kind: "retry", reason: "The Wayback Machine reported success without a snapshot." };
      }
      if (body.status === "error") {
        const statusExt = typeof body.status_ext === "string" ? body.status_ext : undefined;
        const message = typeof body.message === "string" ? body.message : undefined;
        if (statusExt && PERMANENT_ERRORS.has(statusExt)) return { kind: "failed", reason: describe(statusExt, message) };
        return { kind: "retry", reason: describe(statusExt, message) };
      }
      return { kind: "pending" };
    },
  };
}

const DEV_JOB_PREFIX = "dev-";

/**
 * Local stand-in: every save starts a job whose id carries the link, and
 * every status check finds it archived "now". Only ever used by `npm run dev`
 * without keys; its snapshot links don't exist on the Wayback Machine.
 */
export function devSpn2(now: () => Date = () => new Date()): Spn2Client {
  return {
    live: false,
    async save(url) {
      const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(url)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      return { kind: "started", jobId: `${DEV_JOB_PREFIX}${encoded}` };
    },
    async status(jobId) {
      if (!jobId.startsWith(DEV_JOB_PREFIX)) return { kind: "failed", reason: "Unknown local job." };
      const base64 = jobId.slice(DEV_JOB_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
      const url = new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
      const timestamp = now().toISOString().replace(/\D/g, "").slice(0, 14);
      return { kind: "archived", snapshotUrl: snapshotUrl(timestamp, url) };
    },
  };
}

/** The client for this environment, or null when production has no keys yet. */
export function spn2FromEnv(env: Env, isDev: boolean): Spn2Client | null {
  const secrets = env as unknown as Partial<Record<"WAYBACK_ACCESS_KEY" | "WAYBACK_SECRET_KEY", string>>;
  const accessKey = secrets.WAYBACK_ACCESS_KEY?.trim();
  const secretKey = secrets.WAYBACK_SECRET_KEY?.trim();
  if (accessKey && secretKey) {
    return liveSpn2({ base: env.WAYBACK_API_BASE || "https://web.archive.org", accessKey, secretKey });
  }
  return isDev ? devSpn2() : null;
}
