/**
 * A stand-in for Gemini in `npm run dev` while GEMINI_API_KEY isn't set,
 * like the Wayback stand-in: it lets the read-a-link and review screens be
 * tried without a key. It doesn't understand the article. It copies the
 * title and opening words, finds district names in the text, and leaves
 * everything else empty, so the Worker's checks report problems the way they
 * would for a weak answer. Never used in production (see `geminiSettings`).
 */
import type { GeminiClient, GeminiPart } from "@/lib/server/gemini.server";

export const DEV_GEMINI_MODEL = "local-stand-in";

function enumOf(schema: Record<string, unknown>, property: string): string[] {
  const properties = schema.properties as Record<string, { items?: { enum?: string[] } }> | undefined;
  return properties?.[property]?.items?.enum ?? [];
}

function textOf(parts: GeminiPart[]): string {
  return parts.map((part) => ("text" in part ? part.text : "")).join("\n");
}

export function devGemini(): GeminiClient {
  return {
    async generateJson({ system, parts, schema }) {
      const all = textOf(parts);

      // Duplicate judgment: no verdicts, so candidates show by similarity alone.
      if (!("summary_ml" in ((schema.properties as object | undefined) ?? {}))) {
        return { model: DEV_GEMINI_MODEL, text: JSON.stringify({ judgments: [] }), inputTokens: null, outputTokens: null };
      }

      const article = all.split("<<<ARTICLE\n")[1]?.split("\nARTICLE>>>")[0] ?? "";
      const title = all.match(/^Page title: (.*)$/m)?.[1];
      const published = all.match(/^Published: (\d{4}-\d{2}-\d{2})$/m)?.[1] ?? null;
      const opening = article.split(/\s+/).slice(0, 50).join(" ");
      const lower = article.toLowerCase();
      const districts = enumOf(schema, "districts").filter((name) => lower.includes(name.toLowerCase()));
      const media = [
        ...(parts.some((part) => "inlineData" in part) ? ["poster" as const] : []),
        ...(all.includes("A YouTube video was sent") ? ["video" as const] : []),
      ];

      const answer = {
        summary_en: opening,
        summary_ml: "പ്രാദേശിക പരീക്ഷണ സംഗ്രഹം: ജെമിനി ഇതുവരെ സജ്ജമാക്കിയിട്ടില്ല.",
        headline_en: title && title !== "unknown" ? title.split(/\s+/).slice(0, 15).join(" ") : opening.split(/\s+/).slice(0, 12).join(" "),
        language: /[ഀ-ൿ]/.test(article) ? "ml" : "en",
        entry_type: "incident",
        inclusion_rule: null,
        state_responsible: true,
        agencies: [],
        cause: null,
        institution_type: null,
        scheme: null,
        court_case: null,
        affected_groups: [],
        service: { posts_sanctioned: null, posts_filled: null, suspended: null, suspended_since: null, outage_hours: null, areas_affected: [] },
        political_allegation_only: false,
        season: "none",
        cause_date: null,
        incident_date: published,
        reported_date: published,
        districts,
        statewide: false,
        place: null,
        institution: null,
        categories: [],
        primary_category: null,
        departments: [],
        incident_type: null,
        harm: {
          deaths: null,
          injuries: null,
          people_affected: null,
          rupees_lost: null,
          rupees_pending: null,
          months_delayed: null,
          area_hectares: null,
          animals: null,
          beneficiaries_affected: null,
          compensation_pending: null,
          other: null,
        },
        people: [],
        officials_named: [],
        govt_response: null,
        govt_disputes: false,
        type_fields: [],
        category_fields: [],
        media_checks: media.map((kind) => ({ media: kind, matches_article: true, reason: "Local stand-in: not checked." })),
        fingerprint: "",
      };
      void system;
      return { model: DEV_GEMINI_MODEL, text: JSON.stringify(answer), inputTokens: null, outputTokens: null };
    },
  };
}
