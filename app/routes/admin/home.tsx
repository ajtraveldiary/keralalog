import { Link } from "react-router";
import { env } from "cloudflare:workers";
import { RiAddLine } from "@remixicon/react";

import type { Route } from "./+types/home";
import { StatusChip } from "@/components/admin/status-chip";
import { buttonStyles } from "@/components/base/buttons/button";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { ENTRY_TYPES, WORKFLOW_STATUSES, WORKFLOW_STATUS_VALUES, type WorkflowStatus } from "@/lib/entry-vocabulary";
import { countEntriesByStatus, listEntries } from "@/lib/server/entries.server";
import { pageMeta } from "@/lib/site";
import { cx } from "@/utils/cx";

export function meta() {
  return pageMeta("Entries");
}

export async function loader({ request }: Route.LoaderArgs) {
  const statusParam = new URL(request.url).searchParams.get("status");
  const status = WORKFLOW_STATUS_VALUES.find((value) => value === statusParam) ?? null;
  const [entries, counts] = await Promise.all([listEntries(env.DB, status), countEntriesByStatus(env.DB)]);
  return { entries, counts, status };
}

export default function AdminHome({ loaderData }: Route.ComponentProps) {
  const { entries, counts, status } = loaderData;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-display-4-semibold text-text-primary">Entries</h1>
        <Link to="/admin/entries/new" className={cx(buttonStyles.base, buttonStyles.size.medium, buttonStyles.variant.primary)}>
          <RiAddLine aria-hidden className={buttonStyles.icon.medium} />
          <span className={buttonStyles.label.medium}>Add entry</span>
        </Link>
      </div>

      <nav aria-label="Filter by status">
        <ul className="flex flex-wrap gap-2">
          <StatusFilter to="/admin" label="All" count={total} isActive={status === null} />
          {WORKFLOW_STATUSES.map((option) => (
            <StatusFilter
              key={option.value}
              to={`/admin?status=${option.value}`}
              label={option.label}
              count={counts[option.value]}
              isActive={status === option.value}
            />
          ))}
        </ul>
      </nav>

      {entries.length === 0 ? (
        <p className="rounded-3xl bg-background-secondary-default p-8 text-center text-body-regular text-text-secondary">
          {status ? "No entries with this status." : "No entries yet."}
        </p>
      ) : (
        <Table aria-label="Entries" size="sm">
          <TableHeader>
            <TableColumn isRowHeader>Headline</TableColumn>
            <TableColumn>Status</TableColumn>
            <TableColumn>Type</TableColumn>
            <TableColumn>Incident date</TableColumn>
            <TableColumn>Sources</TableColumn>
          </TableHeader>
          <TableBody items={entries}>
            {(entry) => (
              <TableRow id={entry.id}>
                <TableCell>
                  <span className="flex flex-col">
                    <Link
                      to={`/admin/entries/${entry.id}`}
                      className="rounded-sm text-body-medium text-text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                    >
                      {entry.headline}
                    </Link>
                    {entry.primaryCategory ? (
                      <span className="text-caption-1-regular text-text-secondary">{entry.primaryCategory}</span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="flex flex-col items-start gap-1">
                    <StatusChip status={entry.status as WorkflowStatus} />
                    {entry.status === "verified" ? (
                      <span className="text-caption-1-regular text-text-secondary">
                        {entry.archivedPrimaryEvidence > 0 ? "Public (Verified)" : "Waiting for archive"}
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>{ENTRY_TYPES.find((type) => type.value === entry.entryType)?.label}</TableCell>
                <TableCell>
                  <span className="tabular-nums">{entry.incidentDate ?? "—"}</span>
                </TableCell>
                <TableCell>
                  <span className="tabular-nums">
                    {entry.primaryEvidence} primary
                    {entry.supportingEvidence > 0 ? `, ${entry.supportingEvidence} supporting` : ""}
                  </span>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function StatusFilter({ to, label, count, isActive }: { to: string; label: string; count: number; isActive: boolean }) {
  return (
    <li>
      <Link
        to={to}
        aria-current={isActive ? "page" : undefined}
        className={cx(
          "flex items-center gap-2 rounded-full border px-3 py-1.5 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          isActive
            ? "border-border-button-hover bg-background-secondary-default text-text-primary"
            : "border-border-button-default text-text-secondary hover:bg-background-primary-hover hover:text-text-primary",
        )}
      >
        {label}
        <span className="tabular-nums text-text-secondary">{count}</span>
      </Link>
    </li>
  );
}
