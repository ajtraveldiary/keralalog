import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { pageMeta, pageTitle } from "@/lib/site";

// Fonts are bundled and served from this site (no third-party font requests).
// Inter covers Latin; Noto Sans Malayalam covers Malayalam via unicode-range.
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-malayalam";
import "./app.css";

/** BCP 47 locale for the interface. Becomes switchable in build plan step 8. */
const LOCALE = "en-IN";

/**
 * Follows the system light/dark setting by toggling BoardUI's `.dark` class
 * on <html> before first paint, and keeps following it if the setting changes.
 */
const colorSchemeScript = `(() => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => document.documentElement.classList.toggle("dark", media.matches);
  apply();
  media.addEventListener("change", apply);
})();`;

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    // The color-scheme script changes <html>'s class before hydration.
    <html lang={LOCALE} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: colorSchemeScript }} />
        <Meta />
        <Links />
      </head>
      <body className="flex min-h-dvh flex-col">
        <DirectionProvider locale={LOCALE}>{children}</DirectionProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

/** Default title and description; routes override them with their own `meta`. */
export function meta() {
  return pageMeta();
}

/** Last-resort error page. Route groups render their own 404 inside their layout. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let heading = "Something went wrong";
  let details = "The page could not be shown. Try again in a moment.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      heading = "Page not found";
      details = "Check the address, or start again from the home page.";
    } else {
      heading = `Error ${error.status}`;
      details = error.statusText || details;
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <>
      <title>{pageTitle(heading)}</title>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-display-4-semibold text-text-primary text-balance">{heading}</h1>
        <p className="mt-3 max-w-2xl text-headline-regular text-text-secondary">{details}</p>
        {stack && (
          <pre className="mt-6 overflow-x-auto rounded-xl border border-border-button-default bg-background-secondary-default p-4 text-body-2-regular text-text-primary">
            <code>{stack}</code>
          </pre>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
