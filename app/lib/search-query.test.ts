import { describe, expect, it } from "vitest";
import { ftsMatchExpression, searchTerms } from "./search-query";

describe("search terms", () => {
  it("treats Kerala and Keralam, കേരളം and കേരള as the same word", () => {
    expect(searchTerms("Keralam hospital")).toEqual(["kerala", "hospital"]);
    expect(searchTerms("കേരളം")).toEqual(["കേരള"]);
  });

  it("keeps Malayalam vowel signs inside words", () => {
    expect(searchTerms("റേഷൻ കട")).toEqual(["റേഷൻ", "കട"]);
  });

  it("drops punctuation and FTS5 syntax, so a query can't be broken out of", () => {
    expect(ftsMatchExpression('ration" OR NEAR(x')).toBe('"ration"* "or"* "near"*');
    expect(ftsMatchExpression("  -- ")).toBeNull();
  });
});
