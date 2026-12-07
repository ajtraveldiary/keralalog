import { describe, expect, it } from "vitest";

import { devSpn2, liveSpn2 } from "./spn2.server";

function fakeFetch(respond: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    calls.push({ url, init });
    return respond(url, init);
  }) as typeof fetch;
  return { fetcher, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const client = (respond: (url: string, init?: RequestInit) => Response) => {
  const fake = fakeFetch(respond);
  return { spn2: liveSpn2({ base: "https://web.archive.org", accessKey: "ACCESS", secretKey: "SECRET", fetcher: fake.fetcher }), calls: fake.calls };
};

describe("liveSpn2.save", () => {
  it("posts the link with the account's keys and returns the job id", async () => {
    const { spn2, calls } = client(() => json({ url: "https://example.com/a", job_id: "spn2-abc" }));
    expect(await spn2.save("https://example.com/a")).toEqual({ kind: "started", jobId: "spn2-abc" });

    expect(calls[0].url).toBe("https://web.archive.org/save");
    expect(calls[0].init?.method).toBe("POST");
    expect(new Headers(calls[0].init?.headers).get("Authorization")).toBe("LOW ACCESS:SECRET");
    expect(String(calls[0].init?.body)).toContain("url=https%3A%2F%2Fexample.com%2Fa");
  });

  it("treats 429 and capture limits as slow-downs that don't count against the link", async () => {
    expect(await client(() => new Response("", { status: 429 })).spn2.save("https://example.com/a")).toMatchObject({
      kind: "retry",
      counts: false,
    });
    expect(
      await client(() => json({ status: "error", status_ext: "error:user-session-limit" })).spn2.save("https://example.com/a"),
    ).toMatchObject({ kind: "retry", counts: false });
  });

  it("gives up at once on errors that retrying won't fix", async () => {
    const result = await client(() => json({ status: "error", status_ext: "error:blocked-url", message: "Blocked" })).spn2.save(
      "https://example.com/a",
    );
    expect(result).toMatchObject({ kind: "failed" });
  });

  it("retries server errors and unreadable answers, counting them", async () => {
    expect(await client(() => new Response("oops", { status: 502 })).spn2.save("https://example.com/a")).toMatchObject({
      kind: "retry",
      counts: true,
    });
    expect(await client(() => new Response("<html>", { status: 200 })).spn2.save("https://example.com/a")).toMatchObject({
      kind: "retry",
      counts: true,
    });
  });
});

describe("liveSpn2.status", () => {
  it("builds the snapshot link from a finished job", async () => {
    const { spn2, calls } = client(() =>
      json({ status: "success", timestamp: "20261207101500", original_url: "https://example.com/a" }),
    );
    expect(await spn2.status("spn2-abc")).toEqual({
      kind: "archived",
      snapshotUrl: "https://web.archive.org/web/20261207101500/https://example.com/a",
    });
    expect(calls[0].url).toBe("https://web.archive.org/save/status/spn2-abc");
  });

  it("reports pending jobs, and treats an unreachable status check as still pending", async () => {
    expect(await client(() => json({ status: "pending" })).spn2.status("spn2-abc")).toEqual({ kind: "pending" });
    expect(await client(() => new Response("", { status: 503 })).spn2.status("spn2-abc")).toEqual({ kind: "pending" });
  });

  it("separates failed captures worth retrying from permanent ones", async () => {
    expect(await client(() => json({ status: "error", status_ext: "error:not-found" })).spn2.status("j")).toMatchObject({
      kind: "failed",
    });
    expect(await client(() => json({ status: "error", status_ext: "error:soft-time-limit-exceeded" })).spn2.status("j")).toMatchObject({
      kind: "retry",
    });
  });
});

describe("devSpn2", () => {
  it("archives instantly, keeping the link (including non-Latin text) in the job id", async () => {
    const spn2 = devSpn2(() => new Date("2026-12-07T10:15:00Z"));
    const link = "https://example.com/വാർത്ത?id=1";
    const started = await spn2.save(link);
    expect(started.kind).toBe("started");
    const status = await spn2.status(started.kind === "started" ? started.jobId : "");
    expect(status).toEqual({ kind: "archived", snapshotUrl: `https://web.archive.org/web/20261207101500/${link}` });
    expect(spn2.live).toBe(false);
  });
});
