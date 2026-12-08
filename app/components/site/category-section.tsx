/**
 * The extra view on the Corruption, Favouritism & Nepotism and Wasteful
 * Spending category pages (build plan step 6), above their entry list.
 * Server-rendered plain markup: figures as text, bars as static widths, no
 * client JS. Every figure counts verified entries only, and never retracted
 * ones. Labels say "alleged" where nothing has been decided.
 */
import type { ReactNode } from "react";
import { Link } from "react-router";

import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { formatCount, formatDate, formatRupees } from "@/lib/format";
import type { BarItem, CategorySection as Section } from "@/lib/server/public-queries.server";
import { cx } from "@/utils/cx";

export function CategorySection({ section }: { section: Section }) {
  switch (section.kind) {
    case "corruption":
      return (
        <SectionShell>
          <Figures
            items={[
              { label: "Cases", value: formatCount(section.cases) },
              {
                label: section.amountsReported === section.cases ? "Amount involved" : `Amount involved (${formatCount(section.amountsReported)} cases report one)`,
                value: formatRupees(section.rupeesInvolved),
              },
            ]}
          />
          <Panel id="stages" title="Where cases stand" note="Each case at the stage it has reached. Alleged until a court decides.">
            <BarList items={section.byStep} empty="No cases yet." />
          </Panel>
        </SectionShell>
      );
    case "favouritism":
      return (
        <SectionShell>
          <Figures
            items={[
              { label: "Alleged favours", value: formatCount(section.favours - section.confirmed) },
              { label: "Confirmed by a finding or court", value: formatCount(section.confirmed) },
              { label: "Value reported", value: formatRupees(section.rupeesValue) },
            ]}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Panel id="favour-type" title="By type of favour">
              <BarList items={section.byType} empty="No favours recorded yet." />
            </Panel>
            <Panel id="favour-link" title="By the beneficiary's link">
              <BarList items={section.byLink} empty="No favours recorded yet." />
            </Panel>
          </div>
        </SectionShell>
      );
    case "wasteful":
      return (
        <SectionShell>
          <Figures
            items={[
              { label: "Items", value: formatCount(section.items) },
              { label: "Amount spent", value: formatRupees(section.rupeesSpent) },
            ]}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Panel id="spend-item" title="Spent by item">
              <BarList items={section.byItem} empty="No amounts reported yet." />
            </Panel>
            <Panel id="spend-office" title="Spent by office">
              <BarList items={section.byOffice} empty="No amounts reported yet." />
            </Panel>
          </div>
          {section.rows.length > 0 ? (
            <Panel id="spend-orders" title="Items and their sanction orders">
              <Table aria-label="Wasteful spending items and their sanction orders" size="sm">
                <TableHeader>
                  <TableColumn isRowHeader>Item</TableColumn>
                  <TableColumn>Amount</TableColumn>
                  <TableColumn>Office</TableColumn>
                  <TableColumn>Sanction order</TableColumn>
                  <TableColumn>Approved by</TableColumn>
                </TableHeader>
                <TableBody items={section.rows}>
                  {(row) => (
                    <TableRow id={row.id}>
                      <TableCell>
                        <Link to={row.path} className={cx(TEXT_LINK, "block min-w-48 whitespace-normal")}>
                          {row.item ?? row.headline}
                        </Link>
                        {row.date ? (
                          <time dateTime={row.date} className="block text-caption-1-regular text-text-secondary tabular-nums">
                            {formatDate(row.date)}
                          </time>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <span className="whitespace-nowrap tabular-nums">{row.amountText ?? "Not reported"}</span>
                      </TableCell>
                      <TableCell>{row.office ?? "Not reported"}</TableCell>
                      <TableCell>
                        <span className="block min-w-32 whitespace-normal">{row.sanctionOrder ?? "Not reported"}</span>
                      </TableCell>
                      <TableCell>
                        <span className="block min-w-32 whitespace-normal">{row.approvedBy ?? "Not reported"}</span>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Panel>
          ) : null}
        </SectionShell>
      );
  }
}

const TEXT_LINK =
  "rounded-sm text-text-primary underline decoration-separator-border underline-offset-4 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export function SectionShell({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3">{children}</div>;
}

/** Headline figures for a section, as a description list. */
export function Figures({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
          <dt className="text-body-2-medium text-text-secondary">{item.label}</dt>
          <dd className="text-title-1-semibold text-text-primary tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Panel({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  const headingId = `${id}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id={headingId} className="text-headline-semibold text-text-primary">
          {title}
        </h2>
        {note ? <p className="text-caption-1-regular text-text-secondary">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * A static horizontal bar list: label, bar, value. One series, so one colour
 * and no legend; every value is printed, so the bars only show proportion.
 * Bars are at most 16px thick with a 4px rounded end, square at the start.
 */
export function BarList({ items, empty }: { items: readonly BarItem[]; empty: string }) {
  const max = Math.max(0, ...items.map((item) => item.value));
  if (items.length === 0 || max === 0) {
    return <p className="rounded-2xl bg-background-secondary-default p-4 text-body-2-regular text-text-tertiary">{empty}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
          <span className="text-body-2-medium text-text-primary">{item.label}</span>
          <span className="order-last col-span-2 h-4 sm:order-none sm:col-span-1" aria-hidden>
            <span
              className="block h-full rounded-e-[4px] bg-chart-4-active"
              style={{ inlineSize: `${(item.value / max) * 100}%` }}
            />
          </span>
          <span className="text-end text-body-2-semibold text-text-primary tabular-nums">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}
