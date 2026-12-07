/** Number formats for dashboard figures, in Indian grouping (12,34,567). */

const countFormat = new Intl.NumberFormat("en-IN");

/** 1234567 → "12,34,567". */
export function formatCount(value: number): string {
  return countFormat.format(value);
}

const CRORE = 10_000_000;
const LAKH = 100_000;

const oneDecimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

/**
 * Rupee amounts the way Kerala news reports them:
 * 160_00_00_000 → "₹160 crore", 21_00_000 → "₹21 lakh", 45_000 → "₹45,000".
 */
export function formatRupees(value: number): string {
  if (Math.abs(value) >= CRORE) return `₹${oneDecimal.format(value / CRORE)} crore`;
  if (Math.abs(value) >= LAKH) return `₹${oneDecimal.format(value / LAKH)} lakh`;
  return `₹${countFormat.format(value)}`;
}
