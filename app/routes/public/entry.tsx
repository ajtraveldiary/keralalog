import type { ReactNode } from "react";
import { data, Link, redirect } from "react-router";
import { env } from "cloudflare:workers";
import {
  RiArchiveLine,
  RiCheckboxBlankCircleLine,
  RiCheckboxCircleFill,
  RiExternalLinkLine,
  RiFilePdf2Line,
  RiRecordCircleFill,
  RiShieldCheckLine,
} from "@remixicon/react";

import type { Route } from "./+types/entry";
import { Chip } from "@/components/base/badges/chip";
import { Breadcrumb, BreadcrumbItem } from "@/components/base/breadcrumb/breadcrumb";
import { EntryFlags } from "@/components/site/entry-card";
import { PublicError } from "@/components/site/public-error";
import { entryIdFromSlug } from "@/lib/entry-slug";
import { CASE_STAGES, CASE_STEPS, EVIDENCE_TYPES, type CaseStage } from "@/lib/entry-vocabulary";
import { formatDate } from "@/lib/format";
import { nameCipherFromEnv } from "@/lib/server/name-cipher.server";
import { getPublicEntry, type PublicEvidence, type PublicFact } from "@/lib/server/public-queries.server";
import { pageMeta, PUBLIC_CACHE_CONTROL, shortDescription } from "@/lib/site";
import { cx } from "@/utils/cx";

export async function loader({ params }: Route.LoaderArgs) {
  const id = entryIdFromSlug(params.slug);
  if (id === null) throw data("Not found", { status: 404 });
  const cipher = await nameCipherFromEnv(env, import.meta.env.DEV);
  const entry = await getPublicEntry(env.DB, id, cipher);
  if (!entry) throw data("Not found", { status: 404 });
  // Old or shortened addresses move to the current one.
  if (`/entries/${params.slug}` !== entry.path) throw redirect(entry.path, 301);
  return { entry };
}

export function headers() {
  return { "Cache-Control": PUBLIC_CACHE_CONTROL };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return pageMeta("Page not found");
  const { entry } = loaderData;
  return pageMeta(entry.headline, shortDescription(entry.summaryEn));
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PublicError error={error} />;
}

