import { describe, expect, it } from "vitest";
import { formatCount, formatRupees } from "./format";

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
