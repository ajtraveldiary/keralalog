import { describe, expect, it } from "vitest";

import { parseEvidenceForm } from "./evidence-form.server";
import { webpBytes } from "./test-helpers";

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const image = () => new File([webpBytes()], "poster.webp", { type: "image/webp" });

describe("parseEvidenceForm: posters", () => {
  it("reads a poster with its outlet, original link and supporting article", () => {
    const result = parseEvidenceForm(
      form({
        evidence_type: "poster",
        evidence_url: "https://www.instagram.com/p/abc/",
        evidence_outlet: "Example News",
        supporting_article_url: "https://news.example.com/story",
        poster_file: image(),
        poster_sha256: "c".repeat(64),
      }),
      { required: true, allowPoster: true },
    );
    expect(result.errors).toEqual({});
    expect(result.items.map((item) => item.type)).toEqual(["article", "poster"]);
    expect(result.poster).toMatchObject({ claimedHash: "c".repeat(64) });
  });

  it("requires the image, the outlet and where it was published", () => {
    const result = parseEvidenceForm(form({ evidence_type: "poster", evidence_url: "https://example.com/p" }), {
      required: true,
      allowPoster: true,
    });
    expect(Object.keys(result.errors).sort()).toEqual(["evidence_outlet", "poster_file"]);
    expect(result.items).toEqual([]);
    expect(result.poster).toBeNull();

    const noLink = parseEvidenceForm(form({ evidence_type: "poster", poster_file: image() }), { required: false, allowPoster: true });
    expect(noLink.errors.evidence_url).toBeDefined();
  });

  it("refuses posters on the new-entry form", () => {
    const result = parseEvidenceForm(
      form({ evidence_type: "poster", evidence_url: "https://example.com/p", evidence_outlet: "X", poster_file: image() }),
      { required: false },
    );
    expect(result.errors.evidence_type).toBeDefined();
    expect(result.items).toEqual([]);
  });
});
