/**
 * One official figure over time, one line per publisher (build plan step 6).
 * Lazy-loaded on the client by StateFinanceFigures; the table beside it
 * holds every value, so the chart is decorative to assistive technology.
 *
 * Marks follow the dataviz skill: 2px lines, 8px dots with a 2px surface
 * ring, hairline horizontal grid, one y-axis, a crosshair tooltip listing
 * every publisher at the hovered date, and a legend (publishers' figures are
 * often close together, so their end labels would collide).
 */
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { CHART_INK, ChartFrame, ChartLegend, ChartTooltipBox, seriesFor } from "@/components/base/chart/chart";
import { formatDate, formatIndicatorValue } from "@/lib/format";
import type { PublicIndicator } from "@/lib/server/indicators.server";

const yearFormat = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

function compactValue(value: number, unit: string): string {
  if (unit === "rupees_crore") {
    return value >= 100_000 ? `₹${(value / 100_000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}L cr` : `₹${value.toLocaleString("en-IN")} cr`;
  }
  return formatIndicatorValue(value, unit);
}

export default function IndicatorChart({ indicator }: { indicator: PublicIndicator }) {
  const series = seriesFor(indicator.publishers);
  const data = indicator.rows.map((row) => {
    const point: Record<string, number | string> = { time: Date.parse(`${row.asOf}T00:00:00Z`), asOf: row.asOf };
    for (const item of series) {
      const reading = row.readings.find((candidate) => candidate.publisher === item.name);
      if (reading) point[item.key] = reading.value;
    }
    return point;
  });

  return (
    <div className="flex flex-col gap-3" aria-hidden>
      <ChartLegend series={series} />
      <ChartFrame>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke={CHART_INK.grid} strokeWidth={1} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(time: number) => yearFormat.format(new Date(time))}
              tick={{ fill: CHART_INK.axis }}
              tickLine={false}
              axisLine={{ stroke: CHART_INK.grid }}
              minTickGap={24}
              tickMargin={8}
              padding={{ left: 16, right: 16 }}
            />
            <YAxis
              width={72}
              domain={["auto", "auto"]}
              tickFormatter={(value: number) => compactValue(value, indicator.unit)}
              tick={{ fill: CHART_INK.axis }}
              tickLine={false}
              axisLine={false}
              tickMargin={4}
            />
            <Tooltip
              cursor={{ stroke: CHART_INK.cursor, strokeWidth: 1 }}
              isAnimationActive={false}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as { asOf?: string } | undefined;
                if (!active || !point?.asOf) return null;
                const rows = series
                  .filter((item) => typeof (point as Record<string, unknown>)[item.key] === "number")
                  .map((item) => ({
                    name: item.name,
                    color: item.color,
                    value: formatIndicatorValue((point as Record<string, number>)[item.key], indicator.unit),
                  }));
                return <ChartTooltipBox title={formatDate(point.asOf)} rows={rows} />;
              }}
            />
            {series.map((item) => (
              <Line
                key={item.key}
                dataKey={item.key}
                name={item.name}
                type="linear"
                stroke={item.color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                connectNulls
                isAnimationActive={false}
                dot={{ r: 4, fill: item.color, stroke: CHART_INK.surface, strokeWidth: 2 }}
                activeDot={{ r: 5, fill: item.color, stroke: CHART_INK.surface, strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>
    </div>
  );
}
