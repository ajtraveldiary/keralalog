import { describe, expect, it } from "vitest";
import { linkForArchiving, normaliseUrl } from "./normalise-url.server";

describe("normaliseUrl", () => {
  it("treats tracking parameters, www, fragments and trailing slashes as the same link", () => {
    const a = normaliseUrl("https://www.OnManorama.com/news/kerala/story.html/?utm_source=whatsapp&fbclid=x#comments");
    const b = normaliseUrl("http://onmanorama.com/news/kerala/story.html");
    expect(a).toBe(b);
  });

  it("keeps parameters that identify the page", () => {
    expect(normaliseUrl("https://keralakaumudi.com/en/news/news-amp.php?id=1738517&utm_medium=x")).toBe(
      "https://keralakaumudi.com/en/news/news-amp.php?id=1738517",
    );
  });

  it("keeps only the video id on YouTube links", () => {
    expect(normaliseUrl("https://www.youtube.com/watch?v=abc123&t=42s&feature=share")).toBe(
      "https://youtube.com/watch?v=abc123",
    );
  });

  it("treats YouTube's short, mobile, Shorts, embed and live links as the same video", () => {
    const canonical = "https://youtube.com/watch?v=abc123XYZ_-";
    for (const link of [
      "https://youtu.be/abc123XYZ_-?si=tracking",
      "https://m.youtube.com/watch?v=abc123XYZ_-&pp=xyz",
      "https://www.youtube.com/shorts/abc123XYZ_-",
      "https://www.youtube.com/embed/abc123XYZ_-?start=10",
      "https://www.youtube.com/live/abc123XYZ_-?feature=share",
      "https://www.youtube-nocookie.com/embed/abc123XYZ_-",
    ]) {
      expect(normaliseUrl(link), link).toBe(canonical);
    }
  });

  it("treats AMP paths and switches as the article itself", () => {
    const pairs: [string, string][] = [
      ["https://www.thehindu.com/news/national/kerala/story/article123.ece/amp/", "https://www.thehindu.com/news/national/kerala/story/article123.ece"],
      ["https://www.mathrubhumi.com/amp/news/kerala/story-1.123", "https://www.mathrubhumi.com/news/kerala/story-1.123"],
      ["https://www.onmanorama.com/news/kerala/2026/11/18/story.amp.html", "https://www.onmanorama.com/news/kerala/2026/11/18/story.html"],
      ["https://timesofindia.indiatimes.com/city/kochi/story/amp_articleshow/123.cms", "https://timesofindia.indiatimes.com/city/kochi/story/articleshow/123.cms"],
      ["https://www.ndtv.com/kerala-news/story-123/amp/1", "https://www.ndtv.com/kerala-news/story-123"],
      ["https://example.com/news/story?amp=1", "https://example.com/news/story"],
      ["https://example.com/news/story?outputType=amp", "https://example.com/news/story"],
      ["https://amp.example.com/news/story", "https://example.com/news/story"],
      ["https://m.example.com/news/story", "https://example.com/news/story"],
    ];
    for (const [variant, original] of pairs) {
      expect(normaliseUrl(variant), variant).toBe(normaliseUrl(original));
    }
  });

  it("unwraps Google's AMP cache to the publisher's link", () => {
    expect(normaliseUrl("https://www-thehindu-com.cdn.ampproject.org/c/s/www.thehindu.com/news/story.ece/amp/")).toBe(
      "https://thehindu.com/news/story.ece",
    );
    expect(normaliseUrl("https://www.google.com/amp/s/www.onmanorama.com/news/story.amp.html")).toBe(
      "https://onmanorama.com/news/story.html",
    );
  });

  it("keeps output parameters that change the document", () => {
    expect(normaliseUrl("https://example.gov.in/order?id=7&output=pdf")).toBe("https://example.gov.in/order?id=7&output=pdf");
  });

  it("doesn't strip a two-part host", () => {
    expect(normaliseUrl("https://m.me/page")).toBe("https://m.me/page");
  });

  it("refuses non-web addresses", () => {
    expect(() => normaliseUrl("javascript:alert(1)")).toThrow();
  });
});

describe("linkForArchiving", () => {
  it("drops tracking parameters and the fragment but keeps the page as pasted", () => {
    expect(linkForArchiving("https://www.onmanorama.com/news/story.amp.html?utm_source=whatsapp&id=4#top")).toBe(
      "https://www.onmanorama.com/news/story.amp.html?id=4",
    );
  });
});
