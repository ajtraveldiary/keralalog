/**
 * The Debt & State Finances page's own view (build plan step 6): official
 * figures over time, every publisher's reading side by side (the white paper
 * and the previous government's accounts often disagree), each with its
 * document and archived copy; then the entries tagged "fiscal stress", the
 * effects on people. The tables carry every value; the chart is drawn on the
 * client, after load, as an extra.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";

import { MAX_SERIES } from "@/components/base/chart/chart";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { Panel } from "@/components/site/category-section";
import { EntryCard } from "@/components/site/entry-card";
import { formatCount, formatDate } from "@/lib/format";
import type { PublicIndicator } from "@/lib/server/indicators.server";
import type { PublicEntryCard } from "@/lib/server/public-queries.server";
import { cx } from "@/utils/cx";

const IndicatorChart = lazy(() => import("@/components/site/indicator-chart"));

const SMALL_LINK =
  "rounded-sm text-caption-1-medium text-text-secondary underline underline-offset-2 outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export function StateFinanceFigures({
  figures,
  fiscalStress,
}: {
  figures: PublicIndicator[];
  fiscalStress: { total: number; latest: PublicEntryCard[] };
}) {
  return (
    <div className="flex flex-col gap-3">
      {figures.length === 0 ? (
        <Panel id="figures" title="Official figures">
          <p className="rounded-2xl bg-background-secondary-default p-4 text-body-2-regular text-text-tertiary">No figures recorded yet.</p>
        </Panel>
      ) : (
        figures.map((indicator) => <IndicatorPanel key={indicator.slug} indicator={indicator} />)
      )}

      <Panel id="fiscal-stress" title="Effects on people">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-title-1-semibold text-text-primary tabular-nums">{formatCount(fiscalStress.total)}</span>
          <span className="text-body-regular text-text-secondary">
            {fiscalStress.total === 1 ? "entry" : "entries"} tagged fiscal stress: late salaries or pensions, arrears, unpaid
            contractors, stalled projects
          </span>
        </p>
        {fiscalStress.latest.length > 0 ? (
          <>
            <ul className="grid gap-3 md:grid-cols-2">
              {fiscalStress.latest.map((entry) => (
                <li key={entry.id} className="flex">
                  <EntryCard entry={entry} headingLevel={3} />
                </li>
              ))}
            </ul>
            {fiscalStress.total > fiscalStress.latest.length ? (
              <Link to="/search?tag=fiscal-stress" className={cx(SMALL_LINK, "w-fit text-body-2-medium")}>
                All {formatCount(fiscalStress.total)} entries
              </Link>
            ) : null}
          </>
        ) : null}
      </Panel>
    </div>
  );
}

function IndicatorPanel({ indicator }: { indicator: PublicIndicator }) {
  const charted = indicator.rows.length >= 2;
  return (
    <Panel id={`figure-${indicator.slug}`} title={indicator.nameEn} note={indicator.description ?? undefined}>
      {indicator.nameMl ? (
        <p lang="ml" className="-mt-2 text-body-2-regular text-text-secondary">
          {indicator.nameMl}
        </p>
      ) : null}
      {charted ? <ClientChart indicator={indicator} /> : null}
      {indicator.publishers.length > MAX_SERIES && charted ? (
        <p className="text-caption-1-regular text-text-secondary">
          The chart shows the first {MAX_SERIES} publishers; the table has all of them.
        </p>
      ) : null}
      <Table aria-label={`${indicator.nameEn}: readings by date and publisher`} size="sm">
        <TableHeader>
          <TableColumn isRowHeader>As of</TableColumn>
          {indicator.publishers.map((publisher) => (
            <TableColumn key={publisher}>{publisher}</TableColumn>
          ))}
        </TableHeader>
        <TableBody items={indicator.rows.map((row) => ({ ...row, id: row.asOf }))}>
          {(row) => (
            <TableRow id={row.id}>
              {[
                <TableCell key="date">
                  <time dateTime={row.asOf} className="whitespace-nowrap tabular-nums">
                    {formatDate(row.asOf)}
                  </time>
                  {row.periodLabel ? <span className="block text-caption-1-regular text-text-secondary">{row.periodLabel}</span> : null}
                  {row.publishersDiffer ? <span className="block text-caption-1-medium text-text-secondary">Publishers differ</span> : null}
                </TableCell>,
                ...indicator.publishers.map((publisher) => {
                  const reading = row.readings.find((candidate) => candidate.publisher === publisher);
                  return (
                    <TableCell key={publisher}>
                      {reading ? (
                        <span className="flex flex-col gap-0.5">
                          <span className="whitespace-nowrap text-body-medium tabular-nums">{reading.text}</span>
                          {reading.note ? <span className="text-caption-1-regular text-text-secondary">{reading.note}</span> : null}
                          <span className="flex flex-wrap gap-x-3">
                            <a href={reading.sourceUrl} rel="noopener noreferrer" className={SMALL_LINK} title={reading.sourceTitle ?? undefined}>
                              Source
                            </a>
                            {reading.archiveUrl ? (
                              <a href={reading.archiveUrl} rel="noopener noreferrer" className={SMALL_LINK}>
                                Archived copy
                              </a>
                            ) : null}
                            {reading.fileUrl ? (
                              <a href={reading.fileUrl} className={SMALL_LINK}>
                                Stored PDF
                              </a>
                            ) : null}
                          </span>
                        </span>
                      ) : (
                        <span className="text-text-tertiary">
                          <span aria-hidden>—</span>
                          <span className="sr-only">No figure</span>
                        </span>
                      )}
                    </TableCell>
                  );
                }),
              ]}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Panel>
  );
}

/** Draws the chart only in the browser, after the page has loaded; a skeleton holds its place. */
function ClientChart({ indicator }: { indicator: PublicIndicator }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const placeholder = <Skeleton className="h-72 w-full" />;
  return (
    <div aria-busy={!mounted} className="min-h-72">
      {mounted ? (
        <Suspense fallback={placeholder}>
          <IndicatorChart indicator={indicator} />
        </Suspense>
      ) : (
        placeholder
      )}
    </div>
  );
}
