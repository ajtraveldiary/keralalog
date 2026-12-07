/**
 * The ministers table that fills "Minister in charge of the department".
 * Each portfolio is entered by hand from an official source (cabinet
 * notification, reshuffle order) with its link; nothing is guessed.
 */
import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/ministers";
import { DateInput, ErrorSummary, FieldGroup, SelectChoice, TextInput } from "@/components/admin/form-fields";
import { Button } from "@/components/base/buttons/button";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { toast } from "@/components/base/toast/toast";
import { isHttpUrl, isIsoDate } from "@/lib/fields";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { formFailure } from "@/lib/server/form-errors.server";
import { addMinister, addPortfolio, endPortfolio, listMinisters } from "@/lib/server/ministers.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { pageMeta } from "@/lib/site";

export function meta() {
  return pageMeta("Ministers");
}

export async function loader() {
  const [{ ministers, portfolios }, reference] = await Promise.all([listMinisters(env.DB), loadReferenceData(env.DB)]);
  return { ministers, portfolios, departments: reference.departments };
}

function text(form: FormData, name: string, max = 300): string | null {
  const value = form.get(name);
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const errors: Record<string, string> = {};

  if (intent === "add_minister") {
    const nameEn = text(form, "name_en");
    const government = text(form, "government", 100);
    if (!nameEn) errors.name_en = "Enter the minister's name as in the official notification.";
    if (!government) errors.government = "Enter the government, e.g. UDF 2026.";
    if (!nameEn || !government) return formFailure({ errors });
    await addMinister(env.DB, { nameEn, nameMl: text(form, "name_ml"), government }, user.email);
    return { ok: true as const, toast: "Minister added" };
  }

  if (intent === "add_portfolio") {
    const ministerId = Number(form.get("minister_id"));
    const departmentId = Number(form.get("department_id"));
    const startDate = text(form, "start_date");
    const endDate = text(form, "end_date");
    const sourceUrl = text(form, "source_url", 2000);
    if (!Number.isInteger(ministerId) || ministerId <= 0) errors.minister_id = "Choose a minister.";
    if (!Number.isInteger(departmentId) || departmentId <= 0) errors.department_id = "Choose a department.";
    if (!startDate || !isIsoDate(startDate)) errors.start_date = "Enter the date the portfolio began.";
    if (endDate && (!isIsoDate(endDate) || (startDate && endDate < startDate))) {
      errors.end_date = "The end date must be a real date on or after the start date.";
    }
    if (!sourceUrl || !isHttpUrl(sourceUrl)) errors.source_url = "Link the official notification or order.";
    if (Object.keys(errors).length > 0) return formFailure({ errors });
    await addPortfolio(
      env.DB,
      { ministerId, departmentId, startDate: startDate!, endDate, sourceUrl: sourceUrl! },
      user.email,
    );
    return { ok: true as const, toast: "Portfolio added; entries updated" };
  }

  if (intent === "end_portfolio") {
    const portfolioId = Number(form.get("portfolio_id"));
    const endDate = text(form, "end_date");
    if (!Number.isInteger(portfolioId) || !endDate || !isIsoDate(endDate)) {
      return formFailure({ message: "Enter the last day of the portfolio." });
    }
    await endPortfolio(env.DB, portfolioId, endDate, user.email);
    return { ok: true as const, toast: "Portfolio ended; entries updated" };
  }

  return formFailure({ message: "Unknown action." });
}

type ActionResult = { ok: true; toast: string } | { ok: false; message?: string; errors?: Record<string, string> };

function useResetOnSuccess(fetcher: ReturnType<typeof useFetcher<ActionResult>>) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      ref.current?.reset();
      toast(fetcher.data.toast, { status: "success" });
    }
  }, [fetcher.state, fetcher.data]);
  return ref;
}

