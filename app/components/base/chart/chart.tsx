/**
 * Chart wrapper for Recharts (build plan decisions table): the series
 * colours, the tooltip and the legend, styled with BoardUI tokens so every
 * chart on the site reads as one system in light and dark mode. Written for
 * this project, after the shape of shadcn/ui's chart.tsx (no code copied).
 *
 * Series colours follow a fixed order and are never cycled. The order was
 * checked with the dataviz skill's validator (colour-blind separation,
 * lightness band, normal-vision floor) against the light and dark surfaces:
 * chart-4-active, chart-3-active, chart-5-active pass as a set of three. A
 * chart needing more series than this is split, not recoloured.
 *
 * Charts are client-only and lazy-loaded; the figures they draw are always
 * on the page as text or a table too, so nothing depends on the chart.
 */
import type { ReactNode } from "react";

import { cx } from "@/utils/cx";

export const SERIES_COLORS = [
  "var(--color-chart-4-active)",
  "var(--color-chart-3-active)",
  "var(--color-chart-5-active)",
] as const;

export const MAX_SERIES = SERIES_COLORS.length;

/** Recharts reads colours as plain strings; these resolve through the theme, so dark mode follows. */
export const CHART_INK = {
  grid: "var(--color-separator-border)",
  axis: "var(--color-text-secondary)",
  cursor: "var(--color-chart-cursor)",
  surface: "var(--color-background-primary-default)",
} as const;

export interface Series {
  key: string;
  name: string;
  color: string;
}

/** Pairs each series name with its colour, in the fixed order. */
export function seriesFor(names: readonly string[]): Series[] {
  return names.slice(0, MAX_SERIES).map((name, index) => ({ key: `s${index}`, name, color: SERIES_COLORS[index] }));
}

/** The box a chart draws in: fixed height so nothing shifts when it loads. */
export function ChartFrame({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("h-64 w-full text-caption-1-regular", className)}>{children}</div>;
}

/** Legend for two or more series: a short line key in the series colour, the name in text ink. */
export function ChartLegend({ series }: { series: readonly Series[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-2-regular text-text-secondary">
      {series.map((item) => (
        <li key={item.key} className="flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ backgroundColor: item.color }} />
          {item.name}
        </li>
      ))}
    </ul>
  );
}

export interface TooltipRow {
  name: string;
  color: string;
  value: string;
}

/** One tooltip for every series at the hovered point: values lead, names follow. */
export function ChartTooltipBox({ title, rows }: { title: string; rows: readonly TooltipRow[] }) {
  return (
    <div className="flex min-w-40 flex-col gap-1.5 rounded-xl border border-border-button-default bg-background-primary-default px-3 py-2 shadow-lg">
      <p className="text-caption-1-medium text-text-secondary">{title}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
            <span className="text-body-2-semibold text-text-primary tabular-nums">{row.value}</span>
            <span className="text-caption-1-regular text-text-secondary">{row.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
