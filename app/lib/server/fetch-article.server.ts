/**
 * Reads a news page for Gemini: its Open Graph data and the article text,
 * extracted with HTMLRewriter. When a site blocks the Worker (or the page is
 * a PDF or mostly script), `ArticleFetchError` says so and the form asks for
 * the article text to be pasted instead.
 *
 * The link comes from an admin, but it is still treated as untrusted:
 * only http(s) on the default port, no IP addresses or internal host names,
 * redirects followed by hand (at most 5) and checked again at every hop,
 * an 8-second limit and at most 3 MB read.
 */

export type ArticleFetchFailure =
  | "unsafe_address"
  | "blocked"
  | "not_found"
  | "not_html"
  | "too_short"
  | "network";

export class ArticleFetchError extends Error {
  constructor(
    readonly reason: ArticleFetchFailure,
    message: string,
  ) {
    super(message);
    this.name = "ArticleFetchError";
  }
}

export interface ArticlePage {
  /** The address the page was finally read from, after redirects. */
  url: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  /** ISO date, from the page's own metadata. */
  publishedDate: string | null;
  language: string | null;
  text: string;
}

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 8000;
/** Less than this much text means the page didn't really give us the article. */
export const MIN_ARTICLE_CHARS = 400;
/** Gemini gets at most this much article text. */
export const MAX_ARTICLE_CHARS = 30_000;

const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa", ".test", ".invalid", ".example"];

/**
 * Refuses addresses the Worker must not fetch. News sites never use IP
 * addresses or single-label names, so those are refused outright.
 */
export function assertFetchableUrl(input: string | URL): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ArticleFetchError("unsafe_address", "This isn't a web address.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const refuse = (why: string) => {
    throw new ArticleFetchError("unsafe_address", why);
  };
  if (url.protocol !== "https:" && url.protocol !== "http:") refuse("Only web pages (http or https) can be read.");
  if (url.username || url.password) refuse("Links with a user name or password can't be read.");
  if (url.port !== "") refuse("Links to a non-standard port can't be read.");
  if (host.startsWith("[") || /^[\d.]+$/.test(host) || /^0x/i.test(host)) refuse("Links to an IP address can't be read.");
  if (!host.includes(".")) refuse("Links to internal names can't be read.");
  if (host === "localhost" || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) refuse("Links to internal names can't be read.");
  return url;
}

/* --------------------------------------------------------------- fetching */

async function readLimited(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(Math.min(total, MAX_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.byteLength - offset);
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.byteLength) break;
  }
  return bytes;
}

export async function fetchArticle(link: string, fetcher: typeof fetch = fetch): Promise<ArticlePage> {
  let url = assertFetchableUrl(link);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response | null = null;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetcher(url, {
        redirect: "manual",
        signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; KeralaLog/1.0; +news-archive)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-IN,en;q=0.9,ml;q=0.8",
        },
      });
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get("Location");
      await response.body?.cancel().catch(() => {});
      if (!location || hop === MAX_REDIRECTS) {
        throw new ArticleFetchError("blocked", "The site kept redirecting instead of showing the article.");
      }
      url = assertFetchableUrl(new URL(location, url));
    }
  } catch (error) {
    if (error instanceof ArticleFetchError) throw error;
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ArticleFetchError("network", timedOut ? "The site took too long to answer." : "The site couldn't be reached.");
  }

  if (!response) throw new ArticleFetchError("network", "The site couldn't be reached.");
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel().catch(() => {});
    throw new ArticleFetchError("not_found", "The site says this page doesn't exist. Check the link.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new ArticleFetchError("blocked", `The site refused to show the page to the Worker (status ${response.status}).`);
  }

  const type = (response.headers.get("Content-Type") ?? "").toLowerCase();
  if (!type.includes("text/html") && !type.includes("application/xhtml")) {
    await response.body?.cancel().catch(() => {});
    const what = type.includes("pdf") ? "a PDF" : "not a web page";
    throw new ArticleFetchError("not_html", `This link is ${what}, so its text can't be read here.`);
  }

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await readLimited(response);
  } catch {
    throw new ArticleFetchError("network", "The page stopped loading part way through.");
  }

  const page = await extractArticle(bytes, url.toString());
  if (page.text.length < MIN_ARTICLE_CHARS) {
    throw new ArticleFetchError("too_short", "The page didn't contain the article text (the site may load it with script or ask for a login).");
  }
  return page;
}

/* ------------------------------------------------------------- extraction */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  rupee: "₹",
  zwj: "‍",
  zwnj: "‌",
};

