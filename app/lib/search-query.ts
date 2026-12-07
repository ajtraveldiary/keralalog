/**
 * Turns what a reader types into a safe FTS5 query for `incidents_fts`
 * (migrations/0007_search.sql). Every word becomes a quoted prefix term, so
 * nothing typed can be read as FTS5 syntax, and all words must match.
 *
 * "Kerala" and "Keralam" are the same place (the state's name in Malayalam
 * is Keralam, and some outlets now use it in English too), so both search
 * for the common stem; likewise കേരളം and കേരള.
 */

const MAX_TERMS = 8;
const MAX_TERM_LENGTH = 40;

const SAME_STEM: Record<string, string> = {
  keralam: "kerala",
  "കേരളം": "കേരള",
};

/** The words of a query, lowercased, in Kerala/Keralam-neutral form. */
export function searchTerms(input: string): string[] {
  const words = input
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter((word) => [...word].length >= 2)
    .map((word) => [...word].slice(0, MAX_TERM_LENGTH).join(""))
    .map((word) => SAME_STEM[word] ?? word);
  return [...new Set(words)].slice(0, MAX_TERMS);
}

/** An FTS5 MATCH expression, or null when there is nothing to search for. */
export function ftsMatchExpression(input: string): string | null {
  const terms = searchTerms(input);
  if (terms.length === 0) return null;
  // Terms hold only letters, numbers and marks, so quoting can't be broken out of.
  return terms.map((term) => `"${term}"*`).join(" ");
}
