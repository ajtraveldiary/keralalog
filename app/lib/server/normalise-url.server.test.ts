import { describe, expect, it } from "vitest";
import { normaliseUrl } from "./normalise-url.server";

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

  it("refuses non-web addresses", () => {
    expect(() => normaliseUrl("javascript:alert(1)")).toThrow();
  });
});
