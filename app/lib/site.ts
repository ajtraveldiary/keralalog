/** Site-wide names and helpers shared by the shell and route `meta` exports. */

export const SITE_NAME = "Kerala Log";
export const SITE_TAGLINE = "where the system failed";

export const SITE_DESCRIPTION =
  "A sourced record of governance failures under the Kerala government in office since May 2026. Every entry links to an archived news report or official document.";

/** Browser title: "<page> · Kerala Log", or the name and tagline on the home page. */
export function pageTitle(page?: string): string {
  return page ? `${page} · ${SITE_NAME}` : `${SITE_NAME} — ${SITE_TAGLINE}`;
}

/** Standard `meta` descriptors for a page. */
export function pageMeta(page?: string, description: string = SITE_DESCRIPTION) {
  return [
    { title: pageTitle(page) },
    { name: "description", content: description },
  ];
}
