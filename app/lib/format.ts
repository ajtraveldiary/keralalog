/** Number formats for dashboard figures, in Indian grouping (12,34,567). */

const countFormat = new Intl.NumberFormat("en-IN");

/** 1234567 → "12,34,567". */
export function formatCount(value: number): string {
  return countFormat.format(value);
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "2026-11-18" (or a full timestamp) → "18 Nov 2026". */
export function formatDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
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

const twoDecimals = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/**
 * An official figure in its unit (indicators.unit). Rupee figures are stored
 * in ₹ crore, as budget papers print them: 450000 → "₹4.5 lakh crore",
 * 2350 → "₹2,350 crore".
 */
export function formatIndicatorValue(value: number, unit: string): string {
  switch (unit) {
    case "rupees_crore":
      return Math.abs(value) >= 100_000 ? `₹${twoDecimals.format(value / 100_000)} lakh crore` : `₹${twoDecimals.format(value)} crore`;
    case "percent":
      return `${twoDecimals.format(value)}%`;
    case "megawatts":
      return `${twoDecimals.format(value)} MW`;
    default:
      return twoDecimals.format(value);
  }
}
