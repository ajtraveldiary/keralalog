import { describe, expect, it } from "vitest";

import { ArticleFetchError, assertFetchableUrl, decodeEntities, extractArticle, fetchArticle } from "./fetch-article.server";
import { ARTICLE_TEXT } from "./test-helpers";

const PAGE = `<!doctype html><html lang="ml"><head>
  <title>Fallback title</title>
  <meta property="og:title" content="Patient dies &amp; family protests">
  <meta property="og:site_name" content="Example News">
  <meta name="description" content="A short description">
  <meta property="article:published_time" content="2026-11-19T08:30:00+05:30">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"LD headline","datePublished":"2026-11-19"}</script>
</head><body>
  <header><p>Site header text that is not the article</p></header>
  <nav><ul><li>Home</li><li>Kerala</li></ul></nav>
  <article>
    ${ARTICLE_TEXT.split("\n\n").map((paragraph) => `<p>${paragraph.replace("&", "&amp;")}</p>`).join("\n")}
    <p>ആശുപത്രിയിൽ ഡോക്ടർ ഉണ്ടായിരുന്നില്ല.</p>
    <script>window.tracking = "should not appear";</script>
  </article>
  <aside><p>Related: another story about something else entirely</p></aside>
  <footer><p>Copyright Example News</p></footer>
</body></html>`;

describe("extractArticle", () => {
  it("reads Open Graph data and the article paragraphs, skipping navigation and scripts", async () => {
    const page = await extractArticle(PAGE, "https://news.example.com/a");
    expect(page).toMatchObject({
      title: "Patient dies & family protests",
      siteName: "Example News",
      description: "A short description",
      publishedDate: "2026-11-19",
      language: "ml",
    });
    expect(page.text).toContain("Rajan K.");
    expect(page.text).toContain("ആശുപത്രിയിൽ");
    expect(page.text).not.toContain("Site header");
    expect(page.text).not.toContain("Related:");
    expect(page.text).not.toContain("tracking");
    expect(page.text).not.toContain("Copyright");
  });

  it("prefers a full articleBody from JSON-LD", async () => {
    const body = "Long article body from structured data. ".repeat(20);
    const html = `<html><head><script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","articleBody":"${body}","publisher":{"name":"LD News"}}]}</script></head><body><p>Short teaser only here.</p></body></html>`;
    const page = await extractArticle(html, "https://x.example.com");
    expect(page.text.startsWith("Long article body")).toBe(true);
    expect(page.siteName).toBe("LD News");
  });
});

describe("decodeEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("&quot;A&quot; &amp; &#8377;5 &#x20B9; &nbsp;")).toBe('"A" & ₹5 ₹  ');
  });
});

describe("assertFetchableUrl", () => {
  it("refuses addresses the Worker must not fetch", () => {
    for (const url of [
      "http://127.0.0.1/admin",
      "http://10.0.0.1/",
      "http://[::1]/",
      "http://localhost/",
      "http://intranet/",
      "http://printer.local/",
      "https://news.example.com:8443/a",
      "https://user:pass@news.example.com/a",
      "ftp://news.example.com/a",
      "file:///etc/passwd",
    ]) {
      expect(() => assertFetchableUrl(url), url).toThrow(ArticleFetchError);
    }
    expect(assertFetchableUrl("https://www.onmanorama.com/news/kerala.html").hostname).toBe("www.onmanorama.com");
  });
});

describe("fetchArticle", () => {
  it("follows a redirect, but checks where it leads", async () => {
    const hops: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      hops.push(String(input));
      if (String(input).includes("/short")) return new Response(null, { status: 301, headers: { Location: "https://news.example.com/full" } });
      if (String(input).includes("/full")) return new Response(PAGE, { headers: { "Content-Type": "text/html" } });
      return new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/latest/meta-data" } });
    }) as typeof fetch;

    const page = await fetchArticle("https://news.example.com/short", fetcher);
    expect(page.url).toBe("https://news.example.com/full");
    expect(hops).toEqual(["https://news.example.com/short", "https://news.example.com/full"]);

    await expect(fetchArticle("https://news.example.com/evil", fetcher)).rejects.toMatchObject({ reason: "unsafe_address" });
  });

  it("explains blocked pages, PDFs and pages without the article", async () => {
    const respond = (response: Response) => (async () => response) as unknown as typeof fetch;
    await expect(fetchArticle("https://a.example.com/x", respond(new Response("no", { status: 403 })))).rejects.toMatchObject({ reason: "blocked" });
    await expect(fetchArticle("https://a.example.com/x", respond(new Response("", { status: 404 })))).rejects.toMatchObject({ reason: "not_found" });
    await expect(
      fetchArticle("https://a.example.com/x.pdf", respond(new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } }))),
    ).rejects.toMatchObject({ reason: "not_html" });
    await expect(
      fetchArticle("https://a.example.com/x", respond(new Response("<html><body><div id=app></div></body></html>", { headers: { "Content-Type": "text/html" } }))),
    ).rejects.toMatchObject({ reason: "too_short" });
  });
});