const textLink =
  "rounded-sm text-text-primary underline decoration-separator-border underline-offset-4 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export default function EntryPage({ loaderData }: Route.ComponentProps) {
  const { entry } = loaderData;
  const primary = entry.categories.find((category) => category.isPrimary) ?? entry.categories[0];
  const primaryEvidence = entry.evidence.filter((item) => item.type === "article" || item.type === "document");
  const supporting = entry.evidence.filter((item) => item.type === "youtube" || item.type === "poster");
  const date = entry.incidentDate ?? entry.reportedDate;
  // "Taluk Hospital, Karunagappally" already names the place "Karunagappally".
  const place =
    entry.institution && entry.place && entry.institution.toLowerCase().includes(entry.place.toLowerCase())
      ? entry.institution
      : [entry.institution, entry.place].filter(Boolean).join(", ");

  return (
    <article className="flex flex-col gap-10" aria-labelledby="entry-heading">
      <header className="flex flex-col gap-4">
        <Breadcrumb aria-label="Breadcrumb">
          <BreadcrumbItem href="/">Dashboard</BreadcrumbItem>
          {primary ? <BreadcrumbItem href={`/categories/${primary.slug}`}>{primary.nameEn}</BreadcrumbItem> : null}
          <BreadcrumbItem current>Entry {entry.id}</BreadcrumbItem>
        </Breadcrumb>

        <p className="flex flex-wrap items-center gap-1.5">
          <Chip variant="caption" color="lime">
            <RiShieldCheckLine aria-hidden className="me-1 size-3.5" />
            Verified
          </Chip>
          <Chip variant="caption" color="soft">
            {entry.entryTypeLabel}
          </Chip>
          <EntryFlags
            accuracy={entry.accuracy}
            politicalAllegation={entry.politicalAllegation}
            standing={entry.standing}
            fiscalStress={entry.fiscalStress}
          />
        </p>

        <h1 id="entry-heading" className="max-w-4xl text-display-4-semibold text-balance text-text-primary">
          {entry.headline}
        </h1>

        <p className="flex flex-wrap gap-x-3 gap-y-1 text-body-medium text-text-secondary">
          {date ? (
            <time dateTime={date} className="tabular-nums">
              {formatDate(date)}
            </time>
          ) : null}
          {entry.statewide ? <span>Statewide</span> : null}
          {entry.districts.map((district) => (
            <Link key={district.slug} to={`/districts/${district.slug}`} className={textLink}>
              {district.nameEn}
            </Link>
          ))}
          {place ? <span>{place}</span> : null}
        </p>
      </header>

      {entry.accuracy !== "reported" ? (
        <section
          aria-labelledby="accuracy-heading"
          className={cx(
            "flex max-w-3xl flex-col gap-1 rounded-3xl border p-5",
            entry.accuracy === "retracted" ? "border-border-error-default" : "border-border-button-default",
          )}
        >
          <h2 id="accuracy-heading" className="text-headline-semibold text-text-primary">
            {entry.accuracyLabel}
          </h2>
          {entry.accuracyNote ? <p className="text-body-regular text-text-primary">{entry.accuracyNote}</p> : null}
        </section>
      ) : null}

      {entry.summaryEn || entry.summaryMl ? (
        <section aria-label="Summary" className="flex max-w-3xl flex-col gap-4">
          {entry.summaryEn ? <p className="text-title-3-regular text-pretty text-text-primary">{entry.summaryEn}</p> : null}
          {entry.summaryMl ? (
            <p lang="ml" className="text-headline-regular text-pretty text-text-secondary">
              {entry.summaryMl}
            </p>
          ) : null}
        </section>
      ) : null}

      {entry.caseStage ? (
        <Section id="case" title="Case stage">
          <CaseStages stage={entry.caseStage} />
        </Section>
      ) : null}

      {entry.harm.length > 0 ? (
        <Section id="harm" title="Harm reported">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {entry.harm.map((fact) => (
              <div
                key={fact.label}
                className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-primary-default p-4"
              >
                <dt className="text-body-2-medium text-text-secondary">{fact.label}</dt>
                <dd className="text-title-2-semibold text-text-primary tabular-nums">{fact.text}</dd>
              </div>
            ))}
          </dl>
          {entry.affectedGroups.length > 0 ? (
            <p className="text-body-regular text-text-secondary">Affected: {entry.affectedGroups.join(", ")}</p>
          ) : null}
        </Section>
      ) : null}

      <Section id="responsibility" title="Responsibility">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {entry.departments.map((department) => (
            <Fact key={department.slug} label="Department">
              <Link to={`/departments/${department.slug}`} className={textLink}>
                {department.nameEn}
              </Link>
              {department.minister ? (
                <span className="block text-body-2-regular text-text-secondary">
                  Minister in charge of the department: {department.minister}
                </span>
              ) : null}
            </Fact>
          ))}
          {entry.agencies.length > 0 ? (
            <Fact label={entry.agencies.length === 1 ? "Agency" : "Agencies"}>
              <ul className="flex flex-col gap-1">
                {entry.agencies.map((agency) => (
                  <li key={agency.name}>
                    {agency.shortName ? `${agency.name} (${agency.shortName})` : agency.name}
                    {agency.role ? <span className="block text-body-2-regular text-text-secondary">{agency.role}</span> : null}
                  </li>
                ))}
              </ul>
            </Fact>
          ) : null}
          <Fact label={entry.categories.length === 1 ? "Category" : "Categories"}>
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {entry.categories.map((category) => (
                <Link key={category.slug} to={`/categories/${category.slug}`} className={textLink}>
                  {category.nameEn}
                </Link>
              ))}
            </span>
          </Fact>
          {entry.inclusionRule ? <Fact label="Rule met">{entry.inclusionRule}</Fact> : null}
          <Fact label="Outcome">{entry.outcomeLabel}</Fact>
          {entry.causeDate ? <Fact label="Cause began">{formatDate(entry.causeDate)}</Fact> : null}
          {entry.incidentDate ? <Fact label="Happened">{formatDate(entry.incidentDate)}</Fact> : null}
          {entry.reportedDate ? <Fact label="Reported">{formatDate(entry.reportedDate)}</Fact> : null}
          {entry.typeFacts.map((fact) => (
            <FactItem key={fact.label} fact={fact} />
          ))}
        </dl>
      </Section>

      {entry.categoryFacts.map((group, index) => (
        <Section key={group.category} id={`details-${index}`} title={`${group.category} details`}>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {group.facts.map((fact) => (
              <FactItem key={fact.label} fact={fact} />
            ))}
          </dl>
        </Section>
      ))}

      {entry.backgroundNote ? (
        <Section id="background" title="Background">
          <p className="max-w-3xl text-body-regular text-text-primary">{entry.backgroundNote}</p>
        </Section>
      ) : null}

      {entry.people.length > 0 ? (
        <Section id="people" title="People">
          <ul className="flex max-w-3xl flex-col gap-2 text-body-regular text-text-primary">
            {entry.people.map((person, index) => (
              <li key={index}>
                {person.name ? (
                  <>
                    <span className="text-body-medium">{person.name}</span>, {person.description}
                    <span className="text-text-secondary">, {person.credit}</span>
                  </>
                ) : (
                  person.description
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section id="response" title="Government response">
        <p className={cx("max-w-3xl text-body-regular", entry.govtResponse ? "text-text-primary" : "text-text-secondary")}>
          {entry.govtResponse ?? "None reported."}
        </p>
      </Section>

      <Section id="sources" title="Sources">
        <ul className="flex flex-col gap-3">
          {primaryEvidence.map((item) => (
            <li key={item.id}>
              <SourceItem item={item} />
            </li>
          ))}
        </ul>
        {supporting.length > 0 ? (
          <div className="flex flex-col gap-3">
            <h3 className="text-body-medium text-text-secondary">Supporting</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {supporting.map((item) => (
                <li key={item.id}>
                  <SourceItem item={item} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      {entry.updates.length > 0 ? (
        <Section id="updates" title="Updates">
          <ol className="flex max-w-3xl flex-col border-s border-separator-border">
            {entry.updates.map((update) => (
              <li key={update.id} className="relative flex flex-col gap-1 ps-5 pb-5 last:pb-0">
                <span aria-hidden className="absolute -start-1 top-1.5 size-2 rounded-full bg-foreground-icon-tertiary" />
                <p className="flex flex-wrap gap-x-2 text-body-2-medium text-text-secondary">
                  <time dateTime={update.date} className="tabular-nums">
                    {formatDate(update.date)}
                  </time>
                  <span>{update.kindLabel}</span>
                  {update.caseStageLabel ? <span className="text-text-primary">Case stage: {update.caseStageLabel}</span> : null}
                </p>
                <p className="text-body-regular text-text-primary">{update.summaryEn}</p>
                {update.summaryMl ? (
                  <p lang="ml" className="text-body-regular text-text-secondary">
                    {update.summaryMl}
                  </p>
                ) : null}
                {update.sourceUrl ? (
                  <a href={update.sourceUrl} rel="noopener noreferrer" className={cx(textLink, "w-fit text-body-2-regular")}>
                    Source
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-separator-border pt-4 text-caption-1-regular text-text-tertiary">
        {entry.approvedAt ? (
          <span>
            Added <time dateTime={entry.approvedAt}>{formatDate(entry.approvedAt)}</time>
          </span>
        ) : null}
        <Link
          to="/legal#removal"
          className="rounded-sm underline-offset-2 outline-none hover:text-text-secondary hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          Request removal
        </Link>
      </footer>
    </article>
  );
}

/** The five steps of a corruption case, with the one it has reached marked. Plain markup. */
function CaseStages({ stage }: { stage: CaseStage }) {
  const current = CASE_STAGES.find((option) => option.value === stage) ?? CASE_STAGES[0];
  return (
    <ol className="flex max-w-3xl flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
      {CASE_STEPS.map(({ step, label }) => {
        const isCurrent = step === current.step;
        const reached = step <= current.step;
        const Icon = isCurrent ? RiRecordCircleFill : reached ? RiCheckboxCircleFill : RiCheckboxBlankCircleLine;
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={cx(
              "flex items-center gap-1.5 text-body-regular",
              isCurrent ? "text-body-semibold text-text-primary" : reached ? "text-text-primary" : "text-text-secondary",
            )}
          >
            <Icon aria-hidden className={cx("size-4 shrink-0", reached ? "text-foreground-icon-primary" : "text-foreground-icon-tertiary")} />
            {isCurrent && step === 5 ? current.label : label}
            {isCurrent ? <span className="sr-only"> (current stage)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className="flex scroll-mt-6 flex-col gap-4">
      <h2 id={headingId} className="text-title-3-semibold text-text-primary">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-separator-border pt-3">
      <dt className="text-body-2-medium text-text-secondary">{label}</dt>
      <dd className="text-body-regular text-text-primary">{children}</dd>
    </div>
  );
}

function FactItem({ fact }: { fact: PublicFact }) {
  return (
    <Fact label={fact.label}>
      {fact.href ? (
        <a href={fact.href} rel="noopener noreferrer" className={cx(textLink, "break-all")}>
          {fact.text}
        </a>
      ) : (
        <span className="whitespace-pre-line">{fact.text}</span>
      )}
    </Fact>
  );
}

const iconLink = cx(textLink, "inline-flex items-center gap-1 text-body-2-medium");

function SourceItem({ item }: { item: PublicEvidence }) {
  const typeLabel = EVIDENCE_TYPES.find((type) => type.value === item.type)?.label ?? item.type;
  const heading = item.title ?? item.outlet ?? typeLabel;
  return (
    <div className="flex h-full flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
      <p className="flex flex-wrap gap-x-2 text-caption-1-medium text-text-secondary">
        <span>{typeLabel}</span>
        {item.outlet && item.title ? <span>{item.outlet}</span> : null}
        {item.publishedDate ? (
          <time dateTime={item.publishedDate} className="tabular-nums">
            {formatDate(item.publishedDate)}
          </time>
        ) : null}
      </p>

      {item.type === "poster" && item.fileUrl ? (
        <figure className="flex flex-col gap-2">
          <img
            src={item.fileUrl}
            alt={`Poster published by ${item.outlet ?? "the outlet"}`}
            width={item.imageWidth ?? undefined}
            height={item.imageHeight ?? undefined}
            loading="lazy"
            decoding="async"
            className="h-auto max-h-[32rem] w-full rounded-2xl border border-separator-border bg-background-secondary-default object-contain"
          />
          <figcaption className="text-caption-1-regular text-text-secondary">
            © {item.outlet ?? "The outlet"}
          </figcaption>
        </figure>
      ) : (
        <p className="text-body-medium text-pretty text-text-primary">{heading}</p>
      )}

      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {item.url ? (
          <a href={item.url} rel="noopener noreferrer" className={iconLink}>
            <RiExternalLinkLine aria-hidden className="size-4" />
            {item.type === "poster" ? "Original post" : item.type === "youtube" ? "Video" : "Original"}
          </a>
        ) : null}
        {item.archiveUrl ? (
          <a href={item.archiveUrl} rel="noopener noreferrer" className={iconLink}>
            <RiArchiveLine aria-hidden className="size-4" />
            Archived copy
          </a>
        ) : null}
        {item.type === "document" && item.fileUrl ? (
          <a href={item.fileUrl} className={iconLink}>
            <RiFilePdf2Line aria-hidden className="size-4" />
            Stored PDF
          </a>
        ) : null}
      </p>
    </div>
  );
}
