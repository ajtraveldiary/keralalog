/**
 * Search and browse every verified entry (build plan step 5). Words search
 * headlines and summaries in English and Malayalam (FTS5); filters narrow by
 * category, department, district and entry type. Everything is in the
 * address, so a search can be shared; the form is a plain GET form.
 */
import type { FormEvent } from "react";
import { Form, useLocation, useNavigation, useSubmit } from "react-router";
import { env } from "cloudflare:workers";
import { RiSearchLine } from "@remixicon/react";

import type { Route } from "./+types/search";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { EntryList, pageFromUrl } from "@/components/site/entry-list";
import { PublicError } from "@/components/site/public-error";
import { ENTRY_TYPES } from "@/lib/entry-vocabulary";
import { listPublicEntries } from "@/lib/server/public-queries.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { pageMeta, PUBLIC_CACHE_CONTROL } from "@/lib/site";

const ANY = "any";
/** Tags a reader can filter by; `?tag=fiscal-stress` is linked from the state finances page. */
const TAGS = [{ value: "fiscal-stress", label: "Fiscal stress" }];
const MAX_QUERY_LENGTH = 200;

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const read = (name: string) => url.searchParams.get(name)?.trim() || null;
  const reference = await loadReferenceData(env.DB);

  const q = read("q")?.slice(0, MAX_QUERY_LENGTH) ?? "";
  const category = reference.categories.find((item) => item.slug === read("category")) ?? null;
  const department = reference.departments.find((item) => item.slug === read("department")) ?? null;
  const district = reference.districts.find((item) => item.slug === read("district")) ?? null;
  const entryType = ENTRY_TYPES.find((item) => item.value === read("type")) ?? null;
  const tag = TAGS.find((item) => item.value === read("tag")) ?? null;

  const result = await listPublicEntries(
    env.DB,
    {
      query: q,
      categoryId: category?.id,
      departmentId: department?.id,
      districtId: district?.id,
      entryType: entryType?.value,
      fiscalStress: tag?.value === "fiscal-stress",
    },
    pageFromUrl(url),
  );

  return {
    q,
    selected: {
      category: category?.slug ?? ANY,
      department: department?.slug ?? ANY,
      district: district?.slug ?? ANY,
      type: entryType?.value ?? ANY,
      tag: tag?.value ?? ANY,
    },
    filtered: Boolean(q || category || department || district || entryType || tag),
    options: {
      categories: reference.categories.map((item) => ({ value: item.slug, label: item.nameEn })),
      departments: reference.departments.map((item) => ({ value: item.slug, label: item.nameEn })),
      districts: reference.districts.map((item) => ({ value: item.slug, label: item.nameEn })),
      types: ENTRY_TYPES.map((item) => ({ value: item.value, label: item.label })),
      tags: TAGS,
    },
    result,
  };
}

export function headers() {
  return { "Cache-Control": PUBLIC_CACHE_CONTROL };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta(loaderData?.q ? `Search: ${loaderData.q}` : "Search");
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PublicError error={error} />;
}

export default function Search({ loaderData }: Route.ComponentProps) {
  const { q, selected, filtered, options, result } = loaderData;
  const location = useLocation();
  const navigation = useNavigation();
  const submit = useSubmit();
  const searching = navigation.state === "loading" && navigation.location.pathname === "/search";

  // With JavaScript, leave empty fields out of the address; without it the
  // browser submits the form as it is and the loader ignores "any".
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim() && value !== ANY) params.set(name, value.trim());
    }
    submit(params, { method: "get", action: "/search" });
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-4-semibold text-text-primary">Search</h1>

      <Form
        method="get"
        action="/search"
        role="search"
        onSubmit={onSubmit}
        // Remount when the address changes, so fields show the current search.
        key={location.search}
        className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Input
            name="q"
            type="search"
            label="Words"
            defaultValue={q}
            maxLength={MAX_QUERY_LENGTH}
            leadingIcon={RiSearchLine}
            placeholder="Hospital, ration, Kollam…"
            className="flex-1"
          />
          <Button type="submit" variant="primary" disabled={searching}>
            {searching ? "Searching…" : "Search"}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Filter name="category" label="Category" any="Any category" value={selected.category} options={options.categories} />
          <Filter name="department" label="Department" any="Any department" value={selected.department} options={options.departments} />
          <Filter name="district" label="District" any="Any district" value={selected.district} options={options.districts} />
          <Filter name="type" label="Entry type" any="Any type" value={selected.type} options={options.types} />
          <Filter name="tag" label="Tag" any="Any tag" value={selected.tag} options={options.tags} />
        </div>
      </Form>

      <div aria-busy={searching} className={searching ? "opacity-60 transition-opacity" : undefined}>
        <EntryList
          result={result}
          label="Search results"
          empty={filtered ? "No verified entries match. Try fewer words or filters." : "No verified entries yet."}
        />
      </div>
    </div>
  );
}

function Filter({
  name,
  label,
  any,
  value,
  options,
}: {
  name: string;
  label: string;
  any: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  return (
    <Select name={name} label={label} defaultSelectedKey={value} triggerClassName="w-full" className="min-w-0">
      <SelectItem id={ANY} textValue={any}>
        {any}
      </SelectItem>
      {options.map((option) => (
        <SelectItem key={option.value} id={option.value} textValue={option.label}>
          {option.label}
        </SelectItem>
      ))}
    </Select>
  );
}
