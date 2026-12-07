/**
 * YouTube oEmbed: a video's title, channel and thumbnail without an API key
 * (project plan, data sources). The description isn't in oEmbed; it is stored
 * only when the person adding the video pastes it.
 */
import { z } from "zod";

import type { NewEvidence } from "@/lib/server/entries.server";

const oembedSchema = z.object({
  title: z.string().min(1).max(500),
  author_name: z.string().min(1).max(200),
  thumbnail_url: z.url({ protocol: /^https$/ }).optional(),
});

export interface YouTubeDetails {
  title: string;
  channel: string;
  thumbnailUrl: string | null;
}

export async function fetchYouTubeDetails(url: string, fetcher: typeof fetch = fetch): Promise<YouTubeDetails | null> {
  try {
    const endpoint = new URL("https://www.youtube.com/oembed");
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("url", url);
    const response = await fetcher(endpoint, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const parsed = oembedSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    return {
      title: parsed.data.title,
      channel: parsed.data.author_name,
      thumbnailUrl: parsed.data.thumbnail_url ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Fills a YouTube item's title and channel from oEmbed where the person left
 * them blank, and adds the thumbnail link. A lookup that fails changes nothing.
 */
export async function withYouTubeDetails(
  items: readonly NewEvidence[],
  fetcher: typeof fetch = fetch,
): Promise<NewEvidence[]> {
  return Promise.all(
    items.map(async (item) => {
      if (item.type !== "youtube") return item;
      const details = await fetchYouTubeDetails(item.url, fetcher);
      if (!details) return item;
      return {
        ...item,
        title: item.title ?? details.title,
        outlet: item.outlet ?? details.channel,
        thumbnailUrl: details.thumbnailUrl,
      };
    }),
  );
}
