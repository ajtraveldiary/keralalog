import { pageMeta } from "@/lib/site";

export function meta() {
  return pageMeta(
    "Legal and privacy",
    "What Kerala Log records, how sources are used, and how to ask for a correction or removal.",
  );
}

/**
 * Placeholder until build plan step 8. The full text (copyright, corrections and
 * takedown, privacy under the DPDP Act, visitor data) needs a lawyer's review
 * before launch.
 */
export default function Legal() {
  return (
    <article className="flex max-w-2xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-display-4-semibold text-text-primary">Legal and privacy</h1>
        <p className="text-title-3-regular text-text-secondary">
          The full legal and privacy page is being written and will be reviewed before the site
          launches.
        </p>
      </header>

      <section id="disclaimer" aria-labelledby="disclaimer-heading" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="disclaimer-heading" className="text-title-2-semibold text-text-primary">
          Disclaimer
        </h2>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-body-regular text-text-primary marker:text-text-tertiary">
          <li>Kerala Log only collects publicly reported news and official documents.</li>
          <li>Every entry links to its original source and to an archived copy.</li>
          <li>Articles, quotes and posters belong to their outlets and are credited to them.</li>
          <li>The site is not affiliated with any government body.</li>
          <li>
            Inclusion is not a finding of guilt. Allegations are labelled as allegations until a
            court or official finding.
          </li>
        </ul>
      </section>

      <section id="privacy" aria-labelledby="privacy-heading" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="privacy-heading" className="text-title-2-semibold text-text-primary">
          Names and privacy
        </h2>
        <p className="text-body-regular text-text-primary">
          Names of children and of victims of sexual offences are never shown, even when a news
          report printed them. Other names are shown only as the outlet printed them, credited to
          that outlet. Stored names are encrypted. Visitors have no accounts and the site sets no
          tracking cookies.
        </p>
      </section>

      <section id="removal" aria-labelledby="removal-heading" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="removal-heading" className="text-title-2-semibold text-text-primary">
          Asking for a name to be hidden
        </h2>
        <p className="text-body-regular text-text-primary">
          A person named in an entry, or their family, can ask for the name to be hidden. Once hidden
          at their request, it stays hidden. A request form and contact address are added before the
          site launches.
        </p>
      </section>
    </article>
  );
}
