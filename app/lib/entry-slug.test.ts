import { describe, expect, it } from "vitest";
import { entryIdFromSlug, entrySlug, headlineSlug } from "./entry-slug";

describe("entry slugs", () => {
  it("builds the address from the id and headline", () => {
    expect(entrySlug(42, "Patient dies after 6-hour wait!")).toBe("42-patient-dies-after-6-hour-wait");
    expect(entrySlug(7, "കേരളം")).toBe("7");
  });

  it("cuts long headlines at a word", () => {
    const slug = headlineSlug("word ".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
    expect(slug.endsWith("word")).toBe(true);
  });

  it("reads the id back from any slug that starts with it", () => {
    expect(entryIdFromSlug("42-old-headline")).toBe(42);
    expect(entryIdFromSlug("42")).toBe(42);
    expect(entryIdFromSlug("042-x")).toBeNull();
    expect(entryIdFromSlug("abc")).toBeNull();
  });
});
