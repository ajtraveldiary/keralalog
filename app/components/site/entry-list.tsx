import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { Pagination } from "@/components/base/pagination/pagination";
import { EntryCard } from "@/components/site/entry-card";
import { formatCount } from "@/lib/format";
import type { EntryPage } from "@/lib/server/public-queries.server";

/**
 * A page of entry cards with a count above and page links below. Page links
 * keep the current address's other search parameters (filters, query).
 */
export function EntryList({
  result,
  empty,
  label = "Entries",
  headingLevel = 2,
}: {
  result: EntryPage;
  empty: ReactNode;
  label?: string;
  /** 3 when the list sits under its own h2. */
  headingLevel?: 2 | 3;
}) {
  const location = useLocation();
  const hrefFor = (page: number) => pageHref(location.pathname, location.search, page);
  if (result.total === 0) {
    return (
      <p className="rounded-3xl bg-background-secondary-default px-6 py-10 text-center text-body-regular text-text-secondary">
        {empty}
      </p>
    );
  }
  const first = (result.page - 1) * result.pageSize + 1;
  const last = first + result.entries.length - 1;
  return (
    <section aria-label={label} className="flex flex-col gap-4">
      <p className="text-body-2-medium text-text-secondary tabular-nums" aria-live="polite">
        {result.pageCount > 1
          ? `${formatCount(first)}–${formatCount(last)} of ${formatCount(result.total)} entries`
          : `${formatCount(result.total)} ${result.total === 1 ? "entry" : "entries"}`}
      </p>
      {result.entries.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {result.entries.map((entry) => (
            <li key={entry.id}>
              <EntryCard entry={entry} headingLevel={headingLevel} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-regular text-text-secondary">No entries on this page.</p>
      )}
      <Pagination page={result.page} totalPages={result.pageCount} hrefFor={hrefFor} aria-label={`${label}, pages`} />
    </section>
  );
}

/** The page number from `?page=`, 1 when it's missing or not a whole number. */
export function pageFromUrl(url: URL): number {
  const value = Number(url.searchParams.get("page"));
  return Number.isInteger(value) && value >= 1 && value <= 10_000 ? value : 1;
}

/** The address of another page of the same list, keeping its other parameters. */
export function pageHref(pathname: string, search: string, page: number): string {
  const params = new URLSearchParams(search);
  if (page <= 1) params.delete("page");
  else params.set("page", String(page));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
