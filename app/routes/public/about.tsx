import { pageMeta } from "@/lib/site";

export function meta() {
  return pageMeta(
    "About",
    "What Kerala Log records, how an entry is made, and the rules an entry must meet.",
  );
}

/** The seven inclusion rules from the project plan. Numbered because the plan numbers them. */
const RULES = [
  ["Service failed or denied", "A public service people are entitled to failed, was denied or was unreasonably delayed."],
  ["Public money lost or misused", "Loss, waste, fraud or corruption involving public funds or public bodies."],
  ["Legal duty not met", "The government or its agencies failed a duty under law, a court order or an official standard."],
  ["Promise not delivered", "A manifesto, budget or official commitment missed its deadline or was dropped."],
  ["Harm from a decision or neglect", "People were harmed by a government decision, or by a known risk left unaddressed."],
  ["Unfair favour", "An appointment, contract, land, funds or exemption given to someone linked to the ruling front outside a fair process."],
  ["Wasteful spending", "Public money spent on luxury or non-essential items for ministers or officials."],
] as const;

const STEPS = [
  "Someone on the team adds a news link or an official document.",
  "Gemini drafts a short summary in English and Malayalam and fills in the details: dates, places, departments and harm figures.",
  "Possible duplicates are found and shown to a reviewer.",
  "A reviewer checks every field against the source, then approves, edits or merges the entry. Nothing is published without this.",
  "The source is saved to the Wayback Machine. The entry shows a Verified badge once the archived copy exists.",
] as const;

export default function About() {
  return (
    <article className="flex max-w-3xl flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-display-4-semibold text-text-primary">About Kerala Log</h1>
        <p className="text-title-3-regular text-text-primary">
          A record of governance failures under the Kerala government in office since May 2026.
          Each entry says what was reported, who reported it and how the government responded,
          and links to an archived copy of the news report or official document.
        </p>
      </header>

      <section aria-labelledby="scope-heading" className="flex flex-col gap-3">
        <h2 id="scope-heading" className="text-title-2-semibold text-text-primary">
          What it covers
        </h2>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-body-regular text-text-primary marker:text-text-tertiary">
          <li>
            Failures the Kerala state government is responsible for: its departments, directorates,
            and state-owned companies and boards.
          </li>
          <li>Any news outlet counts as a source, including party-owned papers and channels.</li>
          <li>
            News articles and official documents are the evidence. Videos and outlet posters are
            only supporting material.
          </li>
          <li>Ministers’ gaffes, political rows and crimes with no public-service failure are left out.</li>
        </ul>
      </section>

      <section id="rules" aria-labelledby="rules-heading" className="flex scroll-mt-6 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2 id="rules-heading" className="text-title-2-semibold text-text-primary">
            What gets recorded
          </h2>
          <p className="text-body-regular text-text-secondary">
            An entry must meet at least one of these rules.
          </p>
        </div>
        <ol className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {RULES.map(([name, description], i) => (
            <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-2 border-t border-separator-border pt-4">
              <span className="text-headline-medium text-text-tertiary tabular-nums" aria-hidden>
                {i + 1}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-headline-semibold text-text-primary">{name}</h3>
                <p className="text-body-regular text-text-secondary">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="how" aria-labelledby="how-heading" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="how-heading" className="text-title-2-semibold text-text-primary">
          How an entry is made
        </h2>
        <ol className="flex list-decimal flex-col gap-2 ps-5 text-body-regular text-text-primary marker:text-text-tertiary">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
    </article>
  );
}
