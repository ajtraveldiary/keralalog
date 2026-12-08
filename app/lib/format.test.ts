import { describe, expect, it } from "vitest";
import { formatCount, formatDate, formatIndicatorValue, formatRupees } from "./format";

describe("formatDate", () => {
  it("writes ISO dates and timestamps as day, short month and year", () => {
    expect(formatDate("2026-11-18")).toBe("18 Nov 2026");
    expect(formatDate("2026-05-02T23:10:00.000Z")).toBe("2 May 2026");
  });
});

describe("formatCount", () => {
  it("uses Indian digit grouping", () => {
    expect(formatCount(1234567)).toBe("12,34,567");
  });
});

describe("formatRupees", () => {
  it("writes crore amounts in crore", () => {
    expect(formatRupees(1_600_000_000)).toBe("₹160 crore");
    expect(formatRupees(12_500_000)).toBe("₹1.3 crore");
  });

  it("writes lakh amounts in lakh", () => {
    expect(formatRupees(2_100_000)).toBe("₹21 lakh");
  });

  it("writes smaller amounts in full", () => {
    expect(formatRupees(45_000)).toBe("₹45,000");
  });
});

describe("formatIndicatorValue", () => {
  it("writes ₹ crore figures in crore, and in lakh crore from one lakh crore up", () => {
    expect(formatIndicatorValue(2350, "rupees_crore")).toBe("₹2,350 crore");
    expect(formatIndicatorValue(450_000, "rupees_crore")).toBe("₹4.5 lakh crore");
  });

  it("writes percentages and megawatts with their unit", () => {
    expect(formatIndicatorValue(37.84, "percent")).toBe("37.84%");
    expect(formatIndicatorValue(1200, "megawatts")).toBe("1,200 MW");
  });
});
