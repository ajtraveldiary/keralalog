/**
 * Figures for the dashboard on the home page.
 *
 * Every figure will be a query over verified, non-retracted entries, counted
 * once by primary category (project plan, Dashboard). The entry tables arrive
 * in build plan step 1 and the queries in step 7; until then this returns the
 * dashboard's shape with no data, so the page shows empty figures rather than
 * zeros that could read as "nothing happened".
 */

export type HarmFormat = "count" | "rupees" | "months";

export interface HarmFigure {
  key: "deaths" | "injuries" | "people_affected" | "rupees_lost" | "rupees_pending" | "months_delayed";
  label: string;
  format: HarmFormat;
  /** null when there are no verified entries to total. */
  value: number | null;
}

export interface RankedRow {
  /** Category, department or district slug, for linking to its page. */
  slug: string;
  name: string;
  count: number;
}

export interface MonthCount {
  /** "2026-05" */
  month: string;
  count: number;
}

export interface DashboardData {
  verifiedEntries: number;
  harm: HarmFigure[];
  byCategory: RankedRow[];
  byDepartment: RankedRow[];
  byDistrict: RankedRow[];
  monthly: MonthCount[];
  /** Share of entries with a reported government action, 0–1; null with no entries. */
  responseRate: number | null;
}

const HARM_FIGURES: Omit<HarmFigure, "value">[] = [
  { key: "deaths", label: "Deaths", format: "count" },
  { key: "injuries", label: "Injuries", format: "count" },
  { key: "people_affected", label: "People affected", format: "count" },
  { key: "rupees_lost", label: "Lost or misused", format: "rupees" },
  { key: "rupees_pending", label: "Pending or owed", format: "rupees" },
  { key: "months_delayed", label: "Months delayed", format: "months" },
];

export async function getDashboard(): Promise<DashboardData> {
  return {
    verifiedEntries: 0,
    harm: HARM_FIGURES.map((figure) => ({ ...figure, value: null })),
    byCategory: [],
    byDepartment: [],
    byDistrict: [],
    monthly: [],
    responseRate: null,
  };
}
