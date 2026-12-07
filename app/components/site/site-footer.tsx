import { Link } from "react-router";

const LINKS = [
  { to: "/about", label: "About" },
  { to: "/about#rules", label: "What gets recorded" },
  { to: "/legal#disclaimer", label: "Disclaimer" },
  { to: "/legal", label: "Legal and privacy" },
] as const;

/**
 * Very small text links to the help and legal pages. No disclaimer text is
 * printed on pages (user rule in CLAUDE.md); it lives behind these links.
 */
export function SiteFooter() {
  return (
    <footer className="mt-auto">
      <nav aria-label="About this site" className="mx-auto max-w-5xl px-4 py-4 sm:px-6">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {LINKS.map((link) => (
            <li key={link.to}>
              <Link
                to={link.to}
                className="inline-block rounded-sm py-1 text-caption-1-regular text-text-tertiary underline-offset-2 outline-none hover:text-text-secondary hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
