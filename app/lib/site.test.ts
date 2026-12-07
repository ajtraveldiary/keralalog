import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { pageMeta, pageTitle } from "./site";

describe("pageTitle", () => {
  it("uses the name and tagline on the home page", () => {
    expect(pageTitle()).toBe("Kerala Log — where the system failed");
  });

  it("puts the page name before the site name", () => {
    expect(pageTitle("Legal")).toBe("Legal · Kerala Log");
  });
});

describe("pageMeta", () => {
  it("always includes a description", () => {
    const description = pageMeta("Legal").find((m) => "name" in m && m.name === "description");
    expect(description).toBeDefined();
  });
});

describe("Worker bindings", () => {
  it("exposes the D1 database as env.DB", async () => {
    const row = await env.DB.prepare("SELECT 1 AS one").first<{ one: number }>();
    expect(row?.one).toBe(1);
  });
});
