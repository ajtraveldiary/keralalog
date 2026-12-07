import type { ReactNode } from "react";
import { Link } from "react-router";

import type { Route } from "./+types/home";
import { formatCount, formatRupees } from "@/lib/format";
import { getDashboard, type HarmFigure, type RankedRow } from "@/lib/server/dashboard.server";
import { pageMeta } from "@/lib/site";
import { cx } from "@/utils/cx";

export function meta() {
  return pageMeta();
}

export async function loader() {
  return getDashboard();
}

/** The home page is the dashboard: figures first, no intro text (user rule in CLAUDE.md). */
export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { verifiedEntries, harm, byCategory, byDepartment, byDistrict, monthly, responseRate } = loaderData;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="dashboard-heading" className="flex flex-col gap-1">
        <h1 id="dashboard-heading" className="sr-only">
          Dashboard
        </h1>
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-display-2-semibold text-text-primary tabular-nums">
            {formatCount(verifiedEntries)}
          </span>
          <span className="text-title-3-regular text-text-secondary">
            verified {verifiedEntries === 1 ? "entry" : "entries"} since May 2026
          </span>
        </p>
      </section>

      <section aria-labelledby="harm-heading" className="flex flex-col gap-3">
        <h2 id="harm-heading" className="text-headline-semibold text-text-primary">
          Harm reported
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {harm.map((figure) => (
            <div
              key={figure.key}
              className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-primary-default px-4 py-4"
            >
              <dt className="text-body-2-medium text-text-secondary">{figure.label}</dt>
              <dd className="text-title-1-semibold text-text-primary tabular-nums">
                <FigureValue figure={figure} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="By category" id="category">
          <RankedList rows={byCategory} basePath="/categories" />
        </Panel>
        <Panel title="By department" id="department">
          <RankedList rows={byDepartment} basePath="/departments" />
        </Panel>
        <Panel title="By district" id="district">
          <RankedList rows={byDistrict} basePath="/districts" />
        </Panel>
        <Panel title="Entries by month" id="monthly">
          {monthly.length === 0 ? <NoData /> : null}
        </Panel>
        <Panel title="Government response" id="response">
          {responseRate === null ? (
            <NoData />
          ) : (
            <p className="text-title-1-semibold text-text-primary tabular-nums">
              {Math.round(responseRate * 100)}%
              <span className="ms-2 text-body-regular text-text-secondary">with a reported action</span>
            </p>
          )}
        </Panel>
        <Panel title="Latest entries" id="latest">
          <NoData />
        </Panel>
      </div>
    </div>
  );
}

function FigureValue({ figure }: { figure: HarmFigure }) {
  if (figure.value === null) {
    return (
      <>
        <span aria-hidden>—</span>
        <span className="sr-only">No data yet</span>
      </>
    );
  }
  if (figure.format === "rupees") return formatRupees(figure.value);
  return formatCount(figure.value);
}

function Panel({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  const headingId = `${id}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-h-40 flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5"
    >
      <h2 id={headingId} className="text-headline-semibold text-text-primary">
        {title}
      </h2>
      {children}
    </section>
  );
}

function RankedList({ rows, basePath }: { rows: RankedRow[]; basePath: string }) {
  if (rows.length === 0) return <NoData />;
  return (
    <ol className="flex flex-col">
      {rows.map((row) => (
        <li key={row.slug} className="border-t border-separator-border first:border-t-0">
          <Link
            to={`${basePath}/${row.slug}`}
            className={cx(
              "flex items-baseline justify-between gap-4 rounded-md py-2 text-body-regular text-text-primary outline-none",
              "hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring",
            )}
          >
            <span>{row.name}</span>
            <span className="text-body-medium tabular-nums">{formatCount(row.count)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function NoData() {
  return (
    <p className="flex flex-1 items-center justify-center rounded-2xl bg-background-secondary-default text-body-2-regular text-text-tertiary">
      No data yet
    </p>
  );
}
