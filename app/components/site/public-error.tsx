import { isRouteErrorResponse, Link } from "react-router";

import { pageTitle } from "@/lib/site";

const linkClass =
  "rounded-sm text-text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring";

/**
 * Error page for public routes, rendered inside the site header and footer.
 * A draft, an entry waiting for review and an unknown address all read the
 * same: not found.
 */
export function PublicError({ error }: { error: unknown }) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const heading = notFound ? "Page not found" : "Something went wrong";
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <title>{pageTitle(heading)}</title>
      <h1 className="text-display-4-semibold text-text-primary">{heading}</h1>
      <p className="text-title-3-regular text-text-secondary">
        {notFound ? "Nothing is published at this address. " : "The page could not be shown. Try again in a moment, or "}
        {notFound ? (
          <>
            Check the link, or{" "}
            <Link to="/search" className={linkClass}>
              search the log
            </Link>
            .
          </>
        ) : (
          <>
            <Link to="/" className={linkClass}>
              go to the dashboard
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
