import { Link, NavLink } from "react-router";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";
import { cx } from "@/utils/cx";

export interface SiteNavItem {
  to: string;
  label: string;
  /** Match only the exact path (for index routes). */
  end?: boolean;
}

export interface SiteHeaderProps {
  nav?: SiteNavItem[];
  /** Shown after the wordmark, e.g. "Admin" on the admin pages. */
  area?: string;
  /** Where the wordmark links to. */
  homeTo?: string;
}

/**
 * Wordmark with the tagline beside it, plus a short inline nav.
 * The nav wraps under the wordmark on narrow screens; it has few links,
 * so it does not collapse into a menu (revisit when it grows).
 */
export function SiteHeader({ nav = [], area, homeTo = "/" }: SiteHeaderProps) {
  return (
    <header className="border-b border-separator-border bg-background-primary-default">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-6">
        <Link
          to={homeTo}
          className="group flex flex-wrap items-baseline gap-x-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          <span className="text-title-2-semibold text-text-primary">{SITE_NAME}</span>
          <span className="text-body-regular text-text-secondary">
            {area ?? SITE_TAGLINE}
          </span>
        </Link>

        {nav.length > 0 && (
          <nav aria-label="Primary">
            <ul className="flex flex-wrap items-center gap-1">
              {nav.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cx(
                        "block rounded-lg px-3 py-1.5 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                        isActive
                          ? "bg-background-secondary-default text-text-primary underline decoration-2 underline-offset-4"
                          : "text-text-secondary hover:bg-background-primary-hover hover:text-text-primary",
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </header>
  );
}
