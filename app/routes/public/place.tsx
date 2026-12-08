/**
 * One page per category, department and district (build plan step 5): every
 * verified entry tagged with it, newest first. Registered three times in
 * routes.ts; the first part of the path says which kind of list this is.
 */
import { data } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/place";
import { Breadcrumb, BreadcrumbItem } from "@/components/base/breadcrumb/breadcrumb";
import { CategorySection } from "@/components/site/category-section";
import { EntryList, pageFromUrl } from "@/components/site/entry-list";
import { PublicError } from "@/components/site/public-error";
import { StateFinanceFigures } from "@/components/site/state-finance-figures";
import { STATE_FINANCES_SLUG } from "@/lib/entry-vocabulary";
import { publicStateFinanceFigures } from "@/lib/server/indicators.server";
import {
  categorySection,
  findPublicPlace,
  fiscalStressEntries,
  listPublicEntries,
} from "@/lib/server/public-queries.server";
import { pageMeta, PUBLIC_CACHE_CONTROL } from "@/lib/site";

const KINDS = {
  categories: { kind: "category", noun: "category", filter: "categoryId" },
  departments: { kind: "department", noun: "department", filter: "departmentId" },
  districts: { kind: "district", noun: "district", filter: "districtId" },
} as const;

export async function loader({ request, params }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const listKind = url.pathname.split("/")[1] as keyof typeof KINDS;
  const config = KINDS[listKind];
  if (!config) throw data("Not found", { status: 404 });
  const place = await findPublicPlace(env.DB, config.kind, params.slug);
  if (!place) throw data("Not found", { status: 404 });
  const page = pageFromUrl(url);
  const isCategory = config.kind === "category";
  // The special categories' own views (build plan step 6), on their first page only.
  const [result, section, finances] = await Promise.all([
    listPublicEntries(env.DB, { [config.filter]: place.id }, page),
    isCategory && page === 1 ? categorySection(env.DB, place.slug) : null,
    isCategory && page === 1 && place.slug === STATE_FINANCES_SLUG
      ? Promise.all([publicStateFinanceFigures(env.DB), fiscalStressEntries(env.DB)]).then(([figures, fiscalStress]) => ({ figures, fiscalStress }))
      : null,
  ]);
  return { place, noun: config.noun, kind: config.kind, result, section, finances };
}

export function headers() {
  return { "Cache-Control": PUBLIC_CACHE_CONTROL };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return pageMeta("Page not found");
  const { place, result } = loaderData;
  const page = result.page > 1 ? ` (page ${result.page})` : "";
  return pageMeta(
    `${place.nameEn}${page}`,
    `Verified records of governance failures in the ${place.nameEn} ${loaderData.noun}, each with an archived source.`,
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PublicError error={error} />;
}

export default function PlacePage({ loaderData }: Route.ComponentProps) {
  const { place, kind, result, section, finances } = loaderData;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Breadcrumb aria-label="Breadcrumb">
          <BreadcrumbItem href="/">Dashboard</BreadcrumbItem>
          <BreadcrumbItem current>{place.nameEn}</BreadcrumbItem>
        </Breadcrumb>
        <p className="text-body-2-medium text-text-secondary">
          {kind === "category" ? "Category" : kind === "department" ? "Department" : "District"}
        </p>
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-display-4-semibold text-balance text-text-primary">
          {place.nameEn}
          {place.nameMl ? (
            <span lang="ml" className="text-title-2-medium text-text-secondary">
              {place.nameMl}
            </span>
          ) : null}
        </h1>
      </header>
      {section ? <CategorySection section={section} /> : null}
      {finances ? <StateFinanceFigures figures={finances.figures} fiscalStress={finances.fiscalStress} /> : null}
      {section || finances ? (
        <h2 className="text-title-3-semibold text-text-primary">Entries</h2>
      ) : null}
      <EntryList
        result={result}
        empty="No verified entries yet."
        label={`${place.nameEn} entries`}
        headingLevel={section || finances ? 3 : 2}
      />
    </div>
  );
}
