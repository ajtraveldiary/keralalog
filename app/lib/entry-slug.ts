/**
 * Public entry addresses: /entries/<id>-<headline words>, e.g.
 * /entries/42-patient-dies-after-six-hour-wait. The id finds the entry; the
 * words are for readers and link previews, and are rebuilt from the current
 * headline, so an edited headline changes the address and old links redirect.
 */

const MAX_WORDS_LENGTH = 80;

/** "Patient dies after 6-hour wait!" → "patient-dies-after-6-hour-wait". */
export function headlineSlug(headline: string): string {
  const words = headline
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (words.length <= MAX_WORDS_LENGTH) return words;
  const cut = words.slice(0, MAX_WORDS_LENGTH + 1);
  const lastBreak = cut.lastIndexOf("-");
  return (lastBreak > 0 ? cut.slice(0, lastBreak) : cut.slice(0, MAX_WORDS_LENGTH)).replace(/-+$/, "");
}

export function entrySlug(id: number, headline: string): string {
  const words = headlineSlug(headline);
  return words ? `${id}-${words}` : String(id);
}

export function entryPath(id: number, headline: string): string {
  return `/entries/${entrySlug(id, headline)}`;
}

/** The entry id at the start of a slug, or null when there isn't one. */
export function entryIdFromSlug(slug: string): number | null {
  const match = /^([1-9]\d{0,9})(?:-|$)/.exec(slug);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) ? id : null;
}
