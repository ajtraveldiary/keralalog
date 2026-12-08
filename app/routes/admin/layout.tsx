import { Outlet } from "react-router";

import type { Route } from "./+types/layout";
import { SiteHeader, type SiteNavItem } from "@/components/site/site-header";
import { Toaster } from "@/components/base/toast/toast";
import { getAdminUser, requireAdmin } from "@/lib/server/admin-context.server";

const NAV: SiteNavItem[] = [
  { to: "/admin", label: "Entries", end: true },
  { to: "/admin/read", label: "Read a link" },
  { to: "/admin/entries/new", label: "Add entry" },
  { to: "/admin/ministers", label: "Ministers" },
  { to: "/admin/indicators", label: "Figures" },
  { to: "/", label: "Public site" },
];

/**
 * Admin and volunteer area. Cloudflare Access guards /admin/* at the edge,
 * and this middleware verifies the Access token on every request the Worker
 * serves here (pages, loaders and actions alike).
 */
export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function loader({ context }: Route.LoaderArgs) {
  return { email: getAdminUser(context).email };
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <SiteHeader nav={NAV} area="Admin" homeTo="/admin" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <Outlet />
      </main>
      <footer className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6">
        <p className="text-caption-1-regular text-text-secondary">Signed in as {loaderData.email}</p>
      </footer>
      <Toaster />
    </>
  );
}

/** Shown when Access refuses the request (403) or anything else fails inside /admin. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 500;
  const message =
    typeof error === "object" && error && "data" in error && typeof (error.data as { message?: unknown })?.message === "string"
      ? (error.data as { message: string }).message
      : "The admin page could not be shown.";
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <SiteHeader area="Admin" homeTo="/admin" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-display-4-semibold text-text-primary">{status === 403 ? "Sign-in required" : "Something went wrong"}</h1>
        <p className="mt-3 max-w-2xl text-headline-regular text-text-secondary">{message}</p>
      </main>
    </>
  );
}
