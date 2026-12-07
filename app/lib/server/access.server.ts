/**
 * Cloudflare Access sign-in for /admin.
 *
 * Access stops unauthenticated visitors at the edge; the Worker still checks
 * the signed `Cf-Access-Jwt-Assertion` header on every admin request, so a
 * request that reaches the Worker some other way (a workers.dev URL, a
 * misconfigured route) is refused. `ctx.access` is not used because Workers
 * with Static Assets (which the Vite plugin adds) don't receive it.
 *
 * Config (wrangler `vars`): ACCESS_TEAM_DOMAIN, e.g.
 * "https://<team>.cloudflareaccess.com", and ACCESS_AUD, the Access
 * application's AUD tag. Missing config refuses every admin request, except
 * in local development, where a fixed dev identity stands in.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AdminUser {
  email: string;
}

export interface AccessConfig {
  teamDomain: string;
  aud: string;
}

/** Identity used by `npm run dev` when Access is not configured locally. */
export const DEV_ADMIN_EMAIL = "dev@localhost";

export class AccessDeniedError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "AccessDeniedError";
  }
}

/** Reads and checks the Access config; null when either value is missing. */
export function readAccessConfig(vars: { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string }): AccessConfig | null {
  const teamDomain = vars.ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, "");
  const aud = vars.ACCESS_AUD?.trim();
  if (!teamDomain || !aud) return null;
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(teamDomain)) {
    throw new Error("ACCESS_TEAM_DOMAIN must look like https://<team>.cloudflareaccess.com");
  }
  return { teamDomain, aud };
}

// One key set per team domain, kept for the life of the isolate; jose caches
// the keys and refetches on an unknown `kid` (key rotation).
const keySets = new Map<string, JWTVerifyGetKey>();

function teamKeySet(teamDomain: string): JWTVerifyGetKey {
  let keySet = keySets.get(teamDomain);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    keySets.set(teamDomain, keySet);
  }
  return keySet;
}

/**
 * Verifies an Access application token: RS256 signature from the team's keys,
 * issuer, audience and expiry. The key URL comes from config, never from the
 * token. Returns the signed-in person's email.
 */
export async function verifyAccessToken(
  token: string,
  config: AccessConfig,
  keySet: JWTVerifyGetKey = teamKeySet(config.teamDomain),
): Promise<AdminUser> {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keySet, {
      issuer: config.teamDomain,
      audience: config.aud,
      algorithms: ["RS256"],
      clockTolerance: 30,
      requiredClaims: ["exp", "iat"],
    }));
  } catch {
    throw new AccessDeniedError("The sign-in token is not valid.");
  }

  // Service tokens carry no email; only people sign in to the admin.
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    throw new AccessDeniedError("The sign-in token has no email address.");
  }
  return { email };
}

export interface AuthenticateOptions {
  config: AccessConfig | null;
  /** True only in local development (`import.meta.env.DEV`). */
  isDev: boolean;
  keySet?: JWTVerifyGetKey;
}

/** Returns the signed-in admin for a request, or throws AccessDeniedError. */
export async function authenticateAdmin(request: Request, options: AuthenticateOptions): Promise<AdminUser> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");

  if (!options.config) {
    if (options.isDev && !token) return { email: DEV_ADMIN_EMAIL };
    throw new AccessDeniedError("Admin sign-in is not configured.");
  }
  if (!token) throw new AccessDeniedError("Sign in through Cloudflare Access to use the admin.");

  return verifyAccessToken(token, options.config, options.keySet);
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Refuses a state-changing request sent from another site (CSRF). The Access
 * cookie travels with cross-site form posts, so the Worker requires the
 * browser's Origin header to match the admin's own origin.
 */
export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new AccessDeniedError("This change was sent from another site and was refused.");
  }
}
