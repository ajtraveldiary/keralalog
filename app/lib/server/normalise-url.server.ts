/**
 * Normalises a source link so the same article can't be stored twice
 * (`evidence.normalized_url` is unique). Step 1 handles the common cases:
 * scheme and host case, `www.`, fragments, tracking parameters, default ports
 * and trailing slashes. Build plan step 2 adds AMP and mobile variants.
 */

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "si",
  "feature",
]);

export function normaliseUrl(input: string): string {
  const url = new URL(input.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only web addresses can be stored as sources.");
  }

  url.protocol = "https:";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  url.port = "";
  url.hash = "";
  url.username = "";
  url.password = "";

  const kept = [...url.searchParams].filter(
    ([key]) => !key.toLowerCase().startsWith("utm_") && !TRACKING_PARAMS.has(key.toLowerCase()),
  );
  // YouTube links keep only the video id, whatever other parameters they carry.
  const isYouTubeWatch = /(^|\.)youtube\.com$/.test(url.hostname) && url.pathname === "/watch";
  const params = isYouTubeWatch ? kept.filter(([key]) => key === "v") : kept;
  params.sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(params).toString();

  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");

  return url.toString();
}
