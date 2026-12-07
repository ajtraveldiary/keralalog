import { describe, expect, it } from "vitest";
import {
  assertCanAddEvidence,
  assertCanHoldStatus,
  assertCanRemoveEvidence,
  draftStatusFor,
  EvidenceRuleError,
} from "./evidence-rules.server";

describe("assertCanAddEvidence", () => {
  it("refuses a YouTube video on an entry with no article or document", () => {
    expect(() => assertCanAddEvidence([], ["youtube"])).toThrow(EvidenceRuleError);
  });

  it("refuses a poster on an entry with no article or document", () => {
    expect(() => assertCanAddEvidence(["youtube"], ["poster"])).toThrow(EvidenceRuleError);
  });

  it("allows a video added together with its article", () => {
    expect(() => assertCanAddEvidence([], ["article", "youtube"])).not.toThrow();
  });

  it("allows a video on an entry that already has an official document", () => {
    expect(() => assertCanAddEvidence(["document"], ["youtube"])).not.toThrow();
  });

  it("allows primary evidence on its own", () => {
    expect(() => assertCanAddEvidence([], ["article"])).not.toThrow();
    expect(() => assertCanAddEvidence([], ["document"])).not.toThrow();
  });
});

describe("assertCanRemoveEvidence", () => {
  const evidence = [
    { id: 1, type: "article" as const },
    { id: 2, type: "youtube" as const },
  ];

  it("refuses removing the last article while a video remains", () => {
    expect(() => assertCanRemoveEvidence(evidence, 1, "draft")).toThrow(EvidenceRuleError);
  });

  it("allows removing the video", () => {
    expect(() => assertCanRemoveEvidence(evidence, 2, "verified")).not.toThrow();
  });

  it("refuses removing the last article of an entry in review", () => {
    expect(() => assertCanRemoveEvidence([{ id: 1, type: "article" }], 1, "pending_review")).toThrow(EvidenceRuleError);
  });

  it("allows removing the last article of a draft", () => {
    expect(() => assertCanRemoveEvidence([{ id: 1, type: "article" }], 1, "draft")).not.toThrow();
  });
});

describe("assertCanHoldStatus", () => {
  it("keeps a YouTube-only entry out of review", () => {
    expect(() => assertCanHoldStatus("pending_review", ["youtube"])).toThrow(EvidenceRuleError);
    expect(() => assertCanHoldStatus("verified", ["poster"])).toThrow(EvidenceRuleError);
  });

  it("lets drafts exist without an article", () => {
    expect(() => assertCanHoldStatus("needs_article", [])).not.toThrow();
  });
});

describe("draftStatusFor", () => {
  it("marks a draft with no article as needing one", () => {
    expect(draftStatusFor([])).toBe("needs_article");
    expect(draftStatusFor(["article"])).toBe("draft");
  });
});