export default function Ministers({ loaderData }: Route.ComponentProps) {
  const { ministers, portfolios, departments } = loaderData;
  const ministerForm = useFetcher<ActionResult>();
  const portfolioForm = useFetcher<ActionResult>();
  const ministerRef = useResetOnSuccess(ministerForm);
  const portfolioRef = useResetOnSuccess(portfolioForm);
  const ministerErrors = ministerForm.data && !ministerForm.data.ok ? ministerForm.data.errors : undefined;
  const portfolioErrors = portfolioForm.data && !portfolioForm.data.ok ? portfolioForm.data.errors : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display-4-semibold text-text-primary">Ministers</h1>
        <p className="max-w-2xl text-body-regular text-text-secondary">
          Each portfolio comes from an official notification or order, linked below. Entries take their minister in
          charge from this table by department and incident date.
        </p>
      </div>

      {portfolios.length === 0 ? (
        <p className="rounded-3xl bg-background-secondary-default p-8 text-center text-body-regular text-text-secondary">
          No portfolios recorded yet, so entries show no minister in charge.
        </p>
      ) : (
        <Table aria-label="Portfolios" size="sm">
          <TableHeader>
            <TableColumn isRowHeader>Department</TableColumn>
            <TableColumn>Minister</TableColumn>
            <TableColumn>From</TableColumn>
            <TableColumn>To</TableColumn>
            <TableColumn>Source</TableColumn>
          </TableHeader>
          <TableBody items={portfolios}>
            {(portfolio) => (
              <TableRow id={portfolio.id}>
                <TableCell>{portfolio.departmentName}</TableCell>
                <TableCell>
                  {portfolio.ministerName}
                  <span className="block text-caption-1-regular text-text-secondary">{portfolio.government}</span>
                </TableCell>
                <TableCell>
                  <span className="tabular-nums">{portfolio.startDate}</span>
                </TableCell>
                <TableCell>
                  {portfolio.endDate ? (
                    <span className="tabular-nums">{portfolio.endDate}</span>
                  ) : (
                    <EndPortfolio portfolioId={portfolio.id} />
                  )}
                </TableCell>
                <TableCell>
                  <a
                    href={portfolio.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-sm text-text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                  >
                    Notification
                  </a>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <ministerForm.Form ref={ministerRef} method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="add_minister" />
          <FieldGroup legend="Add a minister">
            <ErrorSummary errors={ministerErrors} />
            <TextInput name="name_en" label="Name" isRequired error={ministerErrors?.name_en} />
            <TextInput name="name_ml" label="Name in Malayalam" />
            <TextInput name="government" label="Government" isRequired hint="e.g. UDF 2026, LDF 2021" error={ministerErrors?.government} />
            <div>
              <Button type="submit" disabled={ministerForm.state !== "idle"}>
                Add minister
              </Button>
            </div>
          </FieldGroup>
        </ministerForm.Form>

        <portfolioForm.Form ref={portfolioRef} method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="add_portfolio" />
          <FieldGroup legend="Add a portfolio">
            <ErrorSummary errors={portfolioErrors} />
            <SelectChoice
              name="minister_id"
              label="Minister"
              error={portfolioErrors?.minister_id}
              options={ministers.map((minister) => ({ value: String(minister.id), label: `${minister.nameEn} (${minister.government})` }))}
            />
            <SelectChoice
              name="department_id"
              label="Department"
              error={portfolioErrors?.department_id}
              options={departments.map((department) => ({ value: String(department.id), label: department.nameEn }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DateInput name="start_date" label="From" isRequired error={portfolioErrors?.start_date} />
              <DateInput name="end_date" label="To" hint="Leave empty while in office" error={portfolioErrors?.end_date} />
            </div>
            <TextInput name="source_url" type="url" label="Official source" isRequired placeholder="https://" error={portfolioErrors?.source_url} />
            <div>
              <Button type="submit" disabled={portfolioForm.state !== "idle"}>
                Add portfolio
              </Button>
            </div>
          </FieldGroup>
        </portfolioForm.Form>
      </div>
    </div>
  );
}

function EndPortfolio({ portfolioId }: { portfolioId: number }) {
  const fetcher = useFetcher<ActionResult>();
  return (
    <fetcher.Form method="post" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="intent" value="end_portfolio" />
      <input type="hidden" name="portfolio_id" value={portfolioId} />
      <DateInput name="end_date" label="Ended on" />
      <Button type="submit" variant="secondary" size="small" disabled={fetcher.state !== "idle"}>
        Save
      </Button>
    </fetcher.Form>
  );
}
