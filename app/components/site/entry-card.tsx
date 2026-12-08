import { Link } from "react-router";

import { Chip } from "@/components/base/badges/chip";
import { formatDate } from "@/lib/format";
import type { PublicEntryCard } from "@/lib/server/public-queries.server";
import type { StandingFlag } from "@/lib/standing";
import { cx } from "@/utils/cx";

/** Labels that change how an entry should be read: shown on cards and the entry page. */
export function EntryFlags({
  accuracy,
  politicalAllegation,
  standing = [],
  fiscalStress = false,
  className,
}: {
  accuracy: string;
  politicalAllegation: boolean;
  /** "Alleged" wording or a court's decision, for corruption and favouritism entries. */
  standing?: readonly StandingFlag[];
  fiscalStress?: boolean;
  className?: string;
}) {
  const flags: { label: string; color: "rose" | "yellow" | "cyan" | "soft" }[] = [];
  if (accuracy === "retracted") flags.push({ label: "Retracted", color: "rose" });
  if (accuracy === "disputed") flags.push({ label: "Disputed by government", color: "yellow" });
  if (accuracy === "corrected") flags.push({ label: "Corrected", color: "cyan" });
  if (politicalAllegation) flags.push({ label: "Allegation", color: "yellow" });
  for (const flag of standing) flags.push({ label: flag.label, color: flag.tone === "alleged" ? "yellow" : "soft" });
  if (fiscalStress) flags.push({ label: "Fiscal stress", color: "soft" });
  if (flags.length === 0) return null;
  return (
    <span className={cx("flex flex-wrap gap-1.5", className)}>
      {flags.map((flag) => (
        <Chip key={flag.label} variant="caption" color={flag.color}>
          {flag.label}
        </Chip>
      ))}
    </span>
  );
}

/** Where an entry happened, short: "Kollam, Alappuzha" or "Statewide". */
export function placeLine(statewide: boolean, districts: readonly string[]): string | null {
  if (statewide) return "Statewide";
  return districts.length > 0 ? districts.join(", ") : null;
}

/**
 * One verified entry in a list. Plain markup (no client JS): the headline is
 * the link, and the whole card shows the hover state.
 */
export function EntryCard({ entry, headingLevel = 2 }: { entry: PublicEntryCard; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const place = placeLine(entry.statewide, entry.districts);
  return (
    <article
      className={cx(
        "relative flex w-full flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-5",
        "transition-colors duration-150 has-[a:hover]:border-border-button-hover has-[a:hover]:bg-background-primary-hover",
        entry.accuracy === "retracted" && "bg-background-secondary-default",
      )}
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption-1-medium text-text-secondary">
        {entry.primaryCategory ? (
          <Chip variant="caption" color="soft">
            {entry.primaryCategory.nameEn}
          </Chip>
        ) : null}
        {entry.date ? (
          <time dateTime={entry.date} className="tabular-nums">
            {formatDate(entry.date)}
          </time>
        ) : null}
        {place ? <span>{place}</span> : null}
        <span>{entry.entryTypeLabel}</span>
      </p>
      <Heading className="text-headline-semibold text-pretty text-text-primary">
        <Link
          to={entry.path}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-2 focus-visible:after:ring-border-focus-ring"
        >
          {entry.headline}
        </Link>
      </Heading>
      {entry.summary ? <p className="line-clamp-2 text-body-regular text-text-secondary">{entry.summary}</p> : null}
      <EntryFlags
        accuracy={entry.accuracy}
        politicalAllegation={entry.politicalAllegation}
        standing={entry.standing}
        fiscalStress={entry.fiscalStress}
      />
    </article>
  );
}
