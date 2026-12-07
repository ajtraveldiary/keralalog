import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import {
  AccessDeniedError,
  assertSameOrigin,
  authenticateAdmin,
  DEV_ADMIN_EMAIL,
  readAccessConfig,
  type AccessConfig,
} from "./access.server";

const config: AccessConfig = { teamDomain: "https://kerala-log.cloudflareaccess.com", aud: "aud-tag-123" };

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let keySet: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "key-1", alg: "RS256" };
  keySet = createLocalJWKSet({ keys: [jwk] });
});

async function token(claims: JWTPayload = {}, key: CryptoKey = privateKey, expiresIn = "1h") {
  return new SignJWT({ email: "Admin@Example.com", ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "key-1" })
    .setIssuer(config.teamDomain)
    .setAudience(config.aud)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

function request(jwt?: string) {
  return new Request("https://keralalog.example/admin", {
    headers: jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {},
  });
}

describe("authenticateAdmin", () => {
  it("accepts a valid Access token and returns the email", async () => {
    const user = await authenticateAdmin(request(await token()), { config, isDev: false, keySet });
    expect(user).toEqual({ email: "admin@example.com" });
  });

  it("blocks a request without a token", async () => {
    await expect(authenticateAdmin(request(), { config, isDev: false, keySet })).rejects.toThrow(AccessDeniedError);
  });

  it("blocks a request without a token even in development when Access is configured", async () => {
    await expect(authenticateAdmin(request(), { config, isDev: true, keySet })).rejects.toThrow(AccessDeniedError);
  });

  it("blocks a token signed by another key", async () => {
    await expect(
      authenticateAdmin(request(await token({}, otherKey)), { config, isDev: false, keySet }),
    ).rejects.toThrow(AccessDeniedError);
  });

  it("blocks a token for another Access application", async () => {
    const wrongAudience = await new SignJWT({ email: "admin@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "key-1" })
      .setIssuer(config.teamDomain)
      .setAudience("another-app")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);
    await expect(authenticateAdmin(request(wrongAudience), { config, isDev: false, keySet })).rejects.toThrow(
      AccessDeniedError,
    );
  });

  it("blocks an expired token", async () => {
    const expired = await token({}, privateKey, "-5 minutes");
    await expect(authenticateAdmin(request(expired), { config, isDev: false, keySet })).rejects.toThrow(AccessDeniedError);
  });

  it("blocks a service token with no email", async () => {
    await expect(
      authenticateAdmin(request(await token({ email: undefined })), { config, isDev: false, keySet }),
    ).rejects.toThrow(AccessDeniedError);
  });

  it("blocks everything in production when Access is not configured", async () => {
    await expect(authenticateAdmin(request(), { config: null, isDev: false })).rejects.toThrow(AccessDeniedError);
    await expect(authenticateAdmin(request(await token()), { config: null, isDev: false })).rejects.toThrow(
      AccessDeniedError,
    );
  });

  it("signs in the dev identity locally when Access is not configured", async () => {
    expect(await authenticateAdmin(request(), { config: null, isDev: true })).toEqual({ email: DEV_ADMIN_EMAIL });
  });
});

describe("readAccessConfig", () => {
  it("is null until both values are set", () => {
    expect(readAccessConfig({ ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" })).toBeNull();
    expect(readAccessConfig({ ACCESS_TEAM_DOMAIN: config.teamDomain, ACCESS_AUD: "" })).toBeNull();
  });

  it("drops a trailing slash and rejects other hosts", () => {
    expect(readAccessConfig({ ACCESS_TEAM_DOMAIN: `${config.teamDomain}/`, ACCESS_AUD: "x" })?.teamDomain).toBe(
      config.teamDomain,
    );
    expect(() => readAccessConfig({ ACCESS_TEAM_DOMAIN: "https://evil.example.com", ACCESS_AUD: "x" })).toThrow();
  });
});

describe("assertSameOrigin", () => {
  const post = (headers: Record<string, string>) =>
    new Request("https://keralalog.example/admin/entries/new", { method: "POST", headers });

  it("allows a post from the admin's own origin", () => {
    expect(() => assertSameOrigin(post({ Origin: "https://keralalog.example" }))).not.toThrow();
  });

  it("refuses a post from another site, or with no Origin", () => {
    expect(() => assertSameOrigin(post({ Origin: "https://evil.example" }))).toThrow(AccessDeniedError);
    expect(() => assertSameOrigin(post({}))).toThrow(AccessDeniedError);
  });

  it("lets reads through", () => {
    expect(() => assertSameOrigin(new Request("https://keralalog.example/admin"))).not.toThrow();
  });
});