/** HTMLRewriter hands over text as written in the HTML, entities included. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function clean(text: string): string {
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/** "2026-11-19T08:30:00+05:30" → "2026-11-19" (the date as the outlet printed it). */
function isoDate(value: string | null | undefined): string | null {
  const match = value?.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const date = new Date(`${match[1]}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(match[1]) ? match[1] : null;
}

interface JsonLdArticle {
  body: string | null;
  headline: string | null;
  published: string | null;
  publisher: string | null;
}

const ARTICLE_TYPES = new Set(["NewsArticle", "Article", "ReportageNews", "AnalysisNewsArticle", "BackgroundNewsArticle", "BlogPosting", "WebPage"]);

function findJsonLdArticle(blocks: string[]): JsonLdArticle | null {
  const queue: unknown[] = [];
  for (const block of blocks) {
    try {
      queue.push(JSON.parse(block));
    } catch {
      // Broken JSON-LD is common; the paragraph text is used instead.
    }
  }
  let best: JsonLdArticle | null = null;
  while (queue.length > 0) {
    const node = queue.shift();
    if (Array.isArray(node)) {
      queue.push(...node);
      continue;
    }
    if (!node || typeof node !== "object") continue;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record["@graph"])) queue.push(...record["@graph"]);
    const types = ([] as unknown[]).concat(record["@type"]);
    if (!types.some((type) => typeof type === "string" && ARTICLE_TYPES.has(type))) continue;
    const publisher = record.publisher as Record<string, unknown> | undefined;
    const found: JsonLdArticle = {
      body: typeof record.articleBody === "string" ? clean(record.articleBody.replace(/<[^>]*>/g, " ")) : null,
      headline: typeof record.headline === "string" ? clean(record.headline) : null,
      published: typeof record.datePublished === "string" ? record.datePublished : null,
      publisher: publisher && typeof publisher.name === "string" ? clean(publisher.name) : null,
    };
    if (!best || (found.body?.length ?? 0) > (best.body?.length ?? 0)) best = found;
  }
  return best;
}

const SKIPPED = "script, style, noscript, template, svg, iframe, nav, footer, aside, header, form, button, figcaption, select";
const TEXT_BLOCKS = "p, h1, h2, h3, h4, li, blockquote";

/** Pulls metadata and readable text out of a page. Exported for tests. */
export async function extractArticle(html: Uint8Array<ArrayBuffer> | string, url: string): Promise<ArticlePage> {
  const meta = new Map<string, string>();
  const jsonLd: string[] = [];
  const paragraphs: string[] = [];
  let title = "";
  let language: string | null = null;
  let skipDepth = 0;
  let blockDepth = 0;
  let current = "";
  let currentLd = "";

  const rewriter = new HTMLRewriter()
    .on("html", {
      element(element) {
        language = element.getAttribute("lang");
      },
    })
    .on("title", {
      text(chunk) {
        title += chunk.text;
      },
    })
    .on("meta", {
      element(element) {
        const key = (element.getAttribute("property") ?? element.getAttribute("name") ?? element.getAttribute("itemprop"))?.toLowerCase();
        const content = element.getAttribute("content");
        if (key && content && !meta.has(key)) meta.set(key, clean(content));
      },
    })
    .on('script[type="application/ld+json"]', {
      text(chunk) {
        currentLd += chunk.text;
        if (chunk.lastInTextNode) {
          jsonLd.push(currentLd);
          currentLd = "";
        }
      },
    })
    .on(SKIPPED, {
      element(element) {
        skipDepth++;
        element.onEndTag(() => {
          skipDepth--;
        });
      },
    })
    .on(TEXT_BLOCKS, {
      element(element) {
        if (skipDepth > 0) return;
        blockDepth++;
        element.onEndTag(() => {
          blockDepth--;
          if (blockDepth === 0) {
            const text = clean(current);
            if (text && paragraphs.at(-1) !== text) paragraphs.push(text);
            current = "";
          }
        });
      },
      text(chunk) {
        if (skipDepth === 0 && blockDepth > 0) current += chunk.text;
      },
    });

  await rewriter.transform(new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })).arrayBuffer();

  const ld = findJsonLdArticle(jsonLd);
  const paragraphText = paragraphs.filter((paragraph) => paragraph.split(" ").length >= 3 || /[ഀ-ൿ]/.test(paragraph)).join("\n\n");
  const ldBody = ld?.body ?? "";
  const text = (ldBody.length >= MIN_ARTICLE_CHARS && ldBody.length >= paragraphText.length * 0.5 ? ldBody : paragraphText).slice(
    0,
    MAX_ARTICLE_CHARS,
  );

  return {
    url,
    title: meta.get("og:title") ?? ld?.headline ?? (clean(title) || null),
    description: meta.get("og:description") ?? meta.get("description") ?? null,
    siteName: meta.get("og:site_name") ?? ld?.publisher ?? null,
    publishedDate:
      isoDate(meta.get("article:published_time")) ??
      isoDate(ld?.published) ??
      isoDate(meta.get("datepublished")) ??
      isoDate(meta.get("publish-date")) ??
      isoDate(meta.get("pubdate")),
    language,
    text,
  };
}
