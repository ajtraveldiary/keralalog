/**
 * Reads the evidence fields of the entry form and the add-evidence form.
 *
 * A YouTube video comes with a "Supporting news article" field: when the
 * entry has no article or document yet, the form requires it, and the
 * Worker refuses the video without one (evidence-rules.server.ts).
 * Posters are uploaded files and arrive with build plan step 2.
 */
import { EVIDENCE_TYPE_VALUES, type EvidenceType } from "@/lib/entry-vocabulary";
import { isHttpUrl, isIsoDate } from "@/lib/fields";
import type { NewEvidence } from "@/lib/server/entries.server";
import type { FieldErrors } from "@/lib/server/entry-form.server";

function text(form: FormData, name: string, max = 2000): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export function isYouTubeUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com");
  } catch {
    return false;
  }
}

/**
 * Returns the items to add (none when the link field is empty and
 * `required` is false), primary items first.
 */
export function parseEvidenceForm(
  form: FormData,
  { required }: { required: boolean },
): { items: NewEvidence[]; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const url = text(form, "evidence_url");
  const typeRaw = text(form, "evidence_type") ?? "article";
  const type = EVIDENCE_TYPE_VALUES.find((value) => value === typeRaw) as EvidenceType | undefined;

  if (!url) {
    if (required) errors.evidence_url = "Paste the link.";
    return { items: [], errors };
  }

  if (!type) {
    errors.evidence_type = "Choose what kind of source this is.";
    return { items: [], errors };
  }
  if (type === "poster") {
    errors.evidence_type = "Poster uploads aren't available yet.";
    return { items: [], errors };
  }
  if (!isHttpUrl(url)) {
    errors.evidence_url = "Paste a full web address starting with https://.";
    return { items: [], errors };
  }
  if (type === "youtube" && !isYouTubeUrl(url)) {
    errors.evidence_url = "This isn't a YouTube link. Choose News article or Official document instead.";
  }
  if (type !== "youtube" && isYouTubeUrl(url)) {
    errors.evidence_type = "This is a YouTube link. Choose YouTube video; it needs a news article or document beside it.";
  }

  const publishedDate = text(form, "evidence_published_date");
  if (publishedDate && !isIsoDate(publishedDate)) errors.evidence_published_date = "Enter a real date.";

  const items: NewEvidence[] = [];

  if (type === "youtube") {
    const articleUrl = text(form, "supporting_article_url");
    if (articleUrl) {
      if (!isHttpUrl(articleUrl) || isYouTubeUrl(articleUrl)) {
        errors.supporting_article_url = "Paste the link to a written news article or official document.";
      } else {
        items.push({
          type: "article",
          url: articleUrl,
          outlet: text(form, "supporting_article_outlet", 200),
          title: null,
          publishedDate: null,
          description: null,
        });
      }
    }
  }

  items.push({
    type,
    url,
    outlet: text(form, "evidence_outlet", 200),
    title: text(form, "evidence_title", 500),
    publishedDate: publishedDate && isIsoDate(publishedDate) ? publishedDate : null,
    // YouTube's oEmbed has no description; it is stored only if pasted (build plan decisions).
    description: type === "youtube" ? text(form, "evidence_description", 5000) : null,
  });

  return { items: Object.keys(errors).length > 0 ? [] : items, errors };
}
