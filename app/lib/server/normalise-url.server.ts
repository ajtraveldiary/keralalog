/**
 * Normalises a source link so the same article can't be stored twice
 * (`evidence.normalized_url` is unique): scheme and host case, `www.`,
 * fragments, tracking parameters, default ports, trailing slashes, AMP and
 * mobile variants (including Google's AMP cache), and YouTube's many link
 * shapes. Step 3's duplicate check reuses it.
 *
 * Only the stored key is normalised: the link as pasted is what gets shown
 * and archived.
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

/** Values of `amp`, `output` and `outputType` that only select an AMP or mobile rendering. */
const AMP_PARAM_VALUES = new Set(["amp", "1", "true", "mobile"]);

/** Host prefixes that serve the same page in a mobile or AMP layout. */
const VARIANT_HOST_PREFIX = /^(?:www|m|mobile|amp)\./;

const YOUTUBE_ID = /^[\w-]{6,20}$/;

/** `https://www-example-com.cdn.ampproject.org/c/s/www.example.com/a` → `https://www.example.com/a` */
function unwrapAmpCache(url: URL): URL {
  const isAmpCache = url.hostname.endsWith(".cdn.ampproject.org");
  const isGoogleAmp = /(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname.startsWith("/amp/");
  if (!isAmpCache && !isGoogleAmp) return url;

  // /c/s/host/path (cache, https) · /c/host/path (cache, http) · /amp/s/host/path (Google)
  const match = url.pathname.match(/^\/(?:c|v|i|amp)(?:\/(?:c|v|i))?(\/s)?\/([^/]+\.[^/]+)(\/.*)?$/);
  if (!match) return url;
  const [, secure, host, path = "/"] = match;
  return new URL(`${secure ? "https" : "http"}://${host}${path}${url.search}`);
}

/** youtu.be/ID, /shorts/ID, /embed/ID, /live/ID, /v/ID → youtube.com/watch?v=ID */
function canonicalYouTube(url: URL): URL | null {
  const host = url.hostname;
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(first ?? "")) id = second ?? null;
  }
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return new URL(`https://youtube.com/watch?v=${id}`);
}

function stripAmpPath(pathname: string): string {
  let path = pathname
    // /amp/news/… and …/story/amp, …/story/amp/1 (NDTV), …/amp/
    .replace(/^\/amp(?=\/)/, "")
    .replace(/\/amp(?:\/\d+)?\/?$/, "")
    // story.amp.html → story.html; story.amp → story
    .replace(/\.amp(\.[a-z]+)?$/, "$1")
    // Times of India: /amp_articleshow/123.cms → /articleshow/123.cms
    .replace(/\/amp_(articleshow|videoshow|photostory)\//, "/$1/");
  if (path === "") path = "/";
  return path;
}

export function normaliseUrl(input: string): string {
  let url = new URL(input.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only web addresses can be stored as sources.");
  }

  url.hostname = url.hostname.toLowerCase();
  url = unwrapAmpCache(url);

  url.protocol = "https:";
  url.hostname = url.hostname.toLowerCase();
  while (VARIANT_HOST_PREFIX.test(url.hostname) && url.hostname.split(".").length > 2) {
    url.hostname = url.hostname.replace(VARIANT_HOST_PREFIX, "");
  }
  url.port = "";
  url.hash = "";
  url.username = "";
  url.password = "";

  const youtube = canonicalYouTube(url);
  if (youtube) return youtube.toString();

  const kept = [...url.searchParams].filter(([key, value]) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_")) return false;
    if (lower === "amp" || lower === "outputtype" || lower === "output") {
      // ?amp, ?amp=1, ?outputType=amp: drop. ?output=pdf and the like: keep.
      return value !== "" && !AMP_PARAM_VALUES.has(value.toLowerCase());
    }
    return !TRACKING_PARAMS.has(lower);
  });
  kept.sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(kept).toString();

  url.pathname = stripAmpPath(url.pathname);
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");

  return url.toString();
}

/**
 * The link to archive: as pasted, minus tracking parameters and the fragment,
 * so the Wayback copy is of the page itself (AMP and mobile variants are kept;
 * only `normaliseUrl`'s duplicate key folds them together).
 */
export function linkForArchiving(input: string): string {
  const url = new URL(input.trim());
  url.hash = "";
  const kept = [...url.searchParams].filter(([key]) => {
    const lower = key.toLowerCase();
    return !lower.startsWith("utm_") && !TRACKING_PARAMS.has(lower);
  });
  url.search = new URLSearchParams(kept).toString();
  return url.toString();
}
