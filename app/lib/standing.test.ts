import { describe, expect, it } from "vitest";

import { currentCaseStage, standingFlags } from "./standing";

describe("currentCaseStage", () => {
  it("takes the latest update's stage over the stage first reported", () => {
    expect(currentCaseStage("allegation", "chargesheet")).toBe("chargesheet");
    expect(currentCaseStage("fir", null)).toBe("fir");
  });

  it("reads an unknown or missing stage as an allegation", () => {
    expect(currentCaseStage(null, null)).toBe("allegation");
    // The seed's old single "closed" option, or anything else stored, never crashes the view.
    expect(currentCaseStage("something-else", undefined)).toBe("allegation");
  });
});

describe("standingFlags", () => {
  it("keeps a corruption case alleged until a court decides it", () => {
    expect(standingFlags({ caseStage: "allegation", favour: null })).toEqual([{ label: "Alleged", tone: "alleged" }]);
    expect(standingFlags({ caseStage: "chargesheet", favour: null })).toEqual([
      { label: "Alleged · chargesheet filed", tone: "alleged" },
    ]);
    expect(standingFlags({ caseStage: "convicted", favour: null })).toEqual([{ label: "Convicted", tone: "decided" }]);
    expect(standingFlags({ caseStage: "acquitted", favour: null })).toEqual([{ label: "Acquitted", tone: "decided" }]);
    expect(standingFlags({ caseStage: "closed", favour: null })).toEqual([
      { label: "Case closed without a verdict", tone: "decided" },
    ]);
  });

  it("keeps a favour alleged until an official finding or a court order confirms it", () => {
    expect(standingFlags({ caseStage: null, favour: { confirmedBy: null, favourType: "job_appointment" } })).toEqual([
      { label: "Alleged backdoor appointment", tone: "alleged" },
    ]);
    expect(standingFlags({ caseStage: null, favour: { confirmedBy: null, favourType: "contract" } })).toEqual([
      { label: "Alleged favour", tone: "alleged" },
    ]);
    expect(standingFlags({ caseStage: null, favour: { confirmedBy: "court_order", favourType: "contract" } })).toEqual([
      { label: "Confirmed by a court order", tone: "decided" },
    ]);
  });

  it("says nothing for an entry in neither category", () => {
    expect(standingFlags({ caseStage: null, favour: null })).toEqual([]);
  });
});
